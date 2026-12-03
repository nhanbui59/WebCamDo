import { randomUUID } from 'node:crypto';
import {
  chmodSync,
  closeSync,
  copyFileSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
  writeSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { LedgerAccountCategory, PaymentChannel } from '@webcamdo/contracts';
import type { ClockProvider } from '@webcamdo/financial-engine';
import { CLOCK_PROVIDER } from '../clock/clock.provider';
import {
  computeBlindIndex,
  decryptPiiFieldWithMeta,
  encryptRawPlaintextForDisk,
  isEncryptedPiiField,
} from '../security/crypto-vault';
import { addCalendarDaysVn, extractPhoneLast4, maskAssetSummary } from '../utils/privacy-mask';
import { buildSeedStoreState, CANONICAL_PRIMARY_BRANCH } from './seed-data';
import type { PersistedStoreState, StoredLedgerEntryRecord } from './store.types';

const STALE_LOCK_MAX_AGE_MS = 30_000;
const LEGACY_OPENING_FLOAT_VND = '500000000';
const REMOVED_BRANCH_IDS = new Set([
  'BR-HCM-GV',
  'BR-HCM-BT',
  'BR-HCM-TD',
  'BR-HN-CG',
  'BR-DN-HC',
]);

/**
 * Synchronizes the primary storefront metadata (Cầm Đồ Thảo Ty — 446 Bà Hạt, Diên Hồng, Hồ Chí Minh)
 * and, in non-test environments, consolidates any legacy multi-branch records onto the single store.
 */
function consolidateSingleStorefrontInState(state: PersistedStoreState): boolean {
  const isTestEnv = process.env.NODE_ENV === 'test';
  let updated = false;

  const primaryIdx = state.branches.findIndex((b) => b.id === CANONICAL_PRIMARY_BRANCH.id);
  if (primaryIdx >= 0) {
    const cur = state.branches[primaryIdx]!;
    if (
      cur.name !== CANONICAL_PRIMARY_BRANCH.name ||
      cur.address !== CANONICAL_PRIMARY_BRANCH.address ||
      cur.districtName !== CANONICAL_PRIMARY_BRANCH.districtName ||
      cur.phone !== CANONICAL_PRIMARY_BRANCH.phone ||
      cur.code !== CANONICAL_PRIMARY_BRANCH.code ||
      cur.capabilities.join('|') !== CANONICAL_PRIMARY_BRANCH.capabilities.join('|')
    ) {
      state.branches[primaryIdx] = { ...CANONICAL_PRIMARY_BRANCH };
      updated = true;
    }
  } else {
    state.branches.unshift({ ...CANONICAL_PRIMARY_BRANCH });
    updated = true;
  }

  for (let i = 0; i < state.valuationModels.length; i += 1) {
    const model = state.valuationModels[i]!;
    if (
      model.id === 'VAL-MOTO-MATGIAYTO' ||
      /mất giấy|thất lạc/i.test(model.name) ||
      /mất giấy|thất lạc/i.test(model.badgeLabel)
    ) {
      state.valuationModels[i] = {
        ...model,
        id: 'VAL-MOTO-TRAGOP',
        name: 'Xe máy đang trả góp ngân hàng / Xe thiếu giấy tờ',
        badgeLabel: 'Nhận xe đang trả góp ngân hàng • Xe thiếu giấy tờ',
      };
      updated = true;
    }
  }

  if (!isTestEnv) {
    if (
      state.branches.length !== 1 ||
      state.branches[0]?.id !== CANONICAL_PRIMARY_BRANCH.id
    ) {
      state.branches = [{ ...CANONICAL_PRIMARY_BRANCH }];
      updated = true;
    }

    const canonicalName = CANONICAL_PRIMARY_BRANCH.name;
    const canonicalId = CANONICAL_PRIMARY_BRANCH.id;

    for (const c of state.contracts) {
      if (REMOVED_BRANCH_IDS.has(c.branchId) || c.branchName !== canonicalName) {
        c.branchId = canonicalId;
        c.branchName = canonicalName;
        updated = true;
      }
    }
    for (let i = 0; i < state.leads.length; i += 1) {
      const l = state.leads[i]!;
      if (REMOVED_BRANCH_IDS.has(l.branchId) || l.branchName !== canonicalName) {
        state.leads[i] = { ...l, branchId: canonicalId, branchName: canonicalName };
        updated = true;
      }
    }
    for (let i = 0; i < state.liquidationItems.length; i += 1) {
      const item = state.liquidationItems[i]!;
      const desiredBranchName = 'Xem trực tiếp tại 446 Bà Hạt, Diên Hồng, TP.HCM';
      if (REMOVED_BRANCH_IDS.has(item.branchId) || item.branchName !== desiredBranchName) {
        state.liquidationItems[i] = {
          ...item,
          branchId: canonicalId,
          branchName: desiredBranchName,
        };
        updated = true;
      }
    }
    for (let i = 0; i < state.anttRows.length; i += 1) {
      const row = state.anttRows[i]!;
      if (REMOVED_BRANCH_IDS.has(row.branchId)) {
        state.anttRows[i] = { ...row, branchId: canonicalId };
        updated = true;
      }
    }
    for (let i = 0; i < state.ledgerEntries.length; i += 1) {
      const entry = state.ledgerEntries[i]!;
      if (REMOVED_BRANCH_IDS.has(entry.branchId)) {
        state.ledgerEntries[i] = { ...entry, branchId: canonicalId };
        updated = true;
      }
    }
  }

  return updated;
}

function resolveDefaultStorePath(): string {
  if (process.env.CAMDO446_STORE_PATH && process.env.CAMDO446_STORE_PATH.trim().length > 0) {
    return resolve(process.env.CAMDO446_STORE_PATH.trim());
  }

  const cwd = process.cwd();
  if (existsSync(join(cwd, 'apps', 'api', 'package.json'))) {
    return resolve(cwd, 'apps', 'api', '.data', 'store.json');
  }
  return resolve(cwd, '.data', 'store.json');
}

function safeJsonStringify(state: PersistedStoreState): string {
  return JSON.stringify(
    state,
    (_key, value: unknown) => (typeof value === 'bigint' ? value.toString() : value),
    2,
  );
}

/**
 * Encrypts sensitive PII fields (phones, addresses, customer names, serials/chassis,
 * collateral descriptions, conditions, buyer PII, notes) at rest.
 * Uses `encryptRawPlaintextForDisk` directly on decrypted in-memory state.
 */
function encryptStatePiiForDisk(snapshot: PersistedStoreState): PersistedStoreState {
  const diskCopy = structuredClone(snapshot);
  for (const contract of diskCopy.contracts) {
    const plainPhone = contract.customerPhone;
    const plainCollateral = contract.collateralDescription;
    contract.maskedAssetSummary = maskAssetSummary(plainCollateral);
    contract.customerPhone = encryptRawPlaintextForDisk(plainPhone);
    (contract as unknown as Record<string, unknown>)['customerPhoneLast4BlindIndex'] =
      computeBlindIndex(extractPhoneLast4(plainPhone));
    if (contract.customerAddress) {
      contract.customerAddress = encryptRawPlaintextForDisk(contract.customerAddress);
    }
    if (contract.customerName) {
      contract.customerName = encryptRawPlaintextForDisk(contract.customerName);
    }
    if (contract.serialOrChassis) {
      contract.serialOrChassis = encryptRawPlaintextForDisk(contract.serialOrChassis);
    }
    if (contract.collateralDescription) {
      contract.collateralDescription = encryptRawPlaintextForDisk(contract.collateralDescription);
    }
    if (contract.maskedAssetSummary) {
      contract.maskedAssetSummary = encryptRawPlaintextForDisk(contract.maskedAssetSummary);
    }
    if (contract.odoOrCondition) {
      contract.odoOrCondition = encryptRawPlaintextForDisk(contract.odoOrCondition);
    }
  }
  for (let i = 0; i < diskCopy.leads.length; i += 1) {
    const lead = diskCopy.leads[i]!;
    diskCopy.leads[i] = {
      ...lead,
      phone: encryptRawPlaintextForDisk(lead.phone),
      customerName: encryptRawPlaintextForDisk(lead.customerName),
      ...(lead.note ? { note: encryptRawPlaintextForDisk(lead.note) } : {}),
    };
  }
  for (let i = 0; i < diskCopy.anttRows.length; i += 1) {
    const row = diskCopy.anttRows[i]!;
    diskCopy.anttRows[i] = {
      ...row,
      address: encryptRawPlaintextForDisk(row.address),
      customerFullName: encryptRawPlaintextForDisk(row.customerFullName),
      collateralSummary: encryptRawPlaintextForDisk(row.collateralSummary),
    };
  }
  for (let i = 0; i < diskCopy.liquidationItems.length; i += 1) {
    const item = diskCopy.liquidationItems[i]!;
    if (item.buyerPhone || item.buyerName) {
      diskCopy.liquidationItems[i] = {
        ...item,
        ...(item.buyerPhone ? { buyerPhone: encryptRawPlaintextForDisk(item.buyerPhone) } : {}),
        ...(item.buyerName ? { buyerName: encryptRawPlaintextForDisk(item.buyerName) } : {}),
      };
    }
  }
  return diskCopy;
}

function decryptStatePiiFromDisk(parsed: PersistedStoreState): {
  state: PersistedStoreState;
  needsReencryptFlush: boolean;
} {
  let needsReencryptFlush = false;

  const unwrapField = (val: string | undefined): string => {
    if (!val) return '';
    if (!isEncryptedPiiField(val)) {
      needsReencryptFlush = true;
      return val;
    }
    const { value, usedPreviousKey } = decryptPiiFieldWithMeta(val);
    if (usedPreviousKey) {
      needsReencryptFlush = true;
    }
    return value;
  };

  for (const contract of parsed.contracts) {
    contract.customerPhone = unwrapField(contract.customerPhone);
    if (contract.customerAddress) {
      contract.customerAddress = unwrapField(contract.customerAddress);
    }
    contract.customerName = unwrapField(contract.customerName);
    contract.serialOrChassis = unwrapField(contract.serialOrChassis);
    contract.collateralDescription = unwrapField(contract.collateralDescription);
    contract.odoOrCondition = unwrapField(contract.odoOrCondition);
    const unwrappedMasked = contract.maskedAssetSummary
      ? unwrapField(contract.maskedAssetSummary)
      : '';
    const refreshedMask = maskAssetSummary(contract.collateralDescription);
    contract.maskedAssetSummary = refreshedMask;
    if (unwrappedMasked !== refreshedMask) {
      needsReencryptFlush = true;
    }
  }
  for (let i = 0; i < parsed.leads.length; i += 1) {
    const lead = parsed.leads[i]!;
    parsed.leads[i] = {
      ...lead,
      phone: unwrapField(lead.phone),
      customerName: unwrapField(lead.customerName),
      ...(lead.note ? { note: unwrapField(lead.note) } : {}),
    };
  }
  for (let i = 0; i < parsed.anttRows.length; i += 1) {
    const row = parsed.anttRows[i]!;
    parsed.anttRows[i] = {
      ...row,
      address: unwrapField(row.address),
      customerFullName: unwrapField(row.customerFullName),
      collateralSummary: unwrapField(row.collateralSummary),
    };
  }
  for (let i = 0; i < parsed.liquidationItems.length; i += 1) {
    const item = parsed.liquidationItems[i]!;
    if (item.buyerPhone || item.buyerName) {
      parsed.liquidationItems[i] = {
        ...item,
        ...(item.buyerPhone ? { buyerPhone: unwrapField(item.buyerPhone) } : {}),
        ...(item.buyerName ? { buyerName: unwrapField(item.buyerName) } : {}),
      };
    }
  }
  return { state: parsed, needsReencryptFlush };
}

/**
 * Checks OS process liveness safely:
 * - `EPERM` means the process EXISTS under a different UID -> treat as `'ALIVE'`.
 * - ONLY `ESRCH` confirms the holder PID is dead (`'DEAD'`).
 */
export function checkLockHolderPidState(pid: number): 'ALIVE' | 'DEAD' | 'INVALID' {
  if (!Number.isInteger(pid) || pid <= 0) {
    return 'INVALID';
  }
  try {
    process.kill(pid, 0);
    return 'ALIVE';
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'EPERM') {
      return 'ALIVE';
    }
    if (code === 'ESRCH') {
      return 'DEAD';
    }
    return 'ALIVE';
  }
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((res) => setTimeout(res, ms));
}

