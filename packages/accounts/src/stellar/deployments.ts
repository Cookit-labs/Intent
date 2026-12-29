export interface StellarDeployment {
  /** Every address is derived from it, so the entry for a network with real accounts never changes. */
  factory: string
  passkeyVerifier: string
}

/** From `deployments/testnet-account.json` in Cookit-labs/intent-stellar-contracts, commit 556125d. */
export const STELLAR_TESTNET_ACCOUNTS: StellarDeployment = {
  factory: 'CBNZCBXVYRS5OGFSKYS4625ZQ77BIVO2AM6Q2SD5WJ26ZTPG3PN2J5KB',
  passkeyVerifier: 'CDHQ3QCOREMQPMEA6ILB2OHORDTJDATB2VCBND4BRY3DXJVTCX6KQ2T5',
}
