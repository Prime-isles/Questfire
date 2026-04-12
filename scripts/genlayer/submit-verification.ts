import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { Address } from 'viem';
import { readArcDeployment, readGenLayerDeployment } from '../lib/deployments.js';
import { scriptEnv } from '../lib/env.js';
import { submitVerificationRequest } from '../lib/genlayer.js';
import { upsertJob, type HybridVerificationJob } from '../lib/job-store.js';
import { enrichSubmissionPayloadForVerification } from '../server/evidence-enrichment.js';

interface VerificationManifest {
  campaignId: string;
  questId: string;
  submissionId: string;
  participantAddress: Address;
  recipientAddress: Address;
  rewardAmountUnits: string;
  rewardTokenAddress: Address;
  rewardTokenSymbol: 'USDC' | 'EURC';
  submissionPayloadJson: string;
}

function readManifest(fileArg: string) {
  const filePath = path.resolve(process.cwd(), fileArg);
  if (!fs.existsSync(filePath)) {
    throw new Error(`Manifest file not found: ${filePath}`);
  }
  return JSON.parse(fs.readFileSync(filePath, 'utf8')) as VerificationManifest;
}

async function main() {
  const manifestPath = process.argv[2];
  if (!manifestPath) {
    throw new Error('Usage: pnpm genlayer:submit:verification <manifest.json>');
  }
  if (!scriptEnv.genlayer.privateKey) {
    throw new Error('GENLAYER_PRIVATE_KEY is required');
  }

  const manifest = readManifest(manifestPath);
  const verificationPayloadJson = await enrichSubmissionPayloadForVerification(manifest.submissionPayloadJson);
  const arcDeployment = readArcDeployment();
  const genlayerDeployment = readGenLayerDeployment();

  if (!arcDeployment) {
    throw new Error('Arc escrow deployment not found. Run pnpm arc:deploy:escrow first.');
  }
  if (!genlayerDeployment) {
    throw new Error('GenLayer verifier deployment not found. Run pnpm genlayer:deploy:verifier first.');
  }

  const { txHash } = await submitVerificationRequest({
    privateKey: scriptEnv.genlayer.privateKey,
    verifierAddress: genlayerDeployment.verifierAddress,
    submissionId: manifest.submissionId,
    questId: manifest.questId,
    participantAddress: manifest.participantAddress,
    submissionPayloadJson: verificationPayloadJson,
  });

  const now = new Date().toISOString();
  const job: HybridVerificationJob = {
    id: randomUUID(),
    campaignId: manifest.campaignId,
    questId: manifest.questId,
    submissionId: manifest.submissionId,
    participantAddress: manifest.participantAddress,
    recipientAddress: manifest.recipientAddress,
    rewardAmountUnits: manifest.rewardAmountUnits,
    rewardTokenAddress: manifest.rewardTokenAddress,
    rewardTokenSymbol: manifest.rewardTokenSymbol,
    submissionPayloadJson: verificationPayloadJson,
    genlayerTxHash: txHash,
    genlayerVerifierAddress: genlayerDeployment.verifierAddress,
    arcEscrowAddress: arcDeployment.escrowAddress,
    status: 'submitted',
    attempts: 0,
    createdAt: now,
    updatedAt: now,
  };
  upsertJob(job);

  console.log(JSON.stringify({
    jobId: job.id,
    genlayerTxHash: txHash,
    verifierAddress: genlayerDeployment.verifierAddress,
  }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