function migrateLegacyOpeningFloatsInState(
  state: PersistedStoreState,
  clock: ClockProvider,
): boolean {
  if (state.openingFloatMigrated === true) {
    return false;
  }

  // Only backfill opening floats on legacy non-empty demo stores that already had ledger/contract rows
  // prior to OPENING_FLOAT entries; an empty production store (`contracts: [], ledgerEntries: []`) keeps 0 float.
  if (state.contracts.length > 0 && state.ledgerEntries.length > 0) {
    const branchesWithFloat = new Set(
      state.ledgerEntries
        .filter(
          (e) =>
            e.debitAccount === LedgerAccountCategory.ASSET_BRANCH_CASH &&
            e.creditAccount === LedgerAccountCategory.EQUITY_INTERBRANCH_CLEARING,
        )
        .map((e) => e.branchId),
    );

    const nowIso = clock.now().toISOString();
    const floatDateVn = addCalendarDaysVn(clock.todayVn(), -60);
    const missingEntries: StoredLedgerEntryRecord[] = [];
    for (let i = 0; i < state.branches.length; i += 1) {
      const branch = state.branches[i]!;
      if (!branchesWithFloat.has(branch.id)) {
        missingEntries.push({
          id: `LED-446-OPEN-MIG-${branch.id}`,
          txCode: `GL-446-OPEN-MIG-${i + 1}`,
          contractCode: 'OPENING-FLOAT',
          branchId: branch.id,
          accountingDateVn: floatDateVn,
          createdAtIso: nowIso,
          description: `Nạp quỹ tiền mặt đầu kỳ kết chuyển tự động tại két ${branch.name}`,
          debitAccount: LedgerAccountCategory.ASSET_BRANCH_CASH,
          creditAccount: LedgerAccountCategory.EQUITY_INTERBRANCH_CLEARING,
          amountVnd: LEGACY_OPENING_FLOAT_VND,
          channel: PaymentChannel.BRANCH_CASH,
          actorStaffCode: 'SYSTEM_MIGRATION',
          source: 'OPENING_FLOAT',
        });
      }
    }
    if (missingEntries.length > 0) {
      state.ledgerEntries = [...missingEntries, ...state.ledgerEntries];
    }
  }

  state.openingFloatMigrated = true;
  return true;
}

