import fs from 'node:fs';
import path from 'node:path';
import { deploymentPaths } from './env.js';
import type { Quest } from '../../src/lib/quest-arena.js';
import type { Campaign } from '../../src/lib/types/platform.js';

export type PaymentIntentStatus =
  | 'requested'
  | 'quoted'
  | 'executing'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface FundingIntentRecord {
  id: string;
  intentType: 'funding';
  targetId: string;
  targetType: 'quest' | 'campaign' | 'subscription';
  requesterIdentityId: number;
  requesterWallet: `0x${string}`;
  beneficiary: `0x${string}`;
  sourceChainId: number;
  destinationChainId: number;
  tokenIn: `0x${string}`;
  tokenOut: `0x${string}`;
  amountIn: string;
  minAmountOut: string;
  amountOut?: string;
  routeKind: 'direct' | 'swap' | 'bridge' | 'swap-bridge';
  routeSummary: string;
  status: PaymentIntentStatus;
  orchestratorTxHash?: `0x${string}`;
  questSnapshot?: Quest;
  campaignSnapshot?: Campaign;
  bridgeTxHashes?: `0x${string}`[];
  createdAt: string;
  updatedAt: string;
  failureReason?: string;
}

export interface PayoutIntentRecord {
  id: string;
  intentType: 'payout';
  questId: string;
  submissionId: string;
  recipient: `0x${string}`;
  sourceChainId: number;
  destinationChainId: number;
  tokenIn: `0x${string}`;
  tokenOut: `0x${string}`;
  amountIn: string;
  minAmountOut: string;
  amountOut?: string;
  routeKind: 'direct' | 'swap' | 'bridge' | 'swap-bridge';
  routeSummary: string;
  status: PaymentIntentStatus;
  orchestratorTxHash?: `0x${string}`;
  createdAt: string;
  updatedAt: string;
  failureReason?: string;
}

export type PaymentIntentRecord = FundingIntentRecord | PayoutIntentRecord;

function ensureStore() {
  fs.mkdirSync(path.dirname(deploymentPaths.intents), { recursive: true });
  if (!fs.existsSync(deploymentPaths.intents)) {
    fs.writeFileSync(deploymentPaths.intents, '[]');
  }
}

export function readPaymentIntents() {
  ensureStore();
  return JSON.parse(fs.readFileSync(deploymentPaths.intents, 'utf8')) as PaymentIntentRecord[];
}

export function writePaymentIntents(intents: PaymentIntentRecord[]) {
  ensureStore();
  fs.writeFileSync(deploymentPaths.intents, JSON.stringify(intents, null, 2));
}

export function upsertPaymentIntent(intent: PaymentIntentRecord) {
  const intents = readPaymentIntents();
  const next = intents.some((existing) => existing.id === intent.id)
    ? intents.map((existing) => (existing.id === intent.id ? intent : existing))
    : [...intents, intent];
  writePaymentIntents(next);
}

export function findPaymentIntentById(intentId: string) {
  return readPaymentIntents().find((intent) => intent.id === intentId) ?? null;
}
