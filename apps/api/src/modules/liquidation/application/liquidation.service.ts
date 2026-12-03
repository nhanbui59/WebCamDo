import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  BRAND_446,
  CollateralCustodyState,
  ContractStatus,
  DisbursementChannel,
  LedgerAccountCategory,
  LiquidationStatus,
  PaymentChannel,
  StaffRole,
  type LiquidationItemDto,
  type ReserveLiquidationRequestDto,
} from '@webcamdo/contracts';
import { VndMoney, type ClockProvider } from '@webcamdo/financial-engine';
import { CLOCK_PROVIDER } from '../../../common/clock/clock.provider';
import {
  assertStaffCanAccessBranch,
  getOptionalRequestContext,
} from '../../../common/context/request-context';
import {
  CONTRACT_MUTATION_LOCK,
  type ContractMutationLockPort,
} from '../../../common/lock/contract-lock.port';
import {
  assertNoCiphertextEnvelope,
  computeBlindIndex,
  sanitizeCleanText,
} from '../../../common/security/crypto-vault';
import { JsonFileStoreService } from '../../../common/store/json-file-store.service';
import type {
  PersistedStoreState,
  StoredLiquidationItemRecord,
} from '../../../common/store/store.types';
import { maskPhone, maskPhonePublicMinimal } from '../../../common/utils/privacy-mask';
import { ComplianceAnttService } from '../../compliance-antt';
import { BranchesService } from '../../iam-org';
import { LedgerTreasuryService, type DoubleEntryLegInput } from '../../ledger-treasury';

const RESERVATION_TTL_MS = 15 * 60 * 1000;
const MAX_DAILY_HOLDS_PER_PHONE = 2;

const ELIGIBLE_CONTRACT_STATUSES_FOR_LIQUIDATION_SALE = new Set<ContractStatus>([
  ContractStatus.OVERDUE,
  ContractStatus.PENDING_LIQUIDATION,
  ContractStatus.LIQUIDATING,
]);

function toLiquidationDto(
  record: StoredLiquidationItemRecord,
  isStaffViewer: boolean,
): LiquidationItemDto {
  return {
    id: record.id,
    sku: record.sku,
    title: record.title,
    categoryCode: record.categoryCode,
    imageUrl: record.imageUrl,
    originalPriceVnd: record.originalPriceVnd,
    liquidationPriceVnd: record.liquidationPriceVnd,
    discountPct: record.discountPct,
    conditionSummary: record.conditionSummary,
    inspectionStepsCount: record.inspectionStepsCount,
    branchId: record.branchId,
    branchName: record.branchName,
    status: record.status,
    ...(isStaffViewer && record.sourceContractCode !== undefined
      ? { sourceContractCode: record.sourceContractCode }
      : {}),
    ...(record.reservedUntilIso !== undefined ? { reservedUntilIso: record.reservedUntilIso } : {}),
    ...(record.reservedByPhoneMasked !== undefined
      ? {
          reservedByPhoneMasked: isStaffViewer
            ? record.reservedByPhoneMasked
            : maskPhonePublicMinimal(record.reservedByPhoneMasked),
        }
      : {}),
  };
}

@Injectable()
export class LiquidationService {
  public constructor(
    @Inject(JsonFileStoreService) private readonly store: JsonFileStoreService,
    @Inject(BranchesService) private readonly branchesService: BranchesService,
    @Inject(LedgerTreasuryService) private readonly ledgerService: LedgerTreasuryService,
    @Inject(ComplianceAnttService) private readonly complianceService: ComplianceAnttService,
    @Inject(CLOCK_PROVIDER) private readonly clock: ClockProvider,
    @Inject(CONTRACT_MUTATION_LOCK) private readonly lock: ContractMutationLockPort,
  ) {}

