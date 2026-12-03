import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CollateralCustodyState,
  ContractStatus,
  LedgerAccountCategory,
  PaymentChannel,
  type SimulateVietQrSettlementRequestDto,
  type SimulateVietQrSettlementResponseDto,
  type VietQrSuspenseAckResponseDto,
} from '@webcamdo/contracts';
import {
  VndMoney,
  allocatePartialPrincipalPaydown,
  calculatePeriodCharges,
  calculateSettlementAccrual,
  computeNextDueDateAfterRenewal,
  type ClockProvider,
  type VnLocalDate,
} from '@webcamdo/financial-engine';
import { CLOCK_PROVIDER } from '../../../common/clock/clock.provider';
import {
  CONTRACT_MUTATION_LOCK,
  type ContractMutationLockPort,
} from '../../../common/lock/contract-lock.port';
import {
  assertNoCiphertextEnvelope,
  sanitizeCleanText,
} from '../../../common/security/crypto-vault';
import { JsonFileStoreService } from '../../../common/store/json-file-store.service';
import { ComplianceAnttService } from '../../compliance-antt';
import { LedgerTreasuryService, type DoubleEntryLegInput } from '../../ledger-treasury';
import { LiquidationService } from '../../liquidation';
import {
  PawnContractService,
  assertValidContractTransition,
} from '../../pawn-contract';

export interface VietQrSettlementAuditMeta {
  readonly source: 'BANK_WEBHOOK' | 'POS_SIMULATE';
  readonly actorStaffCode: string;
  readonly recordSuspenseOnReject?: boolean;
}

@Injectable()
export class PaymentVietQrService {
  public constructor(
    @Inject(JsonFileStoreService) private readonly store: JsonFileStoreService,
    @Inject(PawnContractService) private readonly pawnContractService: PawnContractService,
    @Inject(LedgerTreasuryService) private readonly ledgerService: LedgerTreasuryService,
    @Inject(LiquidationService) private readonly liquidationService: LiquidationService,
    @Inject(ComplianceAnttService) private readonly complianceService: ComplianceAnttService,
    @Inject(CLOCK_PROVIDER) private readonly clock: ClockProvider,
    @Inject(CONTRACT_MUTATION_LOCK) private readonly lock: ContractMutationLockPort,
  ) {}

