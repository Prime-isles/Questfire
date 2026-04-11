import fs from 'node:fs';
import path from 'node:path';
import { deploymentPaths } from './env';
import { readArcDeployment, readGenLayerDeployment } from './deployments';

export type HybridVerificationJobStatus =
  | 'submitted'
  | 'finalized-approved'
  | 'finalized-rejected'
  | 'manual-review'
  | 'paid'
  | 'failed';

export interface HybridVerificationJob {
  id: string;
  campaignId: string;
  questId: string;
  submissionId: string;
  participantAddress: `0x${string}`;
  recipientAddress: `0x${string}`;
  rewardAmountUnits: string;
  rewardTokenAddress: `0x${string}`;
  rewardTokenSymbol: 'USDC' | 'EURC';
  proofUri: string;
  proofText: string;
  genlayerTxHash: `0x${string}`;
  genlayerVerifierAddress: `0x${string}`;
  arcEscrowAddress: `0x${string}`;
  status: HybridVerificationJobStatus;
  attempts: number;
  createdAt: string;
  updatedAt: string;
  finalizedAt?: string;
  arcPayoutTxHash?: `0x${string}`;
  decisionStatus?: 'approved' | 'rejected';
  decisionConfidence?: number;
  decisionReason?: string;
  decisionSummary?: string;
  decisionSource?: 'genlayer' | 'client-fallback' | 'operator-fallback';
  reviewedByType?: 'client' | 'operator';
  reviewedByAddress?: string;
  notes?: string;
}

function ensureStore() {
  fs.mkdirSync(path.dirname(deploymentPaths.jobs), { recursive: true });
  if (!fs.existsSync(deploymentPaths.jobs)) {
    fs.writeFileSync(deploymentPaths.jobs, '[]');
  }
}

export function readJobs() {
  ensureStore();
  const arcDeployment = readArcDeployment();
  const genlayerDeployment = readGenLayerDeployment();
  const jobs = JSON.parse(fs.readFileSync(deploymentPaths.jobs, 'utf8')) as Array<HybridVerificationJob & {
    rewardAmount?: string;
  }>;

  const normalized = jobs.map((job) => ({
    ...job,
    rewardAmountUnits: job.rewardAmountUnits ?? job.rewardAmount ?? '0',
    rewardTokenAddress: job.rewardTokenAddress ?? arcDeployment?.usdcAddress ?? '0x3600000000000000000000000000000000000000',
    rewardTokenSymbol: job.rewardTokenSymbol ?? 'USDC',
  }));

  const filtered = normalized.filter((job) => {
    if (arcDeployment && job.arcEscrowAddress !== arcDeployment.escrowAddress) {
      return false;
    }
    if (genlayerDeployment && job.genlayerVerifierAddress !== genlayerDeployment.verifierAddress) {
      return false;
    }
    return true;
  });

  if (filtered.length !== normalized.length) {
    writeJobs(filtered);
  }

  return filtered;
}

export function writeJobs(jobs: HybridVerificationJob[]) {
  ensureStore();
  fs.writeFileSync(deploymentPaths.jobs, JSON.stringify(jobs, null, 2));
}

export function upsertJob(job: HybridVerificationJob) {
  const jobs = readJobs();
  const nextJobs = jobs.some((existing) => existing.id === job.id || existing.submissionId === job.submissionId)
    ? jobs.map((existing) => (
        existing.id === job.id || existing.submissionId === job.submissionId ? job : existing
      ))
    : [...jobs, job];
  writeJobs(nextJobs);
}

export function findJobBySubmissionId(submissionId: string) {
  return readJobs().find((job) => job.submissionId === submissionId) ?? null;
}

export function listJobsBySubmissionIds(submissionIds: string[]) {
  const requested = new Set(submissionIds);
  return readJobs().filter((job) => requested.has(job.submissionId));
}