  public async listItems(filters?: {
    categoryCode?: string;
    status?: string;
    branchId?: string;
  }): Promise<LiquidationItemDto[]> {
    const nowIso = this.clock.now().toISOString();
    const todayVn = this.clock.todayVn();
    const hasExpired = this.store.read((state) =>
      state.liquidationItems.some(
        (item) =>
          item.status === LiquidationStatus.RESERVED &&
          item.reservedUntilIso !== undefined &&
          item.reservedUntilIso <= nowIso,
      ),
    );

    if (hasExpired) {
      await this.store.transact((state) => {
        this.releaseExpiredReservationsInState(state, nowIso, todayVn);
      });
    }

    const targetBranch =
      filters?.branchId &&
      filters.branchId.trim().length > 0 &&
      filters.branchId.trim().toUpperCase() !== 'ALL'
        ? this.branchesService.resolveBranch(filters.branchId)
        : undefined;

    const isStaffViewer = getOptionalRequestContext()?.actorType === 'STAFF';

    return this.store.read((state) => {
      return state.liquidationItems
        .filter((item) => {
          if (
            filters?.categoryCode &&
            filters.categoryCode.trim().length > 0 &&
            filters.categoryCode.trim().toUpperCase() !== 'ALL'
          ) {
            const reqCat = filters.categoryCode.trim().toUpperCase();
            const itemCat = item.categoryCode.toUpperCase();
            const matches =
              itemCat === reqCat ||
              (reqCat === 'CAR_CAVET' && itemCat === 'CAR') ||
              (reqCat === 'MOTORBIKE_CUSTODY' && itemCat === 'MOTORBIKE') ||
              (reqCat === 'MOTORBIKE_CAVET' && itemCat === 'MOTORBIKE') ||
              (reqCat === 'PHONE_LAPTOP' && (itemCat === 'PHONE' || itemCat === 'LAPTOP')) ||
              (reqCat === 'LUXURY_WATCH_GOLD' && itemCat === 'CAMERA') ||
              (reqCat === 'LUXURY_BAG' && itemCat === 'CAMERA') ||
              (reqCat === 'CAR' && itemCat === 'CAR_CAVET') ||
              (reqCat === 'MOTORBIKE' &&
                (itemCat === 'MOTORBIKE_CUSTODY' || itemCat === 'MOTORBIKE_CAVET')) ||
              (reqCat === 'PHONE' && itemCat === 'PHONE_LAPTOP') ||
              (reqCat === 'LAPTOP' && itemCat === 'PHONE_LAPTOP') ||
              (reqCat === 'CAMERA' &&
                (itemCat === 'LUXURY_WATCH_GOLD' || itemCat === 'LUXURY_BAG'));
            if (!matches) {
              return false;
            }
          }
          if (
            filters?.status &&
            filters.status.trim().length > 0 &&
            filters.status.trim().toUpperCase() !== 'ALL'
          ) {
            if (item.status.toUpperCase() !== filters.status.trim().toUpperCase()) {
              return false;
            }
          }
          if (targetBranch && item.branchId !== targetBranch.id) {
            return false;
          }
          return true;
        })
        .map((item) => toLiquidationDto(item, isStaffViewer));
    });
  }