@Injectable()
export class JsonFileStoreService {
  private readonly logger = new Logger(JsonFileStoreService.name);
  private readonly storePath: string;
  private readonly lockPath: string;
  private state: PersistedStoreState;
  private writeQueue: Promise<void> = Promise.resolve();
  private tmpSeq = 0;
  private lastDiskIno = 0;
  private lastDiskMtimeMs = 0;
  private lastDiskSize = 0;

  public constructor(@Inject(CLOCK_PROVIDER) private readonly clock: ClockProvider) {
    this.storePath = resolveDefaultStorePath();
    this.lockPath = `${this.storePath}.lock`;
    this.state = this.loadOrSeed();
  }

  public getStoreFilePath(): string {
    return this.storePath;
  }

  public read<T>(reader: (state: Readonly<PersistedStoreState>) => T): T {
    this.reloadFromDiskIfChanged(false);
    return reader(this.state);
  }

  /**
   * Executes a state mutation serialized through BOTH an in-process FIFO queue AND an
   * inter-process atomic lockfile (`<store>.lock`) with owner token verification,
   * inode-aware disk freshness sync that rethrows on parse/decrypt failure, & `fsync`.
   */
  public async transact<T>(
    mutator: (state: PersistedStoreState) => T | Promise<T>,
  ): Promise<T> {
    const prev = this.writeQueue;
    let releaseQueue!: () => void;
    const current = new Promise<void>((res) => {
      releaseQueue = res;
    });
    this.writeQueue = prev.then(() => current);

    await prev;
    const unlockFile = await this.acquireCrossProcessLock();
    try {
      // Inside transact NEVER swallow reload or AES decryption errors!
      this.reloadFromDiskIfChanged(true);
      const workingState = structuredClone(this.state);
      const result = await mutator(workingState);
      workingState.updatedAtIso = this.clock.now().toISOString();
      this.flushAtomically(workingState);
      this.state = workingState;
      return result;
    } finally {
      unlockFile();
      releaseQueue();
    }
  }

