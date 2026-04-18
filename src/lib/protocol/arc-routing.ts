import { formatUnits, type Address } from 'viem';
import { appEnv } from '../env.js';
import type { Quest, StableTokenSymbol, Submission } from '../quest-arena.js';
import type { ClaimRouteKind, ClaimSubmissionOptions } from './types.js';

export const ARC_TESTNET_CHAIN_ID = 5_042_002;
export const BASE_SEPOLIA_CHAIN_ID = 84_532;
export const ETHEREUM_SEPOLIA_CHAIN_ID = 11_155_111;

export function getArcTokenAddress(symbol: StableTokenSymbol): Address {
  if (symbol === 'USDC') {
    return appEnv.arc.usdcAddress;
  }

  if (!appEnv.arc.eurcAddress) {
    throw new Error('VITE_ARC_EURC_ADDRESS is required for EURC payout routes.');
  }

  return appEnv.arc.eurcAddress;
}

export function getArcTokenDecimals(symbol: StableTokenSymbol) {
  return symbol === 'USDC' ? appEnv.arc.usdcDecimals : appEnv.arc.eurcDecimals;
}

export function resolveClaimOptions(
  quest: Quest,
  options?: Partial<ClaimSubmissionOptions>,
): ClaimSubmissionOptions {
  return {
    destinationChainId: options?.destinationChainId ?? appEnv.arc.chainId,
    preferredPayoutTokenSymbol: options?.preferredPayoutTokenSymbol ?? quest.rewardTokenSymbol,
  };
}

export function classifyClaimRoute(
  quest: Quest,
  options?: Partial<ClaimSubmissionOptions>,
): ClaimRouteKind {
  const resolved = resolveClaimOptions(quest, options);
  const sameChain = resolved.destinationChainId === appEnv.arc.chainId;
  const sameToken = resolved.preferredPayoutTokenSymbol === quest.rewardTokenSymbol;

  if (sameChain && sameToken) {
    return 'direct';
  }

  if (sameChain && !sameToken) {
    return 'swap';
  }

  if (!sameChain && sameToken) {
    return 'bridge';
  }

  return 'swap-bridge';
}

export function assertSupportedClaimRoute(quest: Quest, options?: Partial<ClaimSubmissionOptions>) {
  const resolved = resolveClaimOptions(quest, options);
  const routeKind = classifyClaimRoute(quest, resolved);

  if (resolved.destinationChainId !== appEnv.arc.chainId && resolved.preferredPayoutTokenSymbol !== 'USDC') {
    throw new Error('Cross-chain claims currently bridge USDC only. Choose USDC for Base or Ethereum Sepolia payouts.');
  }

  if (routeKind === 'swap' && resolved.destinationChainId !== appEnv.arc.chainId) {
    throw new Error('Same-chain swap routes must stay on Arc.');
  }

  if (quest.rewardTokenSymbol === 'USDC' && routeKind === 'swap-bridge') {
    throw new Error('USDC rewards do not need swap-plus-bridge. Choose a direct bridge route instead.');
  }

  return {
    routeKind,
    options: resolved,
  };
}

export function formatSubmissionAmountForRoute(quest: Quest, submission: Submission) {
  return formatUnits(BigInt(submission.rewardUnits), getArcTokenDecimals(quest.rewardTokenSymbol));
}

export function getSupportedDestinationChains() {
  return [
    { chainId: ARC_TESTNET_CHAIN_ID, label: 'Arc' },
    { chainId: BASE_SEPOLIA_CHAIN_ID, label: 'Base Sepolia' },
    { chainId: ETHEREUM_SEPOLIA_CHAIN_ID, label: 'Ethereum Sepolia' },
  ] as const;
}
