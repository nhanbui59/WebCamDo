import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import {
  CollateralCustodyState,
  ContractStatus,
} from '@webcamdo/contracts';
import { sanitizeCleanText } from '../../../common/security/crypto-vault';

const SAFE_SEAL_BARCODE_REGEX = /^[#A-Za-z0-9_-]{3,64}$/;
const SAFE_VAULT_BAY_REGEX = /^[A-Za-z0-9_\u00C0-\u1EF9-]{2,64}$/;

const VEHICLE_CAVET_ELIGIBLE_CODES = new Set([
  'CAR',
  'MOTORBIKE',
  'CAR_CAVET',
  'MOTORBIKE_CAVET',
  'MOTORBIKE_CUSTODY',
]);

const LIQUIDATION_ELIGIBLE_CONTRACT_STATUSES = new Set<ContractStatus>([
  ContractStatus.OVERDUE,
  ContractStatus.PENDING_LIQUIDATION,
  ContractStatus.LIQUIDATING,
]);

const ALLOWED_ACTIVE_CUSTODY_TRANSITIONS: Readonly<
  Record<CollateralCustodyState, ReadonlySet<CollateralCustodyState>>
> = {
  [CollateralCustodyState.REGISTERED]: new Set([
    CollateralCustodyState.SEALED_AT_BRANCH_VAULT,
    CollateralCustodyState.BORROWED_BY_CUSTOMER_CAVET,
  ]),
  [CollateralCustodyState.BORROWED_BY_CUSTOMER_CAVET]: new Set([
    CollateralCustodyState.BORROWED_BY_CUSTOMER_CAVET,
    CollateralCustodyState.SEALED_AT_BRANCH_VAULT,
  ]),
  [CollateralCustodyState.SEALED_AT_BRANCH_VAULT]: new Set([
    CollateralCustodyState.SEALED_AT_BRANCH_VAULT,
    CollateralCustodyState.IN_TRANSIT_TO_CENTRAL,
    CollateralCustodyState.STORED_AT_CENTRAL_VAULT,
    CollateralCustodyState.BORROWED_BY_CUSTOMER_CAVET,
    CollateralCustodyState.TRANSFERRED_TO_LIQUIDATION,
  ]),
  [CollateralCustodyState.IN_TRANSIT_TO_CENTRAL]: new Set([
    CollateralCustodyState.IN_TRANSIT_TO_CENTRAL,
    CollateralCustodyState.STORED_AT_CENTRAL_VAULT,
    CollateralCustodyState.SEALED_AT_BRANCH_VAULT,
  ]),
  [CollateralCustodyState.STORED_AT_CENTRAL_VAULT]: new Set([
    CollateralCustodyState.STORED_AT_CENTRAL_VAULT,
    CollateralCustodyState.IN_TRANSIT_TO_BRANCH,
    CollateralCustodyState.SEALED_AT_BRANCH_VAULT,
    CollateralCustodyState.TRANSFERRED_TO_LIQUIDATION,
  ]),
  [CollateralCustodyState.IN_TRANSIT_TO_BRANCH]: new Set([
    CollateralCustodyState.IN_TRANSIT_TO_BRANCH,
    CollateralCustodyState.SEALED_AT_BRANCH_VAULT,
  ]),
  [CollateralCustodyState.TRANSFERRED_TO_LIQUIDATION]: new Set([
    CollateralCustodyState.TRANSFERRED_TO_LIQUIDATION,
    CollateralCustodyState.SEALED_AT_BRANCH_VAULT,
  ]),
  [CollateralCustodyState.RELEASED_TO_CUSTOMER]: new Set(),
};

@Injectable()
export class CollateralVaultService {
  public resolveInitialCustodyState(productCode: string): CollateralCustodyState {
    const code = productCode.toUpperCase();
    if (
      code === 'MOTORBIKE_CAVET' ||
      code === 'CAR_CAVET' ||
      code === 'CAR' ||
      code === 'MOTORBIKE'
    ) {
      return CollateralCustodyState.BORROWED_BY_CUSTOMER_CAVET;
    }
    return CollateralCustodyState.SEALED_AT_BRANCH_VAULT;
  }

  /**
   * Enforces physical collateral custody state machine:
   * - Terminal contract states (`LIQUIDATED`, `CANCELLED`) or already-released assets (`RELEASED_TO_CUSTOMER`) cannot transition.
   * - `REDEEMED` contracts allow vault recall (`CENTRAL -> IN_TRANSIT -> BRANCH`) and physical handover (`BRANCH -> RELEASED_TO_CUSTOMER`).
   * - Unredeemed contracts strictly forbid `RELEASED_TO_CUSTOMER`, forbid `BORROWED_BY_CUSTOMER_CAVET` on non-vehicles,
   * and forbid `TRANSFERRED_TO_LIQUIDATION` unless contract is overdue/pending liquidation.
   */
  public assertValidCustodyTransition(params: {
    currentCustody: CollateralCustodyState;
    nextCustody: CollateralCustodyState;
    contractStatus: ContractStatus;
    productCode: string;
  }): void {
    const { currentCustody, nextCustody, contractStatus, productCode } = params;

    if (
      contractStatus === ContractStatus.LIQUIDATED ||
      contractStatus === ContractStatus.CANCELLED
    ) {
      throw new ConflictException(
        `Không thể điều chuyển kho trên hợp đồng đã kết thúc (${contractStatus}).`,
      );
    }

    if (currentCustody === CollateralCustodyState.RELEASED_TO_CUSTOMER) {
      throw new ConflictException(
        'Tài sản đã bàn giao hoàn trả khách hàng, không thể thay đổi trạng thái lưu kho.',
      );
    }

    if (contractStatus === ContractStatus.REDEEMED) {
      const allowedPostRedeem = new Set<CollateralCustodyState>([
        CollateralCustodyState.RELEASED_TO_CUSTOMER,
        CollateralCustodyState.IN_TRANSIT_TO_BRANCH,
        CollateralCustodyState.SEALED_AT_BRANCH_VAULT,
      ]);
      if (!allowedPostRedeem.has(nextCustody)) {
        throw new ConflictException(
          `Hợp đồng đã tất toán (${contractStatus}) chỉ cho phép điều chuyển về PGD hoặc xác nhận bàn giao trả khách hàng.`,
        );
      }
      if (
        nextCustody === CollateralCustodyState.RELEASED_TO_CUSTOMER &&
        currentCustody !== CollateralCustodyState.SEALED_AT_BRANCH_VAULT &&
        currentCustody !== CollateralCustodyState.BORROWED_BY_CUSTOMER_CAVET
      ) {
        throw new ConflictException(
          `Cần điều chuyển tài sản từ "${currentCustody}" về két PGD trước khi bàn giao khách hàng.`,
        );
      }
      return;
    }

    if (nextCustody === CollateralCustodyState.RELEASED_TO_CUSTOMER) {
      throw new ConflictException(
        'Không thể chuyển trực tiếp trạng thái sang Đã bàn giao khách khi hợp đồng chưa tất toán thu hồi đủ gốc và lãi/phí.',
      );
    }

    if (
      nextCustody === CollateralCustodyState.BORROWED_BY_CUSTOMER_CAVET &&
      !VEHICLE_CAVET_ELIGIBLE_CODES.has(productCode.toUpperCase())
    ) {
      throw new ConflictException(
        `Danh mục tài sản "${productCode}" bắt buộc niêm phong lưu kho, không áp dụng chế độ giữ cà vẹt khách mượn xe.`,
      );
    }

    if (
      nextCustody === CollateralCustodyState.TRANSFERRED_TO_LIQUIDATION &&
      !LIQUIDATION_ELIGIBLE_CONTRACT_STATUSES.has(contractStatus)
    ) {
      throw new ConflictException(
        `Chỉ hợp đồng quá hạn / chờ thanh lý mới được chuyển sang kho thanh lý (hiện tại: ${contractStatus}).`,
      );
    }

    const allowedNext = ALLOWED_ACTIVE_CUSTODY_TRANSITIONS[currentCustody];
    if (!allowedNext || !allowedNext.has(nextCustody)) {
      throw new ConflictException(
        `Chuyển trạng thái lưu kho từ "${currentCustody}" sang "${nextCustody}" không hợp lệ theo quy trình kho két.`,
      );
    }
  }

  public generateSealBarcode(
    startSeq: number,
    customBarcode?: string,
    existingBarcodesUpper?: ReadonlySet<string>,
  ): string {
    const cleaned = sanitizeCleanText(customBarcode);
    if (cleaned.length > 0) {
      if (!SAFE_SEAL_BARCODE_REGEX.test(cleaned)) {
        throw new BadRequestException(
          'Mã vạch tem niêm phong (sealBarcode) chỉ chấp nhận chữ cái, chữ số, dấu #, gạch ngang (-) và gạch dưới (_).',
        );
      }
      return cleaned;
    }

    // Skip any `#SEAL-446-<N>` already assigned manually so custom seals NEVER brick auto-generation
    let seq = startSeq;
    let candidate = `#SEAL-446-${seq}`;
    while (existingBarcodesUpper?.has(candidate.toUpperCase())) {
      seq += 1;
      candidate = `#SEAL-446-${seq}`;
    }
    return candidate;
  }

  public generateVaultBayCode(
    branchId: string,
    productCode: string,
    seq: number,
    customVaultBay?: string,
  ): string {
    const cleaned = sanitizeCleanText(customVaultBay);
    if (cleaned.length > 0) {
      if (!SAFE_VAULT_BAY_REGEX.test(cleaned)) {
        throw new BadRequestException(
          'Mã ngăn tủ/két lưu trữ chứa ký tự không hợp lệ.',
        );
      }
      return cleaned;
    }
    const shortBranch = branchId.replace(/^BR-[A-Z]+-/, '');
    const code = productCode.toUpperCase();
    const seqStr = String(seq).slice(-3);

    if (code === 'CAMERA' || code === 'LUXURY_WATCH_GOLD' || code === 'LUXURY_BAG') {
      return `TỦ-ẨM-CAM-${shortBranch}-${seqStr}`;
    }
    if (code === 'LAPTOP') {
      return `TỦ-ẨM-LAP-${shortBranch}-${seqStr}`;
    }
    if (code === 'PHONE' || code === 'PHONE_LAPTOP') {
      return `TỦ-ẨM-PHONE-${shortBranch}-${seqStr}`;
    }
    if (code === 'CAR' || code === 'CAR_CAVET') {
      return `KÉT-OTO-${shortBranch}-${seqStr}`;
    }
    if (
      code === 'MOTORBIKE' ||
      code === 'MOTORBIKE_CUSTODY' ||
      code === 'MOTORBIKE_CAVET'
    ) {
      return `BÃI-PCCC-${shortBranch}-${seqStr}`;
    }
    return `BÃI-PCCC-${shortBranch}-${seqStr}`;
  }
}