  private async acquireCrossProcessLock(): Promise<() => void> {
    const dir = dirname(this.storePath);
    this.ensureSecureDirPermissions(dir);

    const ownerToken = randomUUID();
    const deadline = Date.now() + 15_000;
    while (true) {
      try {
        const fd = openSync(this.lockPath, 'wx', 0o600);
        try {
          const payload = JSON.stringify({
            pid: process.pid,
            token: ownerToken,
            ts: Date.now(),
          });
          writeSync(fd, payload, undefined, 'utf-8');
        } finally {
          closeSync(fd);
        }

        return () => {
          try {
            if (!existsSync(this.lockPath)) {
              return;
            }
            const currentRaw = readFileSync(this.lockPath, 'utf-8');
            const currentMeta = JSON.parse(currentRaw) as { token?: string };
            if (currentMeta.token === ownerToken) {
              unlinkSync(this.lockPath);
            }
          } catch {
            // Already cleaned up or owned by a newer holder
          }
        };
      } catch (err) {
        const code = (err as NodeJS.ErrnoException)?.code;
        if (code !== 'EEXIST') {
          throw err;
        }

        // Check for stale lock left behind by a crashed process
        try {
          const lockStat = statSync(this.lockPath);
          const raw = readFileSync(this.lockPath, 'utf-8').trim();
          if (raw.length > 0) {
            const meta = JSON.parse(raw) as { pid?: number; token?: string; ts?: number };
            const pidState =
              typeof meta.pid === 'number' ? checkLockHolderPidState(meta.pid) : 'INVALID';
            const lockTs =
              typeof meta.ts === 'number' && Number.isFinite(meta.ts)
                ? meta.ts
                : lockStat.mtimeMs;
            const ageMs = Date.now() - lockTs;

            if (pidState === 'DEAD' || ageMs > STALE_LOCK_MAX_AGE_MS) {
              const staleTmp = `${this.lockPath}.stale.${process.pid}.${randomUUID()}`;
              try {
                renameSync(this.lockPath, staleTmp);
                unlinkSync(staleTmp);
                continue;
              } catch {
                // Another contender already broke or released the stale lock
              }
            }
          } else if (Date.now() - lockStat.mtimeMs > STALE_LOCK_MAX_AGE_MS) {
            const staleTmp = `${this.lockPath}.stale.${process.pid}.${randomUUID()}`;
            try {
              renameSync(this.lockPath, staleTmp);
              unlinkSync(staleTmp);
              continue;
            } catch {
              // Contended stale cleanup
            }
          }
        } catch {
          // Contended read or already unlinked; retry
        }

        if (Date.now() >= deadline) {
          throw new Error(`Timeout waiting for cross-process store lock at ${this.lockPath}`);
        }
        await sleepMs(5);
      }
    }
  }

