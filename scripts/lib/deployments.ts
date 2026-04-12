import fs from 'node:fs';
import path from 'node:path';
import { deploymentPaths } from './env.js';

export interface ArcDeploymentRecord {
  chainId: number;
  escrowAddress: `0x${string}`;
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
  if (!fs.existsSync(deploymentPaths.arc)) {
    return null;
  }
  return JSON.parse(fs.readFileSync(deploymentPaths.arc, 'utf8')) as ArcDeploymentRecord;
}

export function readGenLayerDeployment(): GenLayerDeploymentRecord | null {
  if (!fs.existsSync(deploymentPaths.genlayer)) {
    return null;
  }
  return JSON.parse(fs.readFileSync(deploymentPaths.genlayer, 'utf8')) as GenLayerDeploymentRecord;
}
