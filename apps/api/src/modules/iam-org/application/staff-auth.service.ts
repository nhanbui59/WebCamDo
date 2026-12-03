import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import {
  StaffRole,
  type AuthenticatedStaffProfileDto,
  type StaffLoginRequestDto,
  type StaffLoginResponseDto,
} from '@webcamdo/contracts';
import { resolveLoginIpSubnetBucket } from '../../../common/guards/rate-limit.guard';
import {
  hashPasswordScrypt,
  hashPasswordScryptAsync,
  isInsecureDevOrTestAllowed,
  signStaffJwt,
  verifyPasswordScryptAsync,
} from '../../../common/security/crypto-vault';
import { JsonFileStoreService } from '../../../common/store/json-file-store.service';

interface StaffCredentialRecord {
  readonly profile: AuthenticatedStaffProfileDto;
  readonly hasDedicatedEnvPassword: boolean;
  passwordHash: string;
  tokenVersion: number;
}

interface FailedAttemptWindowState {
  count: number;
  firstFailedAtMs: number;
  lastFailedAtMs: number;
  lockedUntilMs: number;
}

const PRIMARY_BRANCH_SCOPE = ['BR-HCM-Q10'] as const;

const KNOWN_INSECURE_DEFAULT_PW = 'CamDo446@2026';
const ACCOUNT_LOCKOUT_THRESHOLD = 5;
const ACCOUNT_LOCKOUT_DURATION_MS = 15 * 60_000;
const MAX_TRACKED_AUTH_BUCKETS = 10_000;

export const DEV_DEFAULT_STAFF_PASSWORD =
  process.env.POS_STAFF_DEFAULT_PASSWORD?.trim() || KNOWN_INSECURE_DEFAULT_PW;

function isStrongStaffPassword(pw: string): boolean {
  return (
    pw.length >= 12 &&
    pw !== KNOWN_INSECURE_DEFAULT_PW &&
    new Set(pw).size >= 6
  );
}

export function resolveEffectiveBootstrapPassword(): string {
  const configuredPw = process.env.POS_STAFF_DEFAULT_PASSWORD?.trim();
  if (!isInsecureDevOrTestAllowed()) {
    if (!configuredPw || !isStrongStaffPassword(configuredPw)) {
      throw new Error(
        'CRITICAL SECURITY CONFIG: POS_STAFF_DEFAULT_PASSWORD (>=12 high-entropy chars, different from known default) is mandatory.',
      );
    }
    return configuredPw;
  }
  return configuredPw && configuredPw.length > 0 ? configuredPw : KNOWN_INSECURE_DEFAULT_PW;
}

export function resolveStaffSpecificEnvPassword(
  staffCode: string,
  defaultPw: string,
): { password: string; hasDedicatedEnvPassword: boolean } {
  const envKey = `POS_PASSWORD_${staffCode.toUpperCase().replace(/[^A-Z0-9]/g, '_')}`;
  const specific = process.env[envKey]?.trim();
  if (specific && specific.length > 0) {
    if (!isStrongStaffPassword(specific)) {
      if (!isInsecureDevOrTestAllowed()) {
        throw new Error(
          `CRITICAL SECURITY CONFIG: ${envKey} fails password strength policy (>=12 chars, >=6 distinct chars, different from default).`,
        );
      }
      return { password: defaultPw, hasDedicatedEnvPassword: false };
    }
    return {
      password: specific,
      hasDedicatedEnvPassword: specific !== defaultPw,
    };
  }
  return { password: defaultPw, hasDedicatedEnvPassword: false };
}

@Injectable()
export class StaffAuthService {
  private readonly accountsByCode = new Map<string, StaffCredentialRecord>();
  private readonly revokedJtisInMemory = new Map<string, number>();
  private readonly failedAttemptsByAccountAndIp = new Map<string, FailedAttemptWindowState>();
  private readonly failedPasswordChangeByStaff = new Map<string, FailedAttemptWindowState>();
  private readonly dummyPasswordHash = hashPasswordScrypt(
    'dummy-constant-time-guard-password',
    'a1b2c3d4e5f60718293a4b5c6d7e8f90',
  );