  private updateDiskStatMarkers(): void {
    try {
      if (existsSync(this.storePath)) {
        const st = statSync(this.storePath);
        this.lastDiskIno = st.ino;
        this.lastDiskMtimeMs = st.mtimeMs;
        this.lastDiskSize = st.size;
      }
    } catch {
      // Ignore transient stat failure
    }
  }

  private reloadFromDiskIfChanged(strict: boolean): void {
    try {
      if (!existsSync(this.storePath)) {
        return;
      }
      const st = statSync(this.storePath);
      if (
        st.ino === this.lastDiskIno &&
        st.mtimeMs === this.lastDiskMtimeMs &&
        st.size === this.lastDiskSize
      ) {
        return;
      }
      const raw = readFileSync(this.storePath, 'utf-8');
      const parsed = JSON.parse(raw) as PersistedStoreState;
      if (!parsed || parsed.schemaVersion !== 1 || !Array.isArray(parsed.branches)) {
        throw new Error(`Invalid store schema encountered during disk reload at ${this.storePath}`);
      }
      const { state } = decryptStatePiiFromDisk(parsed);
      migrateLegacyOpeningFloatsInState(state, this.clock);
      consolidateSingleStorefrontInState(state);
      this.state = state;
      this.lastDiskIno = st.ino;
      this.lastDiskMtimeMs = st.mtimeMs;
      this.lastDiskSize = st.size;
    } catch (err) {
      if (strict) {
        throw err;
      }
      // Non-strict read: retain current valid in-memory snapshot on transient read contention
    }
  }

