import { ExecutionResult, TransactionStatus } from 'genlayer-js/types';
import { buildQuestVerificationSpec } from '../../src/lib/protocol/orchestrator.js';
import { readArcDeployment, readGenLayerDeployment } from '../lib/deployments.js';
import { resolveRequiredWorkerEnv, scriptEnv } from '../lib/env.js';
import {
  readRegisteredQuest,
  readSubmissionResult,
  registerQuestSpec,
  submitVerificationRequest,
  waitForGenLayerAccepted,
} from '../lib/genlayer.js';
import { enrichSubmissionPayloadForVerification } from '../server/evidence-enrichment.js';
import { readPublishedQuests } from '../server/state.js';
import { readJobs, writeJobs, type HybridVerificationJob } from '../lib/job-store.js';

const ZERO_HASH = '0x0000000000000000000000000000000000000000000000000000000000000000';

async function queueGenLayerDispatch(job: HybridVerificationJob): Promise<HybridVerificationJob> {
  const env = resolveRequiredWorkerEnv();
  const quest = (await readPublishedQuests()).find((entry) => entry.id === job.questId);
  if (!quest) {
    return {
      ...job,
      status: 'failed',
      finalizedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      notes: `Published quest not found for ${job.questId}.`,
    } satisfies HybridVerificationJob;
  }

  const spec = buildQuestVerificationSpec(quest);
  const expected = JSON.stringify({
    title: spec.title,
    objective: spec.objective,
    acceptance_criteria: spec.acceptanceCriteria,
    verification_guidance: spec.verificationGuidance,
    evidence_type: spec.evidenceType,
    brand_context: spec.brandContext,
    reward_token_symbol: spec.rewardTokenSymbol,
    start_at: spec.startAt,
    end_at: spec.endAt,
    max_attempts_per_participant: spec.maxAttemptsPerParticipant,
    text_minimum_words: spec.textMinimumWords,
    text_maximum_words: spec.textMaximumWords,
  });

  const existing = await readRegisteredQuest({
    verifierAddress: job.genlayerVerifierAddress,
    questId: job.questId,
    privateKey: env.genlayerPrivateKey,
  }).catch(() => '');

  if (existing !== expected) {
    await registerQuestSpec({
      privateKey: env.genlayerPrivateKey,
      verifierAddress: job.genlayerVerifierAddress,
      quest: spec,
    });
  }

  const enrichedPayload = await enrichSubmissionPayloadForVerification(job.submissionPayloadJson);
  const { txHash } = await submitVerificationRequest({
    privateKey: env.genlayerPrivateKey,
    verifierAddress: job.genlayerVerifierAddress,
    submissionId: job.submissionId,
    questId: job.questId,
    participantAddress: job.participantAddress,
    submissionPayloadJson: enrichedPayload,
  });

  return {
    ...job,
    submissionPayloadJson: enrichedPayload,
    genlayerTxHash: txHash,
    updatedAt: new Date().toISOString(),
    notes: 'Submission dispatched from QuestFire queue to GenLayer.',
  } satisfies HybridVerificationJob;
}

async function processJob(job: HybridVerificationJob): Promise<HybridVerificationJob> {
  if (job.status === 'submitted' && job.genlayerTxHash === ZERO_HASH) {
    return queueGenLayerDispatch(job).catch((error) => ({
      ...job,
      status: 'failed',
      updatedAt: new Date().toISOString(),
      finalizedAt: new Date().toISOString(),
      notes: error instanceof Error ? error.message : 'Queued GenLayer dispatch failed.',
    } satisfies HybridVerificationJob));
  }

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
    queuedJobs: updatedJobs.filter((job) => job.status === 'submitted' && job.genlayerTxHash === ZERO_HASH).length,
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
