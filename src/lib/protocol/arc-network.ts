import type { Chain } from 'viem';
import { appEnv } from '../env.js';

export const ARC_TESTNET_MIN_MAX_FEE_PER_GAS = 160_000_000_000n;
export const ARC_TESTNET_PRIORITY_FEE_PER_GAS = 1_000_000_000n;

export const arcTestnet: Chain = {
  id: appEnv.arc.chainId,
  name: 'Arc Testnet',
  nativeCurrency: {
    name: 'USDC',
    symbol: 'USDC',
    decimals: 18,
  },
  rpcUrls: {
    default: {
      http: [appEnv.arc.rpcUrl],
      webSocket: [appEnv.arc.rpcUrl.replace(/^http/, 'ws')],
    },
    public: {
      http: [appEnv.arc.rpcUrl],
      webSocket: [appEnv.arc.rpcUrl.replace(/^http/, 'ws')],
    },
  },
  blockExplorers: {
    default: {
      name: 'Arcscan',
      url: 'https://testnet.arcscan.app',
    },
  },
  testnet: true,
};

export function resolveArcFeeParams(baseFeePerGas?: bigint) {
  const floor = ARC_TESTNET_MIN_MAX_FEE_PER_GAS;
  const resolvedBaseFee = baseFeePerGas && baseFeePerGas > floor ? baseFeePerGas : floor;

  return {
    maxFeePerGas: resolvedBaseFee * 2n,
    maxPriorityFeePerGas: ARC_TESTNET_PRIORITY_FEE_PER_GAS,
  };
}