  private ensureSecureDirPermissions(dir: string): void {
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true, mode: 0o700 });
    }
    try {
      chmodSync(dir, 0o700);
    } catch {
      // Ignore on filesystems that do not support POSIX chmod
    }
  }

  private loadOrSeed(): PersistedStoreState {
    const dir = dirname(this.storePath);
    this.ensureSecureDirPermissions(dir);

    if (existsSync(this.storePath)) {
      let parsed: PersistedStoreState;
      try {
        const raw = readFileSync(this.storePath, 'utf-8');
        parsed = JSON.parse(raw) as PersistedStoreState;
      } catch (err) {
        const backupPath = `${this.storePath}.corrupt.${Date.now()}.bak`;
        try {
          copyFileSync(this.storePath, backupPath);
          chmodSync(backupPath, 0o600);
        } catch {
          // Best-effort backup
        }
        throw new Error(
          `CRITICAL STORE CORRUPTION: Existing ledger store at ${this.storePath} could not be parsed. Backed up to ${backupPath}; refusing to overwrite financial records (${String(err)}).`,
        );
      }

      if (!parsed || parsed.schemaVersion !== 1 || !Array.isArray(parsed.branches)) {
        const backupPath = `${this.storePath}.invalid.${Date.now()}.bak`;
        copyFileSync(this.storePath, backupPath);
        throw new Error(
          `CRITICAL STORE SCHEMA MISMATCH at ${this.storePath} (backed up to ${backupPath}). Refusing destructive re-seed.`,
        );
      }

      const { state, needsReencryptFlush } = decryptStatePiiFromDisk(parsed);
      const migratedFloats = migrateLegacyOpeningFloatsInState(state, this.clock);
      const consolidatedStorefront = consolidateSingleStorefrontInState(state);
      if (typeof state.revision !== 'number' || !Number.isFinite(state.revision)) {
        state.revision = 1;
      }

      if (needsReencryptFlush || migratedFloats || consolidatedStorefront) {
        this.flushAtomically(state);
        this.logger.log(
          `Upgraded/re-encrypted PII fields & schema markers in ${this.storePath} under active AES-256-GCM key.`,
        );
      } else {
        try {
          chmodSync(this.storePath, 0o600);
        } catch {
          // Ignore on non-POSIX filesystems
        }
        this.updateDiskStatMarkers();
      }
      return state;
    }

    const seeded = buildSeedStoreState(this.clock);
    this.flushAtomically(seeded);
    this.logger.log(`Seeded initial Cầm Đồ Thảo Ty ledger & store at ${this.storePath}`);
    return seeded;
  }

  private flushAtomically(snapshot: PersistedStoreState): void {
    const dir = dirname(this.storePath);
    this.ensureSecureDirPermissions(dir);
    snapshot.revision = (snapshot.revision ?? 0) + 1;
    const encryptedForDisk = encryptStatePiiForDisk(snapshot);
    const serialized = safeJsonStringify(encryptedForDisk);

    this.tmpSeq += 1;
    const tmpPath = `${this.storePath}.tmp.${process.pid}.${this.tmpSeq}`;
    const shouldFsync = process.env.NODE_ENV !== 'test';

    if (shouldFsync) {
      const fd = openSync(tmpPath, 'w', 0o600);
      try {
        writeSync(fd, serialized, undefined, 'utf-8');
        fsyncSync(fd);
      } finally {
        closeSync(fd);
      }
    } else {
      writeFileSync(tmpPath, serialized, {
        encoding: 'utf-8',
        mode: 0o600,
      });
    }

    renameSync(tmpPath, this.storePath);

    if (shouldFsync) {
      try {
        const dirFd = openSync(dir, 'r');
        try {
          fsyncSync(dirFd);
        } finally {
          closeSync(dirFd);
        }
      } catch {
        // Ignore on filesystems that disallow directory fsync
      }
    }

    try {
      chmodSync(this.storePath, 0o600);
    } catch {
      // Ignore on non-POSIX filesystems
    }
    this.updateDiskStatMarkers();
  }
}
