import fs from 'node:fs';
import path from 'node:path';
import { deploymentPaths } from './env.js';
import { scriptEnv } from './env.js';

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000' as `0x${string}`;
const ZERO_HASH = '0x0000000000000000000000000000000000000000000000000000000000000000' as `0x${string}`;

export interface ArcDeploymentRecord {
  chainId: number;
  registryAddress: `0x${string}`;
  escrowAddress: `0x${string}`;
  claimRouterAddress: `0x${string}`;
  fundingRouterAddress?: `0x${string}` | '';
  usdcAddress: `0x${string}`;
  eurcAddress?: `0x${string}` | '';
  supportedTokens?: Array<{
    symbol: 'USDC' | 'EURC';
    address: `0x${string}`;
    decimals: number;
  }>;
  operatorAddress: `0x${string}`;
  payoutSignerAddress: `0x${string}`;
  treasuryAddress: `0x${string}`;
  txHash: `0x${string}`;
  deployedAt: string;
}

export interface GenLayerDeploymentRecord {
  chain: string;
  verifierAddress: `0x${string}`;
  txHash: `0x${string}`;
  deployedAt: string;
}

function ensureDir(filePath: string) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
}

export function writeArcDeployment(record: ArcDeploymentRecord) {
  ensureDir(deploymentPaths.arc);
  fs.writeFileSync(deploymentPaths.arc, JSON.stringify(record, null, 2));
}

export function writeGenLayerDeployment(record: GenLayerDeploymentRecord) {
  ensureDir(deploymentPaths.genlayer);
  fs.writeFileSync(deploymentPaths.genlayer, JSON.stringify(record, null, 2));
}

export function readArcDeployment(): ArcDeploymentRecord | null {
  if (fs.existsSync(deploymentPaths.arc)) {
    const record = JSON.parse(fs.readFileSync(deploymentPaths.arc, 'utf8')) as Partial<ArcDeploymentRecord>;
    return {
      ...record,
      claimRouterAddress: (record.claimRouterAddress || scriptEnv.arc.claimRouterAddress || ZERO_ADDRESS) as `0x${string}`,
      fundingRouterAddress: (record.fundingRouterAddress || scriptEnv.arc.fundingRouterAddress || ZERO_ADDRESS) as `0x${string}`,
    } as ArcDeploymentRecord;
  }

  if (!scriptEnv.arc.escrowAddress) {
    return null;
  }

  const supportedTokens: ArcDeploymentRecord['supportedTokens'] = [
    {
      symbol: 'USDC',
      address: scriptEnv.arc.usdcAddress,
      decimals: scriptEnv.arc.usdcDecimals,
    },
    ...(scriptEnv.arc.eurcAddress
      ? [{
          symbol: 'EURC' as const,
          address: scriptEnv.arc.eurcAddress,
          decimals: scriptEnv.arc.eurcDecimals,
        }]
      : []),
  ];

  return {
    chainId: scriptEnv.arc.chainId,
    registryAddress: scriptEnv.arc.registryAddress || ZERO_ADDRESS,
    escrowAddress: scriptEnv.arc.escrowAddress,
    claimRouterAddress: scriptEnv.arc.claimRouterAddress || ZERO_ADDRESS,
    fundingRouterAddress: scriptEnv.arc.fundingRouterAddress || ZERO_ADDRESS,
    usdcAddress: scriptEnv.arc.usdcAddress,
    eurcAddress: scriptEnv.arc.eurcAddress,
    supportedTokens,
    operatorAddress: ZERO_ADDRESS,
    payoutSignerAddress: (scriptEnv.arc.payoutSignerAddress || scriptEnv.arc.escrowAddress) as `0x${string}`,
    treasuryAddress: (scriptEnv.arc.treasuryAddress || scriptEnv.arc.escrowAddress) as `0x${string}`,
    txHash: ZERO_HASH,
    deployedAt: new Date(0).toISOString(),
  };
}

export function readGenLayerDeployment(): GenLayerDeploymentRecord | null {
  if (fs.existsSync(deploymentPaths.genlayer)) {
    return JSON.parse(fs.readFileSync(deploymentPaths.genlayer, 'utf8')) as GenLayerDeploymentRecord;
  }

  if (!scriptEnv.genlayer.verifierAddress) {
    return null;
  }

  return {
    chain: scriptEnv.genlayer.chain,
    verifierAddress: scriptEnv.genlayer.verifierAddress,
    txHash: ZERO_HASH,
    deployedAt: new Date(0).toISOString(),
  };
}
