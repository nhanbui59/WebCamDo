export const CONTRACT_MUTATION_LOCK = Symbol.for('CONTRACT_MUTATION_LOCK');

/**
 * Coordinates mutual exclusion between Branch Counter (POS) mutations
 * and asynchronous Bank VietQR Webhooks targeting the same PawnContract.
 */
export interface ContractMutationLockPort {
  withContractLock<T>(
    contractId: string,
    ttlMs: number,
    work: () => Promise<T>,
  ): Promise<T>;
}
