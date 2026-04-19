import 'dotenv/config';
import path from 'node:path';

function getRequiredEnv(name: string) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function getOptionalEnv(name: string, fallback = '') {
  return process.env[name] ?? fallback;
}

function getNumberEnv(name: string, fallback: number) {
  const value = Number(process.env[name] ?? fallback);
  return Number.isFinite(value) ? value : fallback;
}

export const scriptEnv = {
  cwd: process.cwd(),
  orchestrator: {
    port: getNumberEnv('PORT', getNumberEnv('QUESTFIRE_ORCHESTRATOR_PORT', 8_787)),
  },
  databaseUrl: getOptionalEnv('DATABASE_URL', getOptionalEnv('QUESTFIRE_DATABASE_URL', '')),
  arc: {
    rpcUrl: getOptionalEnv('VITE_ARC_RPC_URL', 'https://rpc.testnet.arc.network'),
    chainId: getNumberEnv('VITE_ARC_CHAIN_ID', 5_042_002),
    usdcAddress: getOptionalEnv('VITE_ARC_USDC_ADDRESS', '0x3600000000000000000000000000000000000000') as `0x${string}`,
    usdcDecimals: getNumberEnv('VITE_ARC_USDC_DECIMALS', 6),
    eurcAddress: getOptionalEnv('VITE_ARC_EURC_ADDRESS', '') as `0x${string}` | '',
    eurcDecimals: getNumberEnv('VITE_ARC_EURC_DECIMALS', 6),
    kitKey: getOptionalEnv('VITE_ARC_KIT_KEY', ''),
    registryAddress: getOptionalEnv('VITE_ARC_REGISTRY_ADDRESS', '') as `0x${string}` | '',
    escrowAddress: getOptionalEnv('VITE_ARC_ESCROW_ADDRESS', '') as `0x${string}` | '',
    claimRouterAddress: getOptionalEnv('VITE_ARC_CLAIM_ROUTER_ADDRESS', '') as `0x${string}` | '',
    fundingRouterAddress: getOptionalEnv('VITE_ARC_FUNDING_ROUTER_ADDRESS', '') as `0x${string}` | '',
    deployerPrivateKey: getOptionalEnv('ARC_DEPLOYER_PRIVATE_KEY', '') as `0x${string}` | '',
    operatorPrivateKey: getOptionalEnv('ARC_OPERATOR_PRIVATE_KEY', '') as `0x${string}` | '',
    payoutSignerPrivateKey: getOptionalEnv('ARC_PAYOUT_SIGNER_PRIVATE_KEY', '') as `0x${string}` | '',
    payoutSignerAddress: getOptionalEnv('ARC_PAYOUT_SIGNER_ADDRESS', '') as `0x${string}` | '',
    treasuryAddress: getOptionalEnv('ARC_TREASURY_ADDRESS', '') as `0x${string}` | '',
  },
  genlayer: {
    rpcUrl: getOptionalEnv('VITE_GENLAYER_RPC_URL', ''),
    chain: getOptionalEnv('VITE_GENLAYER_CHAIN', 'testnetBradbury'),
    verifierAddress: getOptionalEnv('VITE_GENLAYER_VERIFIER_ADDRESS', '') as `0x${string}` | '',
    privateKey: getOptionalEnv('GENLAYER_PRIVATE_KEY', '') as `0x${string}` | '',
  },
  worker: {
    pollIntervalMs: getNumberEnv('QUESTFIRE_WORKER_POLL_INTERVAL_MS', 15_000),
  },
} as const;

export function resolveRequiredArcDeploymentEnv() {
  return {
    rpcUrl: scriptEnv.arc.rpcUrl,
    chainId: scriptEnv.arc.chainId,
    usdcDecimals: scriptEnv.arc.usdcDecimals,
    usdcAddress: scriptEnv.arc.usdcAddress || getRequiredEnv('VITE_ARC_USDC_ADDRESS'),
    eurcAddress: scriptEnv.arc.eurcAddress,
    eurcDecimals: scriptEnv.arc.eurcDecimals,
    registryAddress: scriptEnv.arc.registryAddress as `0x${string}` | '',
    escrowAddress: scriptEnv.arc.escrowAddress as `0x${string}` | '',
    claimRouterAddress: scriptEnv.arc.claimRouterAddress as `0x${string}` | '',
    fundingRouterAddress: scriptEnv.arc.fundingRouterAddress as `0x${string}` | '',
    deployerPrivateKey: scriptEnv.arc.deployerPrivateKey || (getRequiredEnv('ARC_DEPLOYER_PRIVATE_KEY') as `0x${string}`),
    operatorPrivateKey: scriptEnv.arc.operatorPrivateKey as `0x${string}` | '',
    payoutSignerPrivateKey: scriptEnv.arc.payoutSignerPrivateKey as `0x${string}` | '',
    payoutSignerAddress: scriptEnv.arc.payoutSignerAddress as `0x${string}` | '',
    treasuryAddress: scriptEnv.arc.treasuryAddress || (getRequiredEnv('ARC_TREASURY_ADDRESS') as `0x${string}`),
  };
}

export function resolveRequiredWorkerEnv() {
  return {
    genlayerPrivateKey: scriptEnv.genlayer.privateKey || (getRequiredEnv('GENLAYER_PRIVATE_KEY') as `0x${string}`),
    genlayerRpcUrl: scriptEnv.genlayer.rpcUrl || getRequiredEnv('VITE_GENLAYER_RPC_URL'),
  };
}

export function resolveRequiredPayoutSignerEnv() {
  const privateKey =
    scriptEnv.arc.payoutSignerPrivateKey ||
    scriptEnv.arc.operatorPrivateKey ||
    (getRequiredEnv('ARC_OPERATOR_PRIVATE_KEY') as `0x${string}`);

  return {
    privateKey,
    escrowAddress: scriptEnv.arc.escrowAddress || (getRequiredEnv('VITE_ARC_ESCROW_ADDRESS') as `0x${string}`),
    chainId: scriptEnv.arc.chainId,
  };
}

export const deploymentPaths = {
  arc: path.join(scriptEnv.cwd, 'deployments', `arc.${scriptEnv.arc.chainId}.json`),
  genlayer: path.join(scriptEnv.cwd, 'deployments', `genlayer.${scriptEnv.genlayer.chain}.json`),
  jobs: path.join(scriptEnv.cwd, 'runtime-data', 'hybrid-jobs.json'),
  quests: path.join(scriptEnv.cwd, 'runtime-data', 'published-quests.json'),
  intents: path.join(scriptEnv.cwd, 'runtime-data', 'payment-intents.json'),
};
