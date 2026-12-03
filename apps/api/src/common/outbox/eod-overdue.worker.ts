import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { ContractStatus, LeadStatus } from '@webcamdo/contracts';
import { diffCalendarDays, type ClockProvider, type VnLocalDate } from '@webcamdo/financial-engine';
import { CLOCK_PROVIDER } from '../clock/clock.provider';
import { requestContextStorage } from '../context/request-context';
import { JsonFileStoreService } from '../store/json-file-store.service';
import { ComplianceAnttService } from '../../modules/compliance-antt';
import { LiquidationService } from '../../modules/liquidation';

const LEAD_EXPIRY_MS = 24 * 60 * 60 * 1000;
const PENDING_LIQUIDATION_DAYS_PAST_DUE = 15;

@Injectable()
export class EodOverdueWorkerService implements OnApplicationShutdown {
  private readonly logger = new Logger(EodOverdueWorkerService.name);
  private intervalHandle: NodeJS.Timeout | null = null;
  private sweepInFlight = false;

  public constructor(
    @Inject(JsonFileStoreService) private readonly store: JsonFileStoreService,
    @Inject(ComplianceAnttService) private readonly complianceService: ComplianceAnttService,
    @Inject(LiquidationService) private readonly liquidationService: LiquidationService,
    @Inject(CLOCK_PROVIDER) private readonly clock: ClockProvider,
  ) {}

  /**
   * Starts the periodic sweep. The interval handle is intentionally NOT unref'd:
   * in the dedicated worker process it is the only thing keeping the event loop
   * alive (an unref'd timer made `main.worker.js` exit right after boot).
   * Overlapping sweeps are skipped and every failure is logged instead of
   * becoming an unhandled rejection that would crash the process.
   */
  public startSchedule(intervalMs = 5 * 60_000): void {
    const safeIntervalMs = Number.isFinite(intervalMs) && intervalMs >= 10_000 ? intervalMs : 5 * 60_000;
    void this.runGuardedSweep();
    this.intervalHandle = setInterval(() => {
      void this.runGuardedSweep();
    }, safeIntervalMs);
  }

  public onApplicationShutdown(): void {
    if (this.intervalHandle) {
      clearInterval(this.intervalHandle);
      this.intervalHandle = null;
    }
  }

  private async runGuardedSweep(): Promise<void> {
    if (this.sweepInFlight) {
      return;
    }
    this.sweepInFlight = true;
    try {
      await this.runSingleSweep();
    } catch (err) {
      this.logger.error(
        JSON.stringify({
          event: 'EOD_SWEEP_FAILED',
          message: err instanceof Error ? err.message : String(err),
        }),
      );
    } finally {
      this.sweepInFlight = false;
    }
  }

  public async runSingleSweep(): Promise<{
    transitionedContracts: number;
    expiredLeads: number;
  }> {
    return requestContextStorage.run(
      {
        traceId: randomUUID(),
        actorType: 'SYSTEM_WORKER',
        actorId: 'EOD_OVERDUE_WORKER',
        accessibleBranchIds: [],
      },
      async () => {
        const now = this.clock.now();
        const nowIso = now.toISOString();
        const todayVn = this.clock.todayVn();
        const todayPrefix = `${todayVn}:`;

        // Avoid unnecessary disk fsync on idle 5-minute sweeps when zero state needs mutation
        const needsMutation = this.store.read((state) => {
          const hasExpiredReservation = state.liquidationItems.some(
            (it) =>
              it.status === 'RESERVED' &&
              it.reservedUntilIso !== undefined &&
              it.reservedUntilIso <= nowIso,
          );
          if (hasExpiredReservation) return true;

          const hasStalePhoneHolds = Object.keys(state.liquidationDailyPhoneHolds ?? {}).some(
            (k) => !k.startsWith(todayPrefix),
          );
          if (hasStalePhoneHolds) return true;

          const hasContractTransition = state.contracts.some((contract) => {
            if (
              contract.status !== ContractStatus.ACTIVE &&
              contract.status !== ContractStatus.IN_GRACE_PERIOD &&
              contract.status !== ContractStatus.OVERDUE
            ) {
              return false;
            }
            const daysPastDue = diffCalendarDays(contract.nextDueDateVn as VnLocalDate, todayVn);
            if (daysPastDue <= 0) return false;
            const targetStatus =
              daysPastDue >= PENDING_LIQUIDATION_DAYS_PAST_DUE
                ? ContractStatus.PENDING_LIQUIDATION
                : daysPastDue > contract.policySnapshot.gracePeriodDays
                  ? ContractStatus.OVERDUE
                  : ContractStatus.IN_GRACE_PERIOD;
            return targetStatus !== contract.status;
          });
          if (hasContractTransition) return true;

          return state.leads.some(
            (lead) =>
              lead.status === LeadStatus.NEW &&
              now.getTime() - new Date(lead.createdAtIso).getTime() >= LEAD_EXPIRY_MS,
          );
        });

        if (!needsMutation) {
          return { transitionedContracts: 0, expiredLeads: 0 };
        }

        return this.store.transact((state) => {
          let transitionedContracts = 0;
          let expiredLeads = 0;

          this.liquidationService.releaseExpiredReservationsInState(state, nowIso, todayVn);

          for (const contract of state.contracts) {
            if (
              contract.status !== ContractStatus.ACTIVE &&
              contract.status !== ContractStatus.IN_GRACE_PERIOD &&
              contract.status !== ContractStatus.OVERDUE
            ) {
              continue;
            }

            const daysPastDue = diffCalendarDays(contract.nextDueDateVn as VnLocalDate, todayVn);
            if (daysPastDue <= 0) {
              continue;
            }

            let targetStatus: ContractStatus = contract.status;
            if (daysPastDue >= PENDING_LIQUIDATION_DAYS_PAST_DUE) {
              targetStatus = ContractStatus.PENDING_LIQUIDATION;
            } else if (daysPastDue > contract.policySnapshot.gracePeriodDays) {
              targetStatus = ContractStatus.OVERDUE;
            } else {
              targetStatus = ContractStatus.IN_GRACE_PERIOD;
            }

            if (targetStatus !== contract.status) {
              contract.status = targetStatus;
              this.complianceService.syncContractStatusInState(
                state,
                contract.contractCode,
                targetStatus,
              );
              transitionedContracts += 1;
            }
          }

          for (let i = 0; i < state.leads.length; i += 1) {
            const lead = state.leads[i]!;
            if (
              lead.status === LeadStatus.NEW &&
              now.getTime() - new Date(lead.createdAtIso).getTime() >= LEAD_EXPIRY_MS
            ) {
              state.leads[i] = {
                ...lead,
                status: LeadStatus.EXPIRED,
              };
              expiredLeads += 1;
            }
          }

          if (transitionedContracts > 0 || expiredLeads > 0) {
            this.logger.log(
              JSON.stringify({
                event: 'EOD_SWEEP_COMPLETED',
                todayVn,
                transitionedContracts,
                expiredLeads,
              }),
            );
          }

          return { transitionedContracts, expiredLeads };
        });
      },
    );
  }
}
