/** What a new user can tap first on each chain. Small amounts, and only what the chain can run. */
const STARTERS: Record<string, readonly string[]> = {
  stellar: ['Swap 10 XLM to USDC', 'Swap 5 USDC to XLM', 'Supply 5 USDC to Blend'],
  solana: ['Swap 0.05 SOL to USDC', 'Supply 5 USDC on Jupiter Lend', 'Stake 0.05 SOL with Jito'],
  sui: ['Swap 2 SUI to USDC', 'Supply 5 USDC on NAVI', 'Stake 2 SUI with SpringSui'],
  near: ['Swap 1 NEAR to USDC', 'Supply 5 USDC on Rhea Lend', 'Stake 1 NEAR with LiNEAR'],
  avalanche: ['Swap 0.2 AVAX to USDC', 'Swap 5 USDC to AVAX', 'Supply 5 USDC on Aave'],
  monad: ['Swap 50 MON to USDC', 'Supply 5 USDC on Aave', 'Stake 50 MON with FastLane'],
}

export function starterPrompts(chain: string): readonly string[] {
  return STARTERS[chain] ?? []
}