  public async reserveItem(
    idOrSku: string,
    dto: ReserveLiquidationRequestDto,
  ): Promise<LiquidationItemDto> {
    assertNoCiphertextEnvelope(dto.customerName, 'customerName');
    const cleanPhone = sanitizeCleanText(dto.phone).replace(/\s+/g, '');
    if (!/^0[35789]\d{8}$/.test(cleanPhone)) {
      throw new BadRequestException(
        'Số điện thoại đặt giữ chỗ không hợp lệ (cần 10 chữ số di động Việt Nam).',
      );
    }
    const cleanName = sanitizeCleanText(dto.customerName);
    if (cleanName.length < 2) {
      throw new BadRequestException('Vui lòng nhập họ tên người đặt giữ chỗ hợp lệ.');
    }

    const maskedPhone = maskPhone(cleanPhone);
    const phoneBlindIndex = computeBlindIndex(cleanPhone);
    const needle = idOrSku.trim().toUpperCase();

    return this.lock.withContractLock(`liquidation:${needle}`, 5_000, async () => {
      return this.store.transact((state) => {
        const now = this.clock.now();
        const nowIso = now.toISOString();
        const todayVn = this.clock.todayVn();
        this.releaseExpiredReservationsInState(state, nowIso, todayVn);

        // Exact HMAC blind-index active hold check (eliminates 0909***868 collision)
        const activeHoldBySamePhone = state.liquidationItems.find(
          (it) =>
            it.status === LiquidationStatus.RESERVED &&
            (it.reservedByPhoneBlindIndex
              ? it.reservedByPhoneBlindIndex === phoneBlindIndex
              : it.reservedByPhoneMasked === maskedPhone),
        );
        if (activeHoldBySamePhone) {
          throw new ConflictException(
            `Số điện thoại này đang giữ chỗ tài sản ${activeHoldBySamePhone.sku}. Mỗi khách hàng chỉ giữ chỗ tối đa 01 tài sản cùng lúc.`,
          );
        }

        // Daily per-phone reservation cap stored in state
        const dailyKey = `${todayVn}:${phoneBlindIndex}`;
        const dailyHolds = state.liquidationDailyPhoneHolds?.[dailyKey] ?? 0;
        if (dailyHolds >= MAX_DAILY_HOLDS_PER_PHONE) {
          throw new HttpException(
            `Số điện thoại này đã đạt giới hạn số lần đặt giữ chỗ trong ngày. Vui lòng liên hệ Hotline ${BRAND_446.hotlinePrimary}.`,
            HttpStatus.TOO_MANY_REQUESTS,
          );
        }

        const idx = state.liquidationItems.findIndex(
          (item) => item.id.toUpperCase() === needle || item.sku.toUpperCase() === needle,
        );
        if (idx === -1) {
          throw new NotFoundException(`Không tìm thấy tài sản thanh lý "${idOrSku}".`);
        }

        const existing = state.liquidationItems[idx]!;
        if (existing.status === LiquidationStatus.LOCKED_BY_CONTRACT) {
          throw new ConflictException(
            `Tài sản ${existing.sku} đã tạm khóa thanh lý do chủ hợp đồng vừa đóng lãi gia hạn.`,
          );
        }
        if (existing.status === LiquidationStatus.RESERVED) {
          throw new ConflictException(
            `Tài sản ${existing.sku} đang được khách hàng khác giữ chỗ 15 phút (đến ${existing.reservedUntilIso ?? ''}).`,
          );
        }
        if (existing.status !== LiquidationStatus.AVAILABLE) {
          throw new ConflictException(`Tài sản ${existing.sku} hiện không còn khả dụng.`);
        }

        const reservedUntilIso = new Date(now.getTime() + RESERVATION_TTL_MS).toISOString();
        const storedRecord: StoredLiquidationItemRecord = {
          id: existing.id,
          sku: existing.sku,
          title: existing.title,
          categoryCode: existing.categoryCode,
          imageUrl: existing.imageUrl,
          originalPriceVnd: existing.originalPriceVnd,
          liquidationPriceVnd: existing.liquidationPriceVnd,
          discountPct: existing.discountPct,
          conditionSummary: existing.conditionSummary,
          inspectionStepsCount: existing.inspectionStepsCount,
          branchId: existing.branchId,
          branchName: existing.branchName,
          status: LiquidationStatus.RESERVED,
          ...(existing.sourceContractCode !== undefined
            ? { sourceContractCode: existing.sourceContractCode }
            : {}),
          reservedUntilIso,
          reservedByPhoneMasked: maskedPhone,
          reservedByPhoneBlindIndex: phoneBlindIndex,
        };

        state.liquidationItems[idx] = storedRecord;
        state.liquidationDailyPhoneHolds = {
          ...(state.liquidationDailyPhoneHolds ?? {}),
          [dailyKey]: dailyHolds + 1,
        };

        // Return confirmation DTO to the reserving buyer (never exposing sourceContractCode or blindIndex)
        return {
          ...toLiquidationDto(storedRecord, false),
          reservedByPhoneMasked: maskedPhone,
        };
      });
    });
  }

