import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AppraisalMode,
  AssetCategoryCode,
  LeadStatus,
  StaffRole,
  type AuthenticatedStaffProfileDto,
  type ClaimLeadRequestDto,
  type CreateLeadRequestDto,
  type LeadRecordDto,
} from '@webcamdo/contracts';
import { VndMoney, type ClockProvider } from '@webcamdo/financial-engine';
import { CLOCK_PROVIDER } from '../../../common/clock/clock.provider';
import {
  assertStaffCanAccessBranch,
  getOptionalRequestContext,
  resolveScopedBranchFilter,
} from '../../../common/context/request-context';
import {
  CONTRACT_MUTATION_LOCK,
  type ContractMutationLockPort,
} from '../../../common/lock/contract-lock.port';
import {
  assertNoCiphertextEnvelope,
  sanitizeCleanText,
} from '../../../common/security/crypto-vault';
import { JsonFileStoreService } from '../../../common/store/json-file-store.service';
import type { PersistedStoreState } from '../../../common/store/store.types';
import { BranchesService } from '../../iam-org';

const DEFAULT_CATEGORY_LABELS: Record<string, string> = {
  CAR: 'Ô tô (Cầm xe / Vay cà vẹt ô tô)',
  MOTORBIKE: 'Xe máy (Cầm xe / Vay cà vẹt xe máy)',
  PHONE: 'Điện thoại (iPhone, Samsung niêm phong)',
  LAPTOP: 'Laptop & MacBook (Tủ chống ẩm niêm phong)',
  CAMERA: 'Máy ảnh & Ống kính (Tủ chống ẩm chuyên dụng)',
  CAR_CAVET: 'Cà vẹt Ô tô chính chủ',
  MOTORBIKE_CAVET: 'Cà vẹt Xe máy chính chủ',
  MOTORBIKE_CUSTODY: 'Xe máy lưu kho PCCC',
  PHONE_LAPTOP: 'Điện thoại / MacBook nguyên niêm phong',
  LUXURY_WATCH_GOLD: 'Đồng hồ Thụy Sĩ & Vàng 9999',
  LUXURY_BAG: 'Túi hiệu cao cấp',
};

const VALID_CATEGORIES = new Set<string>([
  ...Object.values(AssetCategoryCode),
  ...Object.keys(DEFAULT_CATEGORY_LABELS),
]);
const VALID_MODES = new Set<string>(Object.values(AppraisalMode));
const MAX_LEAD_ESTIMATED_VND = 2_000_000_000n;
const DUPLICATE_PHONE_COOLDOWN_MS = 2 * 60 * 1000;

@Injectable()
export class LeadsService {
  public constructor(
    @Inject(JsonFileStoreService) private readonly store: JsonFileStoreService,
    @Inject(BranchesService) private readonly branchesService: BranchesService,
    @Inject(CLOCK_PROVIDER) private readonly clock: ClockProvider,
    @Inject(CONTRACT_MUTATION_LOCK) private readonly lock: ContractMutationLockPort,
  ) {}

  public listLeads(filters?: { status?: string; branchId?: string }): LeadRecordDto[] {
    const branchScope = resolveScopedBranchFilter(filters?.branchId, (id) =>
      this.branchesService.resolveBranch(id),
    );

    return this.store.read((state) => {
      const filtered = state.leads.filter((lead) => {
        if (branchScope.mode === 'ALLOWED_SET' && !branchScope.branchIds.has(lead.branchId)) {
          return false;
        }
        if (
          filters?.status &&
          filters.status.trim().length > 0 &&
          filters.status.trim().toUpperCase() !== 'ALL'
        ) {
          if (lead.status.toUpperCase() !== filters.status.trim().toUpperCase()) {
            return false;
          }
        }
        return true;
      });

      return [...filtered].sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
    });
  }

