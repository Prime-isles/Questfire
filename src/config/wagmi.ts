import '@rainbow-me/rainbowkit/styles.css';
import { getDefaultConfig } from '@rainbow-me/rainbowkit';
import { appEnv } from '@/lib/env';
import { arcTestnet } from '@/lib/protocol/arc-network';
import { arbitrumSepolia, baseSepolia, sepolia } from 'viem/chains';

export const config = getDefaultConfig({
  appName: 'Questfire',
  projectId: appEnv.walletConnectProjectId || 'demo_project_id',
  chains: [arcTestnet, baseSepolia, sepolia, arbitrumSepolia],
});