  public constructor(
    @Optional() @Inject(JsonFileStoreService) private readonly store?: JsonFileStoreService,
  ) {
    const effectivePw = resolveEffectiveBootstrapPassword();

    const effectiveBranchScope = [...PRIMARY_BRANCH_SCOPE];

    const seedProfiles: readonly AuthenticatedStaffProfileDto[] = [
      {
        id: 'staff-tmq-446',
        staffCode: 'NV-446-018',
        fullName: 'Trần Minh Quân',
        role: StaffRole.TELLER,
        homeBranchId: 'BR-HCM-Q10',
        accessibleBranchIds: ['BR-HCM-Q10'],
      },
      {
        id: 'staff-lhn-446',
        staffCode: 'NV-446-024',
        fullName: 'Lê Hoàng Nam',
        role: StaffRole.APPRAISER,
        homeBranchId: 'BR-HCM-Q10',
        accessibleBranchIds: ['BR-HCM-Q10'],
      },
      {
        id: 'staff-lqk-446',
        staffCode: 'NV-446-042',
        fullName: 'Hoàng Gia Bảo',
        role: StaffRole.BRANCH_MANAGER,
        homeBranchId: 'BR-HCM-Q10',
        accessibleBranchIds: ['BR-HCM-Q10'],
      },
      {
        id: 'staff-pth-446',
        staffCode: 'NV-446-031',
        fullName: 'Phạm Thu Hà',
        role: StaffRole.CENTRAL_VAULT_KEEPER,
        homeBranchId: 'BR-HCM-Q10',
        accessibleBranchIds: effectiveBranchScope,
      },
      {
        id: 'staff-nbn-446',
        staffCode: 'KT-446-005',
        fullName: 'Nguyễn Bích Ngọc',
        role: StaffRole.HO_ACCOUNTANT,
        homeBranchId: 'BR-HCM-Q10',
        accessibleBranchIds: effectiveBranchScope,
      },
      {
        id: 'staff-admin-446',
        staffCode: 'AD-446-001',
        fullName: 'Quản Lý Thảo Ty',
        role: StaffRole.SUPER_ADMIN,
        homeBranchId: 'BR-HCM-Q10',
        accessibleBranchIds: effectiveBranchScope,
      },
    ];

    const persistedHashes = this.store?.read((s) => s.staffPasswordHashes) ?? {};
    const persistedVersions = this.store?.read((s) => s.staffTokenVersions) ?? {};
    const persistedRevokedJtis = this.store?.read((s) => s.revokedJtis) ?? {};
    const nowSec = Math.floor(Date.now() / 1000);

    for (const [jti, expSec] of Object.entries(persistedRevokedJtis)) {
      if (expSec > nowSec) {
        this.revokedJtisInMemory.set(jti, expSec);
      }
    }

    for (const profile of seedProfiles) {
      const codeKey = profile.staffCode.toUpperCase();
      const { password: staffEnvPw, hasDedicatedEnvPassword } = resolveStaffSpecificEnvPassword(
        codeKey,
        effectivePw,
      );
      this.accountsByCode.set(codeKey, {
        profile,
        hasDedicatedEnvPassword,
        passwordHash: persistedHashes[codeKey] ?? hashPasswordScrypt(staffEnvPw),
        tokenVersion: persistedVersions[codeKey] ?? 1,
      });
    }

    // Optional dedicated read-only deploy health-probe account so rotating AD-446-001 password
    // via /auth/change-password never breaks automated Blue-Green smoke probes.
    const deployProbePw = process.env.POS_DEPLOY_PROBE_PASSWORD?.trim();
    if (deployProbePw && deployProbePw.length > 0) {
      if (!isStrongStaffPassword(deployProbePw)) {
        if (!isInsecureDevOrTestAllowed()) {
          throw new Error(
            'CRITICAL SECURITY CONFIG: POS_DEPLOY_PROBE_PASSWORD fails password strength policy.',
          );
        }
      } else {
        const probeCode = 'SYS-446-PROBE';
        this.accountsByCode.set(probeCode, {
          profile: {
            id: 'staff-sys-probe-446',
            staffCode: probeCode,
            fullName: 'Hệ Thống Kiểm Định Tự Động',
            role: StaffRole.REGIONAL_DIRECTOR,
            homeBranchId: 'BR-HCM-Q10',
            accessibleBranchIds: ['BR-HCM-Q10'],
          },
          hasDedicatedEnvPassword: true,
          passwordHash: hashPasswordScrypt(deployProbePw),
          tokenVersion: persistedVersions[probeCode] ?? 1,
        });
      }
    }
  }

  public hasActiveStaffProfile(staffCode: string): boolean {
    return this.accountsByCode.has(staffCode.trim().toUpperCase());
  }

  public mustChangePassword(staffCode: string): boolean {
    const codeKey = staffCode.trim().toUpperCase();
    const record = this.accountsByCode.get(codeKey);
    if (!record) {
      return false;
    }
    const persistedHash = this.store?.read((s) => s.staffPasswordHashes?.[codeKey]);
    if (persistedHash) {
      return false;
    }
    return !record.hasDedicatedEnvPassword;
  }

