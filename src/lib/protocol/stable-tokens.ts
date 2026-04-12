import { appEnv } from '../env.js';
import type { StableTokenSymbol } from '../quest-arena.js';

export interface StableTokenOption {
  symbol: StableTokenSymbol;
  address: `0x${string}`;
  decimals: number;
}

const configuredStableTokens: StableTokenOption[] = [
  {
    symbol: 'USDC',
    address: appEnv.arc.usdcAddress,
    decimals: appEnv.arc.usdcDecimals,
  },
  ...(appEnv.arc.eurcAddress
    ? [{
        symbol: 'EURC' as const,
        address: appEnv.arc.eurcAddress,
        decimals: appEnv.arc.eurcDecimals,
      }]
    : []),
];

export function getSupportedStableTokens() {
  return configuredStableTokens;
}

export function getStableToken(symbol: StableTokenSymbol) {
  const token = configuredStableTokens.find((item) => item.symbol === symbol);
  if (!token) {
    throw new Error(`Stable token ${symbol} is not configured for this Arc environment.`);
  }

  return token;
}