  public async settleVietQr(
    dto: SimulateVietQrSettlementRequestDto,
    meta: VietQrSettlementAuditMeta = { source: 'BANK_WEBHOOK', actorStaffCode: 'SYSTEM_WEBHOOK' },
  ): Promise<SimulateVietQrSettlementResponseDto> {
    if (
      meta.source === 'POS_SIMULATE' &&
      process.env.NODE_ENV !== 'test' &&
      process.env.ALLOW_VIETQR_SIMULATE !== 'true'
    ) {
      throw new ForbiddenException(
        'Chức năng mô phỏng đối soát VietQR bị khóa trên môi trường vận hành thật.',
      );
    }

    assertNoCiphertextEnvelope(dto.transferMemo, 'transferMemo');

    let settledAmount: VndMoney;
    try {
      settledAmount = VndMoney.of(dto.amountVnd);
    } catch {
      throw new BadRequestException('amountVnd phải là chuỗi số nguyên VNĐ hợp lệ.');
    }
    if (!settledAmount.isPositive()) {
      throw new BadRequestException('Số tiền chuyển khoản VietQR phải lớn hơn 0 VNĐ.');
    }

    const bankTxnId = sanitizeCleanText(dto.bankTxnId);
    if (!/^[A-Za-z0-9_-]{6,80}$/.test(bankTxnId)) {
      throw new BadRequestException(
        'bankTxnId (mã bút toán ngân hàng Napas/FT) bắt buộc và phải hợp lệ để chống trùng lặp.',
      );
    }

    const contractId = this.pawnContractService.resolveInternalContractId(dto.contractCode);

    return this.lock.withContractLock(`contract:${contractId}`, 10_000, async () => {
      return this.store.transact((state) => {
        const contract = this.pawnContractService.findContractOrThrow(state, dto.contractCode);
        const normalizedMemo =
          dto.transferMemo && sanitizeCleanText(dto.transferMemo).length > 0
            ? sanitizeCleanText(dto.transferMemo)
            : `TT ${contract.contractCode}`;

        const idempKey = `TXN:${bankTxnId.toUpperCase()}`;
        const existingReceipt = state.vietQrReceipts[idempKey];
        if (existingReceipt) {
          if (
            existingReceipt.updatedContract.contractCode.toUpperCase() !==
              contract.contractCode.toUpperCase() ||
            existingReceipt.settledAmountVnd !== settledAmount.toString()
          ) {
            throw new ConflictException(
              `Mã giao dịch ngân hàng "${bankTxnId}" đã được đối soát cho hợp đồng khác hoặc số tiền khác.`,
            );
          }
          return {
            ...existingReceipt,
            updatedContract: this.pawnContractService.toCustomerLookupDto(contract),
          };
        }

        if (
          contract.status === ContractStatus.REDEEMED ||
          contract.status === ContractStatus.LIQUIDATED ||
          contract.status === ContractStatus.CANCELLED ||
          VndMoney.of(contract.outstandingPrincipalVnd).isZero()
        ) {
          throw new ConflictException(
            `Hợp đồng ${contract.contractCode} đã ở trạng thái kết thúc (${contract.status}), không thể hạch toán tất toán VietQR.`,
          );
        }

        const outstandingPrincipal = VndMoney.of(contract.outstandingPrincipalVnd);
        const todayVn = this.clock.todayVn();
        const disbursedDateVn = contract.disbursedDateVn as VnLocalDate;
        const redeemAccrual = calculateSettlementAccrual({
          outstandingPrincipal,
          disbursedDateVn,
          nextDueDateVn: contract.nextDueDateVn as VnLocalDate,
          todayVn,
          policy: contract.policySnapshot,
          mode: 'REDEMPTION',
        });
        const renewalAccrual = calculateSettlementAccrual({
          outstandingPrincipal,
          disbursedDateVn,
          nextDueDateVn: contract.nextDueDateVn as VnLocalDate,
          todayVn,
          policy: contract.policySnapshot,
          mode: 'RENEWAL',
        });

        const fullPayoffAmount = outstandingPrincipal.add(redeemAccrual.totalChargeWithPenalty);

        // Cap overpayment at 200% of full payoff obligation to block fake TK 3388 liability inflation
        if (settledAmount.toBigInt() > fullPayoffAmount.toBigInt() * 2n) {
          throw new BadRequestException(
            `Số tiền chuyển khoản (${settledAmount.toString()} đ) vượt quá 200% tổng nghĩa vụ tất toán (${fullPayoffAmount.toString()} đ); cần kế toán đối soát thủ công.`,
          );
        }

        let settlementType: SimulateVietQrSettlementResponseDto['settlementType'];
        let customerOverpaymentCredited = VndMoney.ZERO;
        const legs: DoubleEntryLegInput[] = [];
        const channelLabel =
          meta.source === 'POS_SIMULATE' ? 'VietQR Mô phỏng Đối soát' : 'VietQR Napas 247';

        if (settledAmount.toBigInt() >= fullPayoffAmount.toBigInt()) {
          try {
            assertValidContractTransition(
              contract.status,
              ContractStatus.REDEEMED,
              contract.custodyState,
            );
          } catch (err) {
            throw new ConflictException(err instanceof Error ? err.message : String(err));
          }

          settlementType = 'FULL_REDEMPTION';
          legs.push({
            description: `Tất toán thu hồi nợ gốc qua ${channelLabel} hợp đồng ${contract.contractCode} (${normalizedMemo} • ${bankTxnId})`,
            debitAccount: LedgerAccountCategory.ASSET_HO_BANK_VIETQR,
            creditAccount: LedgerAccountCategory.ASSET_PRINCIPAL_RECEIVABLE,
            amount: outstandingPrincipal,
          });
          legs.push(
            ...this.ledgerService.buildChargeAllocationLegs({
              collectedCharge: redeemAccrual.totalCharge,
              periodBreakdown: redeemAccrual,
              overduePenalty: redeemAccrual.overduePenalty,
              assetDebitAccount: LedgerAccountCategory.ASSET_HO_BANK_VIETQR,
              contractCode: contract.contractCode,
              channelLabel,
            }),
          );

          const excess = settledAmount.subtract(fullPayoffAmount);
          if (excess.isPositive()) {
            customerOverpaymentCredited = excess;
            legs.push({
              description: `Tiền thừa VietQR chờ hoàn trả khách hàng hợp đồng ${contract.contractCode} (${bankTxnId})`,
              debitAccount: LedgerAccountCategory.ASSET_HO_BANK_VIETQR,
              creditAccount: LedgerAccountCategory.LIABILITY_CUSTOMER_OVERPAYMENT,
              amount: excess,
            });
          }

          contract.outstandingPrincipalVnd = '0';
          contract.status = ContractStatus.REDEEMED;
          if (contract.custodyState === CollateralCustodyState.BORROWED_BY_CUSTOMER_CAVET) {
            contract.custodyState = CollateralCustodyState.RELEASED_TO_CUSTOMER;
          }
        } else {
          if (settledAmount.toBigInt() < renewalAccrual.totalChargeWithPenalty.toBigInt()) {
            throw new BadRequestException(
              `Số tiền chuyển khoản (${settledAmount.toString()} đ) nhỏ hơn tổng lãi & phí đến hạn (${renewalAccrual.totalChargeWithPenalty.toString()} đ), chưa đủ điều kiện gia hạn hợp đồng.`,
            );
          }

          try {
            assertValidContractTransition(
              contract.status,
              ContractStatus.ACTIVE,
              contract.custodyState,
            );
          } catch (err) {
            throw new ConflictException(err instanceof Error ? err.message : String(err));
          }

          legs.push(
            ...this.ledgerService.buildChargeAllocationLegs({
              collectedCharge: renewalAccrual.totalCharge,
              periodBreakdown: renewalAccrual,
              overduePenalty: renewalAccrual.overduePenalty,
              assetDebitAccount: LedgerAccountCategory.ASSET_HO_BANK_VIETQR,
              contractCode: contract.contractCode,
              channelLabel,
            }),
          );

          // Cap principal paydown so active principal NEVER drops below 100.000 VND
          // (or negative -> RangeError 500 when daysPastDue >= 1 and redemptionCharges > renewalCharges)!
          const excessAfterRenewal = settledAmount.subtract(renewalAccrual.totalChargeWithPenalty);
          const {
            principalPaydown,
            newOutstandingPrincipal,
            customerOverpaymentSuspense,
          } = allocatePartialPrincipalPaydown({
            outstandingPrincipal,
            excessAfterRenewalCharges: excessAfterRenewal,
          });

          if (principalPaydown.isPositive()) {
            settlementType = 'PARTIAL_PRINCIPAL';
            legs.push({
              description: `Trả bớt nợ gốc qua ${channelLabel} hợp đồng ${contract.contractCode} (${normalizedMemo} • ${bankTxnId})`,
              debitAccount: LedgerAccountCategory.ASSET_HO_BANK_VIETQR,
              creditAccount: LedgerAccountCategory.ASSET_PRINCIPAL_RECEIVABLE,
              amount: principalPaydown,
            });

            const nextPeriod = calculatePeriodCharges(
              newOutstandingPrincipal,
              contract.policySnapshot.cycleDays,
              contract.policySnapshot,
            );
            contract.outstandingPrincipalVnd = newOutstandingPrincipal.toString();
            contract.monthlyInterestVnd = nextPeriod.statutoryInterest.toString();
            contract.monthlyFeeVnd = nextPeriod.appraisalFee
              .add(nextPeriod.storageFee)
              .toString();
          } else {
            settlementType = 'RENEWAL_INTEREST';
          }

          if (customerOverpaymentSuspense.isPositive()) {
            customerOverpaymentCredited = customerOverpaymentSuspense;
            legs.push({
              description: `Tiền thừa chuyển khoản VietQR tạm giữ chờ tất toán hợp đồng ${contract.contractCode} (${bankTxnId})`,
              debitAccount: LedgerAccountCategory.ASSET_HO_BANK_VIETQR,
              creditAccount: LedgerAccountCategory.LIABILITY_CUSTOMER_OVERPAYMENT,
              amount: customerOverpaymentSuspense,
            });
          }

          contract.status = ContractStatus.ACTIVE;
          contract.nextDueDateVn = computeNextDueDateAfterRenewal({
            currentNextDueDateVn: contract.nextDueDateVn as VnLocalDate,
            todayVn,
            policy: contract.policySnapshot,
          });
        }

        const receiptSeq = state.counters.nextReceiptSeq;
        state.counters.nextReceiptSeq += 1;
        const receiptCode = `VQR-446-${receiptSeq}`;

        this.ledgerService.appendBalancedBatchInState(state, {
          branchId: contract.branchId,
          contractCode: contract.contractCode,
          channel: PaymentChannel.VIETQR_TRANSFER,
          legs,
          actorStaffCode: meta.actorStaffCode,
          source: meta.source,
        });

        contract.liquidationLocked = true;
        this.liquidationService.lockItemsByContractCodeInState(state, contract.contractCode);
        this.complianceService.syncContractStatusInState(
          state,
          contract.contractCode,
          contract.status,
        );

        const updatedLookup = this.pawnContractService.toCustomerLookupDto(contract);
        const response: SimulateVietQrSettlementResponseDto = {
          settled: true,
          settlementType,
          receiptCode,
          settledAmountVnd: settledAmount.toString(),
          newStatus: contract.status,
          newDueDateVn: contract.nextDueDateVn,
          liquidationLocked: contract.liquidationLocked,
          ...(customerOverpaymentCredited.isPositive()
            ? { customerOverpaymentCreditedVnd: customerOverpaymentCredited.toString() }
            : {}),
          source: meta.source,
          actorStaffCode: meta.actorStaffCode,
          updatedContract: updatedLookup,
        };

        state.vietQrReceipts[idempKey] = response;
        return response;
      });
    });
  }