  public getStaffTokenVersion(staffCode: string): number {
    const codeKey = staffCode.trim().toUpperCase();
    const persistedVersion = this.store?.read((s) => s.staffTokenVersions?.[codeKey]);
    const memVersion = this.accountsByCode.get(codeKey)?.tokenVersion ?? 1;
    return Math.max(persistedVersion ?? 1, memVersion);
  }

  /**
   * Revokes ONLY the single session identified by `jti` (or bumps tokenVersion if legacy token has no `jti`),
   * persisting revocation to durable store so revoked tokens NEVER resurrect after API restart.
   */
  public async revokeSingleSession(
    staffCode: string,
    jti?: string,
    expSec?: number,
  ): Promise<void> {
    if (!jti) {
      await this.revokeStaffSessions(staffCode);
      return;
    }
    const expiry = expSec ?? Math.floor(Date.now() / 1000) + 8 * 3600;
    this.revokedJtisInMemory.set(jti, expiry);

    if (this.store) {
      const nowSec = Math.floor(Date.now() / 1000);
      await this.store.transact((state) => {
        const nextMap: Record<string, number> = {};
        for (const [k, v] of Object.entries(state.revokedJtis ?? {})) {
          if (v > nowSec) {
            nextMap[k] = v;
          }
        }
        nextMap[jti] = expiry;
        state.revokedJtis = nextMap;
      });
    }
  }

  public async revokeStaffSessions(staffCode: string): Promise<number> {
    const codeKey = staffCode.trim().toUpperCase();
    const record = this.accountsByCode.get(codeKey);
    const nextVersion = this.getStaffTokenVersion(codeKey) + 1;
    if (record) {
      record.tokenVersion = nextVersion;
    }
    if (this.store) {
      await this.store.transact((state) => {
        state.staffTokenVersions = {
          ...(state.staffTokenVersions ?? {}),
          [codeKey]: nextVersion,
        };
      });
    }
    return nextVersion;
  }

  public isTokenRevoked(staffCode: string, tokenVersion?: number, jti?: string): boolean {
    const codeKey = staffCode.trim().toUpperCase();
    const record = this.accountsByCode.get(codeKey);
    if (!record) {
      return true;
    }

    const activeVersion = this.getStaffTokenVersion(codeKey);
    if (typeof tokenVersion !== 'number' || tokenVersion !== activeVersion) {
      return true;
    }

    if (jti) {
      const nowSec = Math.floor(Date.now() / 1000);
      const memExp = this.revokedJtisInMemory.get(jti);
      if (memExp !== undefined && memExp > nowSec) {
        return true;
      }
      const diskExp = this.store?.read((s) => s.revokedJtis?.[jti]);
      if (diskExp !== undefined && diskExp > nowSec) {
        this.revokedJtisInMemory.set(jti, diskExp);
        return true;
      }
    }

    return false;
  }

