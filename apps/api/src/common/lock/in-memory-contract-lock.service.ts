import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import type { ContractMutationLockPort } from './contract-lock.port';

interface LockWaiter {
  grant: () => void;
  cancelled: boolean;
}

interface LockQueueState {
  locked: boolean;
  waiters: LockWaiter[];
}

/**
 * Deterministic in-process FIFO mutex per resource key (contract ID, liquidation ID, lead ID).
 *
 * `ttlMs` bounds ONLY the queue wait time BEFORE `work` begins executing!
 * Once `work` starts, it NEVER rejects mid-flight with 503 while mutating state in the background,
 * and a timed-out waiter NEVER evicts an active holder's lock entry.
 */
@Injectable()
export class InMemoryContractLockService implements ContractMutationLockPort {
  private readonly locks = new Map<string, LockQueueState>();

  public async withContractLock<T>(
    resourceKey: string,
    ttlMs: number,
    work: () => Promise<T>,
  ): Promise<T> {
    const effectiveTtlMs = ttlMs > 0 ? ttlMs : 10_000;
    await this.acquire(resourceKey, effectiveTtlMs);
    try {
      return await work();
    } finally {
      this.release(resourceKey);
    }
  }

  private acquire(resourceKey: string, waitTtlMs: number): Promise<void> {
    const existing = this.locks.get(resourceKey);
    if (!existing || !existing.locked) {
      this.locks.set(resourceKey, { locked: true, waiters: [] });
      return Promise.resolve();
    }

    return new Promise<void>((resolve, reject) => {
      const waiter: LockWaiter = {
        cancelled: false,
        grant: () => {
          clearTimeout(waitTimer);
          resolve();
        },
      };

      const waitTimer = setTimeout(() => {
        if (waiter.cancelled) {
          return;
        }
        waiter.cancelled = true;
        const idx = existing.waiters.indexOf(waiter);
        if (idx !== -1) {
          existing.waiters.splice(idx, 1);
        }
        reject(
          new ServiceUnavailableException(
            `Hợp đồng / tài nguyên "${resourceKey}" đang bận xử lý giao dịch khác. Vui lòng thử lại sau giây lát.`,
          ),
        );
      }, waitTtlMs);

      existing.waiters.push(waiter);
    });
  }

  private release(resourceKey: string): void {
    const state = this.locks.get(resourceKey);
    if (!state) {
      return;
    }

    while (state.waiters.length > 0) {
      const next = state.waiters.shift()!;
      if (!next.cancelled) {
        next.grant();
        return;
      }
    }

    state.locked = false;
    this.locks.delete(resourceKey);
  }
}