  public getLeadById(idOrTicket: string): LeadRecordDto {
    const normalized = idOrTicket.trim().toUpperCase().replace(/^#/, '');
    const found = this.store.read((state) =>
      state.leads.find(
        (lead) =>
          lead.id.toUpperCase() === idOrTicket.trim().toUpperCase() ||
          lead.ticketCode.toUpperCase().replace(/^#/, '') === normalized,
      ),
    );
    if (!found) {
      throw new NotFoundException(`Không tìm thấy phiếu thẩm định "${idOrTicket}".`);
    }
    assertStaffCanAccessBranch(found.branchId);
    return found;
  }

  public async createLead(dto: CreateLeadRequestDto): Promise<LeadRecordDto> {
    assertNoCiphertextEnvelope(dto.customerName, 'customerName');
    assertNoCiphertextEnvelope(dto.modelName, 'modelName');
    assertNoCiphertextEnvelope(dto.note, 'note');

    const cleanPhone = sanitizeCleanText(dto.phone).replace(/\s+/g, '');
    if (!/^0[35789]\d{8}$/.test(cleanPhone)) {
      throw new BadRequestException(
        'Số điện thoại không hợp lệ (cần đúng 10 chữ số di động Việt Nam).',
      );
    }

    if (!VALID_CATEGORIES.has(dto.assetCategory)) {
      throw new BadRequestException(`Danh mục tài sản không hợp lệ: "${String(dto.assetCategory)}".`);
    }
    if (!VALID_MODES.has(dto.appraisalMode)) {
      throw new BadRequestException(`Hình thức thẩm định không hợp lệ: "${String(dto.appraisalMode)}".`);
    }

    let estimatedLoan = VndMoney.of('20000000');
    if (dto.estimatedLoanVnd && dto.estimatedLoanVnd.trim().length > 0) {
      try {
        estimatedLoan = VndMoney.of(dto.estimatedLoanVnd);
      } catch {
        throw new BadRequestException('estimatedLoanVnd phải là chuỗi số nguyên VNĐ hợp lệ.');
      }
      if (!estimatedLoan.isPositive() || estimatedLoan.toBigInt() > MAX_LEAD_ESTIMATED_VND) {
        throw new BadRequestException(
          'Hạn mức thẩm định dự kiến phải từ 100.000 đ đến 2.000.000.000 đ.',
        );
      }
    }

    const branch = this.branchesService.resolveBranch(dto.branchId);
    const now = this.clock.now();
    const slaDeadlineIso = new Date(now.getTime() + 3 * 60 * 1000).toISOString();

    const categoryCode = dto.assetCategory;
    const cleanedName = sanitizeCleanText(dto.customerName);
    const customerName = cleanedName.length > 0 ? cleanedName : 'Khách hàng Cầm Đồ Thảo Ty';
    const cleanedModel = sanitizeCleanText(dto.modelName);
    const modelName =
      cleanedModel.length > 0
        ? cleanedModel
        : (DEFAULT_CATEGORY_LABELS[categoryCode] ?? 'Tài sản thẩm định nhanh');
    const cleanedNote = sanitizeCleanText(dto.note);

    return this.lock.withContractLock(`lead-phone:${cleanPhone}`, 5_000, async () => {
      return this.store.transact((state) => {
        const recentDuplicate = state.leads.find(
          (l) =>
            l.phone === cleanPhone &&
            l.status === LeadStatus.NEW &&
            now.getTime() - new Date(l.createdAtIso).getTime() < DUPLICATE_PHONE_COOLDOWN_MS,
        );
        if (recentDuplicate) {
          // Never disclose another caller's ticketCode in duplicate 409 error response
          throw new ConflictException(
            'Số điện thoại này vừa gửi phiếu thẩm định. Chuyên viên Cầm Đồ Thảo Ty đang liên hệ trong 3 phút!',
          );
        }

        const seq = state.counters.nextLeadSeq;
        state.counters.nextLeadSeq += 1;

        const leadRecord: LeadRecordDto = {
          id: `LEAD-446-${seq}`,
          ticketCode: `#446-${seq}`,
          customerName,
          phone: cleanPhone,
          assetCategory: categoryCode,
          appraisalMode: dto.appraisalMode,
          branchId: branch.id,
          branchName: branch.name,
          estimatedLoanVnd: estimatedLoan.toString(),
          modelName,
          status: LeadStatus.NEW,
          slaDeadlineIso,
          createdAtIso: now.toISOString(),
          ...(cleanedNote.length > 0 ? { note: cleanedNote } : {}),
        };

        state.leads.unshift(leadRecord);
        return leadRecord;
      });
    });
  }

  public async claimLead(
    idOrTicket: string,
    dto: ClaimLeadRequestDto,
    authenticatedStaff?: AuthenticatedStaffProfileDto,
  ): Promise<LeadRecordDto> {
    assertNoCiphertextEnvelope(dto.staffName, 'staffName');
    const normalized = idOrTicket.trim().toUpperCase().replace(/^#/, '');
    return this.lock.withContractLock(`lead:${normalized}`, 5_000, async () => {
      return this.store.transact((state) => {
        const idx = state.leads.findIndex(
          (l) =>
            l.id.toUpperCase() === idOrTicket.trim().toUpperCase() ||
            l.ticketCode.toUpperCase().replace(/^#/, '') === normalized,
        );
        if (idx === -1) {
          throw new NotFoundException(`Không tìm thấy phiếu thẩm định "${idOrTicket}".`);
        }

        const existing = state.leads[idx]!;
        assertStaffCanAccessBranch(existing.branchId);

        if (existing.status === LeadStatus.CONVERTED) {
          throw new ConflictException(
            `Phiếu ${existing.ticketCode} đã được chuyển thành hợp đồng ${existing.convertedContractCode ?? ''}.`,
          );
        }

        // Prevent overwriting an already-claimed lead
        if (existing.status === LeadStatus.CLAIMED) {
          throw new ConflictException(
            `Phiếu ${existing.ticketCode} đã được tiếp nhận bởi ${existing.claimedByStaff ?? 'nhân sự khác'}.`,
          );
        }

        const ctx = getOptionalRequestContext();
        const cleanedStaffName = sanitizeCleanText(dto.staffName);
        const canAssignAssigneeName =
          authenticatedStaff?.role === StaffRole.SUPER_ADMIN ||
          authenticatedStaff?.role === StaffRole.BRANCH_MANAGER;

        const staffName =
          canAssignAssigneeName && cleanedStaffName.length > 0
            ? cleanedStaffName
            : (authenticatedStaff?.fullName ??
              (cleanedStaffName.length > 0 ? cleanedStaffName : undefined) ??
              ctx?.actorId ??
              'Chuyên viên Thẩm định 446');

        const updated: LeadRecordDto = {
          ...existing,
          status: LeadStatus.CLAIMED,
          claimedByStaff: staffName,
        };
        state.leads[idx] = updated;
        return updated;
      });
    });
  }

  /**
   * Mutates a source lead inside an active contract-creation transaction.
   * Enforces horizontal branch isolation so staff in Branch A cannot convert Branch B's lead.
   */
  public markLeadConvertedInState(
    state: PersistedStoreState,
    leadIdOrTicket: string,
    contractCode: string,
    targetBranchId: string,
  ): void {
    const normalized = leadIdOrTicket.trim().toUpperCase().replace(/^#/, '');
    const idx = state.leads.findIndex(
      (l) =>
        l.id.toUpperCase() === leadIdOrTicket.trim().toUpperCase() ||
        l.ticketCode.toUpperCase().replace(/^#/, '') === normalized,
    );
    if (idx === -1) {
      throw new NotFoundException(`Không tìm thấy phiếu thẩm định nguồn "${leadIdOrTicket}".`);
    }

    const existing = state.leads[idx]!;
    assertStaffCanAccessBranch(existing.branchId);

    if (existing.branchId !== targetBranchId) {
      throw new BadRequestException(
        `Phiếu thẩm định nguồn (${existing.ticketCode}) thuộc phòng giao dịch "${existing.branchId}", không khớp với phòng giao dịch lập hợp đồng "${targetBranchId}".`,
      );
    }

    if (existing.status === LeadStatus.CONVERTED) {
      throw new ConflictException(
        `Phiếu thẩm định nguồn (${existing.ticketCode}) đã được chuyển đổi sang hợp đồng ${existing.convertedContractCode ?? ''}.`,
      );
    }

    state.leads[idx] = {
      ...existing,
      status: LeadStatus.CONVERTED,
      convertedContractCode: contractCode,
    };
  }
}
