import { ExecutionResult, TransactionStatus } from 'genlayer-js/types';
import { readArcDeployment, readGenLayerDeployment } from '../lib/deployments.js';
import { resolveRequiredWorkerEnv, scriptEnv } from '../lib/env.js';
import { readSubmissionResult, waitForGenLayerAccepted } from '../lib/genlayer.js';
import { readJobs, writeJobs, type HybridVerificationJob } from '../lib/job-store.js';

async function processJob(job: HybridVerificationJob): Promise<HybridVerificationJob> {
  const env = resolveRequiredWorkerEnv();
  const receipt = await waitForGenLayerAccepted({
    privateKey: env.genlayerPrivateKey,
    txHash: job.genlayerTxHash,
  }).catch(() => null);

  if (!receipt) {
    return job;
  }

  job.attempts += 1;
  job.updatedAt = new Date().toISOString();

  if (receipt.statusName !== TransactionStatus.ACCEPTED && receipt.statusName !== TransactionStatus.FINALIZED) {
    return job;
  }

  if (receipt.txExecutionResultName !== ExecutionResult.FINISHED_WITH_RETURN) {
    return {
      ...job,
      status: 'failed',
      finalizedAt: new Date().toISOString(),
      notes: `GenLayer execution finished with ${receipt.txExecutionResultName}`,
    } satisfies HybridVerificationJob;
  }

  const result = await readSubmissionResult({
    verifierAddress: job.genlayerVerifierAddress,
    submissionId: job.submissionId,
    privateKey: env.genlayerPrivateKey,
  });

  const decision = result.decision.status;
  if (decision === 'rejected') {
    return {
      ...job,
      status: 'finalized-rejected',
      finalizedAt: new Date().toISOString(),
      decisionStatus: result.decision.status,
      decisionConfidence: result.decision.confidence,
      decisionReason: result.decision.reason,
      decisionSummary: result.decision.summary,
      notes: result.decision.reason,
    } satisfies HybridVerificationJob;
  }

  return {
    ...job,
    status: 'finalized-approved',
    finalizedAt: new Date().toISOString(),
    decisionStatus: result.decision.status,
    decisionConfidence: result.decision.confidence,
    decisionReason: result.decision.reason,
    decisionSummary: result.decision.summary,
    notes: result.decision.reason,
  } satisfies HybridVerificationJob;
}

async function reconcileOnce() {
  const arcDeployment = readArcDeployment();
  const genlayerDeployment = readGenLayerDeployment();
  if (!arcDeployment) {
    throw new Error('Missing Arc deployment record. Run pnpm arc:deploy:escrow first.');
  }
  if (!genlayerDeployment) {
    throw new Error('Missing GenLayer deployment record. Run pnpm genlayer:deploy:verifier first.');
  }

  const jobs = readJobs();
  const updatedJobs: HybridVerificationJob[] = [];

  for (const job of jobs) {
    if (!['submitted'].includes(job.status)) {
      updatedJobs.push(job);
      continue;
    }

    updatedJobs.push(await processJob(job));
  }

  writeJobs(updatedJobs);
  console.log(JSON.stringify({
    processedJobs: updatedJobs.length,
    pendingJobs: updatedJobs.filter((job) => job.status === 'submitted').length,
    paidJobs: updatedJobs.filter((job) => job.status === 'paid').length,
    claimableJobs: updatedJobs.filter((job) => job.status === 'finalized-approved').length,
    manualReviewJobs: updatedJobs.filter((job) => job.status === 'manual-review').length,
  }, null, 2));
}

async function main() {
  const watch = process.argv.includes('--watch');
  do {
    await reconcileOnce();
    if (watch) {
      await new Promise((resolve) => setTimeout(resolve, scriptEnv.worker.pollIntervalMs));
    }
  } while (watch);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
