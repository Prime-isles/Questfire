import '@rainbow-me/rainbowkit/styles.css';
import { getDefaultConfig } from '@rainbow-me/rainbowkit';
import { mainnet, polygon, optimism, arbitrum } from 'wagmi/chains';

export const config = getDefaultConfig({
  appName: 'Camp Haven',
  projectId: 'demo_project_id',
  chains: [mainnet, polygon, optimism, arbitrum],
});
