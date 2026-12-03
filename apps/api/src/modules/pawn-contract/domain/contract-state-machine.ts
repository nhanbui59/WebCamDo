import { ContractStatus, CollateralCustodyState } from '@webcamdo/contracts';

const ALLOWED_CONTRACT_TRANSITIONS: Record<ContractStatus, readonly ContractStatus[]> = {
  [ContractStatus.DRAFT]: [ContractStatus.PENDING_APPROVAL, ContractStatus.APPROVED_AWAITING_DISBURSEMENT, ContractStatus.CANCELLED],
  [ContractStatus.PENDING_APPROVAL]: [ContractStatus.APPROVED_AWAITING_DISBURSEMENT, ContractStatus.CANCELLED],
  [ContractStatus.APPROVED_AWAITING_DISBURSEMENT]: [ContractStatus.ACTIVE, ContractStatus.CANCELLED],
  [ContractStatus.ACTIVE]: [ContractStatus.ACTIVE, ContractStatus.IN_GRACE_PERIOD, ContractStatus.REDEEMED],
  [ContractStatus.IN_GRACE_PERIOD]: [ContractStatus.ACTIVE, ContractStatus.OVERDUE, ContractStatus.REDEEMED],
  [ContractStatus.OVERDUE]: [ContractStatus.ACTIVE, ContractStatus.PENDING_LIQUIDATION, ContractStatus.REDEEMED],
  [ContractStatus.PENDING_LIQUIDATION]: [ContractStatus.ACTIVE, ContractStatus.LIQUIDATING, ContractStatus.REDEEMED],
  [ContractStatus.LIQUIDATING]: [ContractStatus.LIQUIDATED],
  [ContractStatus.LIQUIDATED]: [],
  [ContractStatus.REDEEMED]: [],
  [ContractStatus.CANCELLED]: [],
};

/**
 * Enforces legal & operational state transitions for a PawnContract,
 * including physical vault custody preconditions before redemption.
 */
export function assertValidContractTransition(
  from: ContractStatus,
  to: ContractStatus,
  currentCustodyState: CollateralCustodyState,
): void {
  const allowed = ALLOWED_CONTRACT_TRANSITIONS[from];
  if (!allowed.includes(to)) {
    throw new Error(`Illegal contract transition: ${from} -> ${to}`);
  }

  if (to === ContractStatus.REDEEMED) {
    const redeemableCustodyStates: readonly CollateralCustodyState[] = [
      CollateralCustodyState.SEALED_AT_BRANCH_VAULT,
      CollateralCustodyState.BORROWED_BY_CUSTOMER_CAVET,
    ];
    if (!redeemableCustodyStates.includes(currentCustodyState)) {
      throw new Error(
        `Cannot redeem contract while collateral custody is ${currentCustodyState}. Recall item from Central Vault to Branch first.`,
      );
    }
  }
}
