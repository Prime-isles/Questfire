export type QuestArenaRuntimeMode = 'local' | 'hybrid';
export type GenLayerChainName = 'localnet' | 'studionet' | 'testnetAsimov' | 'testnetBradbury';

const metaEnv: Record<string, string | undefined> =
  typeof import.meta !== 'undefined' && import.meta.env
    ? import.meta.env as Record<string, string | undefined>
    : {};

function getEnv(name: string, fallback = '') {
  return metaEnv[name] ?? fallback;
}

function parseNumber(name: string, fallback: number) {
  const value = Number(getEnv(name, String(fallback)));
  return Number.isFinite(value) ? value : fallback;
}

export const appEnv = {
  appEnv: getEnv('VITE_APP_ENV', 'development'),
  runtimeMode: getEnv('VITE_QUEST_ARENA_RUNTIME', 'local') as QuestArenaRuntimeMode,
  walletConnectProjectId: getEnv('VITE_WALLETCONNECT_PROJECT_ID', ''),
  orchestratorUrl: getEnv('VITE_QUESTFIRE_ORCHESTRATOR_URL', ''),
  media: {
    cloudinaryCloudName: getEnv('VITE_CLOUDINARY_CLOUD_NAME', ''),
    cloudinaryUploadPreset: getEnv('VITE_CLOUDINARY_UPLOAD_PRESET', ''),
  },
  arc: {
    rpcUrl: getEnv('VITE_ARC_RPC_URL', 'https://rpc.testnet.arc.network'),
    chainId: parseNumber('VITE_ARC_CHAIN_ID', 5_042_002),
    usdcAddress: getEnv('VITE_ARC_USDC_ADDRESS', '0x3600000000000000000000000000000000000000') as `0x${string}`,
    usdcDecimals: parseNumber('VITE_ARC_USDC_DECIMALS', 6),
    eurcAddress: getEnv('VITE_ARC_EURC_ADDRESS', '') as `0x${string}` | '',
    eurcDecimals: parseNumber('VITE_ARC_EURC_DECIMALS', 6),
    kitKey: getEnv('VITE_ARC_KIT_KEY', ''),
    registryAddress: getEnv('VITE_ARC_REGISTRY_ADDRESS', '') as `0x${string}` | '',
    escrowAddress: getEnv('VITE_ARC_ESCROW_ADDRESS', '') as `0x${string}` | '',
    claimRouterAddress: getEnv('VITE_ARC_CLAIM_ROUTER_ADDRESS', '') as `0x${string}` | '',
    fundingRouterAddress: getEnv('VITE_ARC_FUNDING_ROUTER_ADDRESS', '') as `0x${string}` | '',
  },
  genlayer: {
    rpcUrl: getEnv('VITE_GENLAYER_RPC_URL', ''),
    chain: getEnv('VITE_GENLAYER_CHAIN', 'testnetBradbury') as GenLayerChainName,
    verifierAddress: getEnv('VITE_GENLAYER_VERIFIER_ADDRESS', '') as `0x${string}` | '',
  },
} as const;

export function isHybridRuntimeConfigured() {
  return Boolean(
    appEnv.orchestratorUrl &&
    appEnv.genlayer.rpcUrl &&
    appEnv.genlayer.verifierAddress &&
    appEnv.arc.escrowAddress &&
    appEnv.arc.claimRouterAddress,
  );
}