  public async login(
    dto: StaffLoginRequestDto,
    clientIp = 'unknown',
  ): Promise<StaffLoginResponseDto> {
    const codeKey = dto.staffCode.trim().toUpperCase();
    const ipSubnetBucket = resolveLoginIpSubnetBucket(clientIp);
    const lockoutKey = `${codeKey}|${ipSubnetBucket}`;
    const nowMs = Date.now();

    // Per-(account, clientIpSubnet) lockout with 15-min decay window & bounded map
    const lockState = this.failedAttemptsByAccountAndIp.get(lockoutKey);
    if (lockState && lockState.lockedUntilMs > nowMs) {
      const retrySec = Math.max(1, Math.ceil((lockState.lockedUntilMs - nowMs) / 1000));
      throw new HttpException(
        `Tài khoản tạm khóa bảo vệ do nhập sai mật khẩu nhiều lần. Vui lòng thử lại sau ${retrySec} giây.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const record = this.accountsByCode.get(codeKey);
    if (!record) {
      // Async scrypt on libuv threadpool: constant-time guard without blocking event loop
      await verifyPasswordScryptAsync(dto.password, this.dummyPasswordHash);
      this.recordFailedAttempt(this.failedAttemptsByAccountAndIp, lockoutKey, nowMs);
      throw new UnauthorizedException('Mã nhân viên hoặc mật khẩu không chính xác.');
    }

    const persistedHash = this.store?.read((s) => s.staffPasswordHashes?.[codeKey]);
    const activeHash = persistedHash ?? record.passwordHash;
    const ok = await verifyPasswordScryptAsync(dto.password, activeHash);
    if (!ok) {
      this.recordFailedAttempt(this.failedAttemptsByAccountAndIp, lockoutKey, nowMs);
      throw new UnauthorizedException('Mã nhân viên hoặc mật khẩu không chính xác.');
    }

    this.failedAttemptsByAccountAndIp.delete(lockoutKey);

    const activeTokenVersion = this.getStaffTokenVersion(codeKey);
    record.tokenVersion = activeTokenVersion;
    const mustChangePassword = !persistedHash && !record.hasDedicatedEnvPassword;

    const { token, expiresAtIso } = signStaffJwt(
      record.profile,
      8 * 60 * 60,
      activeTokenVersion,
    );
    return {
      accessToken: token,
      expiresAtIso,
      mustChangePassword,
      staff: {
        ...record.profile,
        mustChangePassword,
      },
    };
  }

  public async changePassword(
    staffCode: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    const codeKey = staffCode.trim().toUpperCase();
    const record = this.accountsByCode.get(codeKey);
    if (!record) {
      throw new UnauthorizedException('Tài khoản nhân sự không tồn tại.');
    }

    // Rate-limit failed currentPassword guesses on /auth/change-password (max 5 / 15m -> 429)
    const nowMs = Date.now();
    const changeLock = this.failedPasswordChangeByStaff.get(codeKey);
    if (changeLock && changeLock.lockedUntilMs > nowMs) {
      const retrySec = Math.max(1, Math.ceil((changeLock.lockedUntilMs - nowMs) / 1000));
      throw new HttpException(
        `Quá nhiều lần nhập sai mật khẩu hiện tại. Vui lòng thử lại sau ${retrySec} giây.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    if (!isStrongStaffPassword(newPassword)) {
      throw new HttpException(
        'Mật khẩu mới phải từ 12 ký tự trở lên, đủ độ phức tạp và khác mật khẩu mặc định.',
        HttpStatus.BAD_REQUEST,
      );
    }

    const persistedHash = this.store?.read((s) => s.staffPasswordHashes?.[codeKey]);
    const activeHash = persistedHash ?? record.passwordHash;
    const ok = await verifyPasswordScryptAsync(currentPassword, activeHash);
    if (!ok) {
      this.recordFailedAttempt(this.failedPasswordChangeByStaff, codeKey, nowMs);
      throw new UnauthorizedException('Mật khẩu hiện tại không chính xác.');
    }

    this.failedPasswordChangeByStaff.delete(codeKey);

    const nextHash = await hashPasswordScryptAsync(newPassword);
    const nextVersion = this.getStaffTokenVersion(codeKey) + 1;
    record.passwordHash = nextHash;
    record.tokenVersion = nextVersion;

    if (this.store) {
      await this.store.transact((state) => {
        state.staffPasswordHashes = {
          ...(state.staffPasswordHashes ?? {}),
          [codeKey]: nextHash,
        };
        state.staffTokenVersions = {
          ...(state.staffTokenVersions ?? {}),
          [codeKey]: nextVersion,
        };
      });
    }
  }

  private recordFailedAttempt(
    map: Map<string, FailedAttemptWindowState>,
    key: string,
    nowMs: number,
  ): void {
    const prev = map.get(key);
    if (!prev && map.size >= MAX_TRACKED_AUTH_BUCKETS) {
      this.pruneAttemptMap(map, nowMs);
    }

    const isExpired =
      !prev ||
      (prev.lockedUntilMs > 0 && prev.lockedUntilMs <= nowMs) ||
      nowMs - prev.firstFailedAtMs >= ACCOUNT_LOCKOUT_DURATION_MS;

    const firstFailedAtMs = isExpired ? nowMs : prev.firstFailedAtMs;
    const nextCount = (isExpired ? 0 : prev.count) + 1;

    map.delete(key);
    map.set(key, {
      count: nextCount,
      firstFailedAtMs,
      lastFailedAtMs: nowMs,
      lockedUntilMs:
        nextCount >= ACCOUNT_LOCKOUT_THRESHOLD ? nowMs + ACCOUNT_LOCKOUT_DURATION_MS : 0,
    });
  }

  private pruneAttemptMap(map: Map<string, FailedAttemptWindowState>, nowMs: number): void {
    for (const [k, v] of map) {
      const lockExpired = v.lockedUntilMs > 0 && v.lockedUntilMs <= nowMs;
      const windowExpired =
        v.lockedUntilMs === 0 && nowMs - v.lastFailedAtMs >= ACCOUNT_LOCKOUT_DURATION_MS;
      if (lockExpired || windowExpired) {
        map.delete(k);
      }
    }
    if (map.size >= MAX_TRACKED_AUTH_BUCKETS) {
      const dropTarget = Math.min(256, map.size);
      let dropped = 0;
      for (const k of map.keys()) {
        if (dropped >= dropTarget) break;
        map.delete(k);
        dropped += 1;
      }
    }
  }
}