  public async updateItemStatusByStaff(
    idOrSku: string,
    nextStatus: LiquidationStatus,
    saleMeta?: {
      soldPriceVnd?: string | undefined;
      paymentChannel?: DisbursementChannel | undefined;
      buyerName?: string | undefined;
      buyerPhone?: string | undefined;
    },
  ): Promise<LiquidationItemDto> {
    if (saleMeta?.buyerName) {
      assertNoCiphertextEnvelope(saleMeta.buyerName, 'buyerName');
    }
    if (saleMeta?.buyerPhone) {
      assertNoCiphertextEnvelope(saleMeta.buyerPhone, 'buyerPhone');
    }

    let cleanBuyerPhone: string | undefined;
    let buyerPhoneBlindIndex: string | undefined;
    if (saleMeta?.buyerPhone && saleMeta.buyerPhone.trim().length > 0) {
      cleanBuyerPhone = sanitizeCleanText(saleMeta.buyerPhone).replace(/\s+/g, '');
      if (!/^0[35789]\d{8}$/.test(cleanBuyerPhone)) {
        throw new BadRequestException(
          'Số điện thoại người mua thanh lý không hợp lệ (cần 10 chữ số di động Việt Nam).',
        );
      }
      buyerPhoneBlindIndex = computeBlindIndex(cleanBuyerPhone);
    }
    const cleanBuyerName =
      saleMeta?.buyerName && sanitizeCleanText(saleMeta.buyerName).length > 0
        ? sanitizeCleanText(saleMeta.buyerName)
        : undefined;

    const needle = idOrSku.trim().toUpperCase();
    const linkedContractId = this.store.read((state) => {
      const item = state.liquidationItems.find(
        (it) => it.id.toUpperCase() === needle || it.sku.toUpperCase() === needle,
      );
      if (!item?.sourceContractCode) {
        return undefined;
      }
      return state.contracts.find(
        (c) => c.contractCode.toUpperCase() === item.sourceContractCode!.toUpperCase(),
      )?.id;
    });

    const executeSaleOrStatusMutation = async (): Promise<LiquidationItemDto> =>
      this.lock.withContractLock(`liquidation:${needle}`, 5_000, async () => {
        return this.store.transact((state) => {
          const idx = state.liquidationItems.findIndex(
            (item) => item.id.toUpperCase() === needle || item.sku.toUpperCase() === needle,
          );
          if (idx === -1) {
            throw new NotFoundException(`Không tìm thấy tài sản thanh lý "${idOrSku}".`);
          }

          const existing = state.liquidationItems[idx]!;
          assertStaffCanAccessBranch(existing.branchId);

          // Enforce strict liquidation state machine
          if (existing.status === LiquidationStatus.SOLD) {
            throw new ConflictException(
              `Tài sản ${existing.sku} đã hoàn tất bán thanh lý (SOLD), không thể hoàn tác hoặc đổi trạng thái.`,
            );
          }
          if (existing.status === LiquidationStatus.LOCKED_BY_CONTRACT) {
            throw new ConflictException(
              `Tài sản ${existing.sku} đang bị khóa do chủ hợp đồng đã đóng lãi hoặc tất toán.`,
            );
          }

          if (nextStatus === LiquidationStatus.AVAILABLE) {
            if (existing.status !== LiquidationStatus.RESERVED) {
              throw new ConflictException(
                `Chỉ được mở lại trạng thái AVAILABLE từ tài sản đang giữ chỗ (hiện tại: ${existing.status}).`,
              );
            }
          } else if (nextStatus === LiquidationStatus.SOLD) {
            if (
              existing.status !== LiquidationStatus.AVAILABLE &&
              existing.status !== LiquidationStatus.RESERVED
            ) {
              throw new ConflictException(
                `Không thể chuyển tài sản từ trạng thái ${existing.status} sang SOLD.`,
              );
            }

            const linkedContract = existing.sourceContractCode
              ? state.contracts.find(
                  (c) =>
                    c.contractCode.toUpperCase() === existing.sourceContractCode!.toUpperCase(),
                )
              : undefined;

            if (
              linkedContract &&
              !ELIGIBLE_CONTRACT_STATUSES_FOR_LIQUIDATION_SALE.has(linkedContract.status)
            ) {
              throw new ConflictException(
                `Hợp đồng gốc ${linkedContract.contractCode} đang ở trạng thái ${linkedContract.status}, không đủ điều kiện xuất bán thanh lý.`,
              );
            }

            const rawSoldPrice = saleMeta?.soldPriceVnd ?? existing.liquidationPriceVnd;
            let soldPrice: VndMoney;
            try {
              soldPrice = VndMoney.of(rawSoldPrice);
            } catch {
              throw new BadRequestException('soldPriceVnd phải là số nguyên VNĐ dương hợp lệ.');
            }
            if (!soldPrice.isPositive()) {
              throw new BadRequestException('Giá bán thanh lý thực thu phải lớn hơn 0 VNĐ.');
            }

            // Enforce listed liquidation price floor unless caller is SUPER_ADMIN or HO_ACCOUNTANT
            const listedFloorPrice = VndMoney.of(existing.liquidationPriceVnd);
            const ctx = getOptionalRequestContext();
            const canOverridePriceFloor =
              ctx?.staffRole === StaffRole.SUPER_ADMIN ||
              ctx?.staffRole === StaffRole.HO_ACCOUNTANT;
            if (soldPrice.toBigInt() < listedFloorPrice.toBigInt() && !canOverridePriceFloor) {
              throw new BadRequestException(
                `Giá bán thanh lý thực thu (${soldPrice.toString()} đ) thấp hơn giá niêm yết (${listedFloorPrice.toString()} đ). Cần Kế toán Hội Sở hoặc Ban Giám Đốc phê duyệt giảm giá thanh lý.`,
              );
            }

            const payChannel = saleMeta?.paymentChannel ?? DisbursementChannel.BRANCH_CASH;
            const debitAccount =
              payChannel === DisbursementChannel.BRANCH_CASH
                ? LedgerAccountCategory.ASSET_BRANCH_CASH
                : LedgerAccountCategory.ASSET_HO_BANK_VIETQR;
            const ledgerChannel =
              payChannel === DisbursementChannel.BRANCH_CASH
                ? PaymentChannel.BRANCH_CASH
                : PaymentChannel.BANK_TRANSFER;
            const buyerLabel = cleanBuyerName ? ` • Người mua: ${cleanBuyerName}` : '';

            // When linked contract has open principal receivable, clear 1311_PRINCIPAL_RECEIVABLE,
            // credit excess to 7112_LIQUIDATION_PROCEEDS, and close the linked contract to LIQUIDATED!
            const openPrincipal = linkedContract
              ? VndMoney.of(linkedContract.outstandingPrincipalVnd)
              : VndMoney.ZERO;

            if (linkedContract && openPrincipal.isPositive()) {
              const legs: DoubleEntryLegInput[] = [];
              if (soldPrice.toBigInt() >= openPrincipal.toBigInt()) {
                legs.push({
                  description: `Thu hồi nợ gốc từ bán thanh lý ${existing.sku} (${existing.title}${buyerLabel}) hợp đồng ${linkedContract.contractCode}`,
                  debitAccount,
                  creditAccount: LedgerAccountCategory.ASSET_PRINCIPAL_RECEIVABLE,
                  amount: openPrincipal,
                });
                const excessProceeds = soldPrice.subtract(openPrincipal);
                if (excessProceeds.isPositive()) {
                  legs.push({
                    description: `Chênh lệch thu bán thanh lý vượt nợ gốc ${existing.sku} hợp đồng ${linkedContract.contractCode}`,
                    debitAccount,
                    creditAccount: LedgerAccountCategory.REVENUE_LIQUIDATION_SALE,
                    amount: excessProceeds,
                  });
                }
              } else {
                legs.push({
                  description: `Thu tiền bán thanh lý tài sản ${existing.sku} thu hồi một phần nợ gốc hợp đồng ${linkedContract.contractCode}`,
                  debitAccount,
                  creditAccount: LedgerAccountCategory.ASSET_PRINCIPAL_RECEIVABLE,
                  amount: soldPrice,
                });
                legs.push({
                  description: `Kết chuyển chênh lệch thiếu hụt bán thanh lý ${existing.sku} hợp đồng ${linkedContract.contractCode}`,
                  debitAccount: LedgerAccountCategory.REVENUE_LIQUIDATION_SALE,
                  creditAccount: LedgerAccountCategory.ASSET_PRINCIPAL_RECEIVABLE,
                  amount: openPrincipal.subtract(soldPrice),
                });
              }

              this.ledgerService.appendBalancedBatchInState(state, {
                branchId: linkedContract.branchId,
                contractCode: linkedContract.contractCode,
                channel: ledgerChannel,
                source: 'LIQUIDATION_SALE',
                legs,
              });

              linkedContract.status = ContractStatus.LIQUIDATED;
              linkedContract.outstandingPrincipalVnd = '0';
              linkedContract.custodyState = CollateralCustodyState.TRANSFERRED_TO_LIQUIDATION;
              linkedContract.liquidationLocked = true;
              this.complianceService.syncContractStatusInState(
                state,
                linkedContract.contractCode,
                ContractStatus.LIQUIDATED,
              );
            } else {
              // Standalone / pre-settled liquidation item: credit 7112_LIQUIDATION_PROCEEDS under item SKU
              this.ledgerService.appendBalancedBatchInState(state, {
                branchId: existing.branchId,
                contractCode: existing.sku,
                channel: ledgerChannel,
                source: 'LIQUIDATION_SALE',
                legs: [
                  {
                    description: `Thu tiền bán thanh lý tài sản ${existing.sku} (${existing.title}${buyerLabel})`,
                    debitAccount,
                    creditAccount: LedgerAccountCategory.REVENUE_LIQUIDATION_SALE,
                    amount: soldPrice,
                  },
                ],
              });
            }

            const soldRecord: StoredLiquidationItemRecord = {
              id: existing.id,
              sku: existing.sku,
              title: existing.title,
              categoryCode: existing.categoryCode,
              imageUrl: existing.imageUrl,
              originalPriceVnd: existing.originalPriceVnd,
              liquidationPriceVnd: existing.liquidationPriceVnd,
              discountPct: existing.discountPct,
              conditionSummary: existing.conditionSummary,
              inspectionStepsCount: existing.inspectionStepsCount,
              branchId: existing.branchId,
              branchName: existing.branchName,
              status: LiquidationStatus.SOLD,
              ...(existing.sourceContractCode !== undefined
                ? { sourceContractCode: existing.sourceContractCode }
                : {}),
              soldPriceVnd: soldPrice.toString(),
              soldAtIso: this.clock.now().toISOString(),
              ...(ctx?.actorId ? { soldByStaffCode: ctx.actorId } : {}),
              ...(cleanBuyerName ? { buyerName: cleanBuyerName } : {}),
              ...(cleanBuyerPhone ? { buyerPhone: cleanBuyerPhone } : {}),
              ...(buyerPhoneBlindIndex ? { buyerPhoneBlindIndex } : {}),
            };
            state.liquidationItems[idx] = soldRecord;
            return toLiquidationDto(soldRecord, true);
          }

          const updated: StoredLiquidationItemRecord = {
            id: existing.id,
            sku: existing.sku,
            title: existing.title,
            categoryCode: existing.categoryCode,
            imageUrl: existing.imageUrl,
            originalPriceVnd: existing.originalPriceVnd,
            liquidationPriceVnd: existing.liquidationPriceVnd,
            discountPct: existing.discountPct,
            conditionSummary: existing.conditionSummary,
            inspectionStepsCount: existing.inspectionStepsCount,
            branchId: existing.branchId,
            branchName: existing.branchName,
            status: nextStatus,
            ...(existing.sourceContractCode !== undefined
              ? { sourceContractCode: existing.sourceContractCode }
              : {}),
          };
          state.liquidationItems[idx] = updated;
          return toLiquidationDto(updated, true);
        });
      });

    if (linkedContractId) {
      return this.lock.withContractLock(
        `contract:${linkedContractId}`,
        10_000,
        executeSaleOrStatusMutation,
      );
    }
    return executeSaleOrStatusMutation();
  }