  /**
   * Bank webhook wrapper that records unmatched / underpaid / closed-contract incoming
   * Napas transfers into `TK 3388` suspense idempotently when `recordSuspenseOnReject === true`,
   * preventing bank webhook retry storms from dropping real customer funds.
   */
  public async settleBankWebhookWithOptionalSuspense(
    dto: SimulateVietQrSettlementRequestDto,
    meta: VietQrSettlementAuditMeta,
  ): Promise<SimulateVietQrSettlementResponseDto | VietQrSuspenseAckResponseDto> {
    if (!meta.recordSuspenseOnReject) {
      return this.settleVietQr(dto, meta);
    }

    try {
      return await this.settleVietQr(dto, meta);
    } catch (err) {
      const isBusinessMismatch =
        err instanceof NotFoundException ||
        err instanceof ConflictException ||
        err instanceof BadRequestException;
      if (!isBusinessMismatch) {
        throw err;
      }

      let settledAmount: VndMoney;
      try {
        settledAmount = VndMoney.of(dto.amountVnd);
      } catch {
        throw err;
      }
      const bankTxnId = sanitizeCleanText(dto.bankTxnId);
      if (!settledAmount.isPositive() || !/^[A-Za-z0-9_-]{6,80}$/.test(bankTxnId)) {
        throw err;
      }

      const cleanCode = sanitizeCleanText(dto.contractCode).toUpperCase() || 'UNMATCHED';
      const suspenseKey = `SUSPENSE:TXN:${bankTxnId.toUpperCase()}`;
      const reason = err instanceof Error ? err.message : String(err);

      return this.lock.withContractLock(`suspense:${bankTxnId.toUpperCase()}`, 10_000, async () => {
        return this.store.transact((state) => {
          const existingSuspense = state.vietQrSuspenseRecords?.[suspenseKey];
          if (existingSuspense) {
            if (existingSuspense.settledAmountVnd !== settledAmount.toString()) {
              throw new ConflictException(
                `Mã giao dịch ngân hàng "${bankTxnId}" đã ghi nhận treo đối soát với số tiền khác.`,
              );
            }
            return existingSuspense;
          }

          const matchedBranchId =
            state.contracts.find((c) => c.contractCode.toUpperCase() === cleanCode)?.branchId ??
            state.branches[0]?.id ??
            'BR-HCM-Q10';

          const receiptSeq = state.counters.nextReceiptSeq;
          state.counters.nextReceiptSeq += 1;
          const receiptCode = `VQR-SUSP-${receiptSeq}`;

          this.ledgerService.appendBalancedBatchInState(state, {
            branchId: matchedBranchId,
            contractCode: cleanCode,
            channel: PaymentChannel.VIETQR_TRANSFER,
            actorStaffCode: meta.actorStaffCode,
            source: 'VIETQR_SUSPENSE',
            legs: [
              {
                description: `Thu chuyển khoản VietQR treo chờ kế toán đối soát (${cleanCode} • ${bankTxnId})`,
                debitAccount: LedgerAccountCategory.ASSET_HO_BANK_VIETQR,
                creditAccount: LedgerAccountCategory.LIABILITY_CUSTOMER_OVERPAYMENT,
                amount: settledAmount,
              },
            ],
          });

          const ack: VietQrSuspenseAckResponseDto = {
            settled: false,
            suspenseRecorded: true,
            suspenseReason: reason,
            receiptCode,
            settledAmountVnd: settledAmount.toString(),
            bankTxnId,
            contractCode: cleanCode,
            source: meta.source,
          };
          state.vietQrSuspenseRecords = {
            ...(state.vietQrSuspenseRecords ?? {}),
            [suspenseKey]: ack,
          };
          return ack;
        });
      });
    }
  }
}