  public lockItemsByContractCodeInState(state: PersistedStoreState, contractCode: string): number {
    const normalizedCode = contractCode.trim().toUpperCase();
    let lockedCount = 0;

    for (let i = 0; i < state.liquidationItems.length; i += 1) {
      const item = state.liquidationItems[i]!;
      if (
        item.sourceContractCode &&
        item.sourceContractCode.toUpperCase() === normalizedCode &&
        item.status !== LiquidationStatus.SOLD
      ) {
        state.liquidationItems[i] = {
          id: item.id,
          sku: item.sku,
          title: item.title,
          categoryCode: item.categoryCode,
          imageUrl: item.imageUrl,
          originalPriceVnd: item.originalPriceVnd,
          liquidationPriceVnd: item.liquidationPriceVnd,
          discountPct: item.discountPct,
          conditionSummary: item.conditionSummary,
          inspectionStepsCount: item.inspectionStepsCount,
          branchId: item.branchId,
          branchName: item.branchName,
          status: LiquidationStatus.LOCKED_BY_CONTRACT,
          sourceContractCode: item.sourceContractCode,
        };
        lockedCount += 1;
      }
    }

    return lockedCount;
  }

  public releaseExpiredReservationsInState(
    state: PersistedStoreState,
    nowIso: string,
    todayVn?: string,
  ): void {
    for (let i = 0; i < state.liquidationItems.length; i += 1) {
      const item = state.liquidationItems[i]!;
      if (
        item.status === LiquidationStatus.RESERVED &&
        item.reservedUntilIso !== undefined &&
        item.reservedUntilIso <= nowIso
      ) {
        state.liquidationItems[i] = {
          id: item.id,
          sku: item.sku,
          title: item.title,
          categoryCode: item.categoryCode,
          imageUrl: item.imageUrl,
          originalPriceVnd: item.originalPriceVnd,
          liquidationPriceVnd: item.liquidationPriceVnd,
          discountPct: item.discountPct,
          conditionSummary: item.conditionSummary,
          inspectionStepsCount: item.inspectionStepsCount,
          branchId: item.branchId,
          branchName: item.branchName,
          status: LiquidationStatus.AVAILABLE,
          ...(item.sourceContractCode !== undefined
            ? { sourceContractCode: item.sourceContractCode }
            : {}),
        };
      }
    }

    // Prune daily phone hold counters from previous days so store.json never bloats unboundedly
    const effectiveToday = todayVn ?? this.clock.todayVn();
    if (state.liquidationDailyPhoneHolds) {
      const activeHolds: Record<string, number> = {};
      const prefix = `${effectiveToday}:`;
      for (const [k, v] of Object.entries(state.liquidationDailyPhoneHolds)) {
        if (k.startsWith(prefix)) {
          activeHolds[k] = v;
        }
      }
      state.liquidationDailyPhoneHolds = activeHolds;
    }
  }
}
