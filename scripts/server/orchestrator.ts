import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { randomUUID } from 'node:crypto';
import { recoverTypedDataAddress, type Address } from 'viem';
import { ExecutionResult, TransactionStatus } from 'genlayer-js/types';
import { readArcDeployment, readGenLayerDeployment } from '../lib/deployments';
import { resolveRequiredPayoutSignerEnv, scriptEnv } from '../lib/env';
import {
  getGenLayerTransaction,
  readRegisteredQuest,
  readSubmissionResult,
  registerQuestSpec,
  submitVerificationRequest,
} from '../lib/genlayer';
import {
  findJobBySubmissionId,
  readJobs,
  upsertJob,
  writeJobs,
  type HybridVerificationJob,
} from '../lib/job-store';
import { readPublishedQuests, updatePublishedQuest, upsertPublishedQuest } from '../lib/quest-store';
import { signRewardClaimApproval } from '../lib/arc';
import {
  buildQuestVerificationSpec,
  type CancelQuestPayload,
  type ClaimAuthorizationPayload,
  type ManualDecisionPayload,
  type PublishQuestPayload,
  type RegisterQuestPayload,
  type SubmitVerificationPayload,
} from '../../src/lib/protocol/orchestrator';
import { buildSubmissionIntentTypedData } from '../../src/lib/protocol/submission-intent';
import type { Quest } from '../../src/lib/quest-arena';

const questActivationInFlight = new Set<string>();
const QUEST_APPROVAL_GRACE_PERIOD_MS = 15_000;

function respondJson(response: ServerResponse, statusCode: number, payload: unknown) {
  response.writeHead(statusCode, {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET,POST,OPTIONS',
    'access-control-allow-headers': 'content-type',
    'content-type': 'application/json',
  });
  response.end(JSON.stringify(payload, null, 2));
}

function respondError(response: ServerResponse, statusCode: number, message: string) {
  respondJson(response, statusCode, { error: message });
}

async function readBody<T>(request: IncomingMessage) {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }

  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as T;
}

function getSubmissionWordCount(text: string) {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function findPublishedQuest(questId: string) {
  return readPublishedQuests().find((quest) => quest.id === questId) ?? null;
}

function isQuestReadyForActivation(quest: Quest) {
  if (quest.status !== 'pending_approval') {
    return false;
  }

  if (!quest.fundedAt) {
    return true;
  }

  return Date.now() - new Date(quest.fundedAt).getTime() >= QUEST_APPROVAL_GRACE_PERIOD_MS;
}

function resolveQuestLiveStatus(quest: Quest): Quest['status'] {
  if (quest.status === 'terminated' || quest.status === 'draft' || quest.status === 'pending_approval') {
    return quest.status;
  }

  const now = Date.now();
  const startAt = new Date(quest.startDate).getTime();
  const endAt = new Date(quest.endDate).getTime();

  if (endAt <= now) {
    return 'completed';
  }

  if (startAt > now) {
    return 'scheduled';
  }

  return 'active';
}

async function activatePublishedQuest(questId: string) {
  if (questActivationInFlight.has(questId)) {
    return;
  }

  questActivationInFlight.add(questId);

  try {
    const quest = findPublishedQuest(questId);
    if (!quest || quest.status !== 'pending_approval') {
      return;
    }

    await ensureQuestRegistered({ quest: buildQuestVerificationSpec(quest) });
    updatePublishedQuest(questId, (existing) => {
      if (existing.status !== 'pending_approval') {
        return existing;
      }

      return {
        ...existing,
        status: resolveQuestLiveStatus({
          ...existing,
          status: 'scheduled',
        }),
      };
    });
  } catch {
    // Keep the quest pending until a later retry succeeds.
  } finally {
    questActivationInFlight.delete(questId);
  }
}

function queuePendingQuestActivation(questId: string) {
  void activatePublishedQuest(questId);
}

function getQuestJobs(questId: string) {
  return readJobs().filter((job) => job.questId === questId);
}

function getParticipantQuestJobs(questId: string, participantAddress: string) {
  const normalizedAddress = participantAddress.toLowerCase();
  return getQuestJobs(questId).filter((job) => job.participantAddress.toLowerCase() === normalizedAddress);
}

function countRejectedAttempts(questId: string, participantAddress: string) {
  return getParticipantQuestJobs(questId, participantAddress).filter((job) => (
    job.status === 'finalized-rejected' || job.status === 'failed'
  )).length;
}

function hasBlockingAttempt(questId: string, participantAddress: string) {
  return getParticipantQuestJobs(questId, participantAddress).some((job) => (
    job.status === 'submitted'
      || job.status === 'manual-review'
      || job.status === 'finalized-approved'
      || job.status === 'paid'
  ));
}

function getQuestApprovedRewardUnits(questId: string) {
  return getQuestJobs(questId)
    .filter((job) => job.status === 'finalized-approved' || job.status === 'paid')
    .reduce((sum, job) => sum + BigInt(job.rewardAmountUnits), 0n);
}

function getQuestActiveParticipantCount(questId: string) {
  const activeStatuses = new Set<HybridVerificationJob['status']>([
    'submitted',
    'manual-review',
    'finalized-approved',
    'paid',
  ]);

  return new Set(
    getQuestJobs(questId)
      .filter((job) => activeStatuses.has(job.status))
      .map((job) => job.participantAddress.toLowerCase()),
  ).size;
}

function validateSubmissionForSponsoredGenLayer(quest: Quest, payload: SubmitVerificationPayload) {
  const { submission } = payload.submission;
  const now = new Date();
  const startAt = new Date(quest.startDate);
  const endAt = new Date(quest.endDate);

  if (!quest.fundedAt) {
    throw new Error('Quest has not been funded on Arc yet.');
  }
  if (quest.status === 'terminated') {
    throw new Error('Quest has been terminated.');
  }
  if (now < startAt) {
    throw new Error(`Quest has not started yet. It opens at ${startAt.toISOString()}.`);
  }
  if (now >= endAt) {
    throw new Error(`Quest deadline passed at ${endAt.toISOString()}.`);
  }
  if (submission.recipientAddress.toLowerCase() !== submission.participantAddress.toLowerCase()) {
    throw new Error('Recipient address must match the participant address.');
  }
  if (hasBlockingAttempt(quest.id, submission.participantAddress)) {
    throw new Error('Participant already has an active or approved submission for this quest.');
  }

  const rejectedAttempts = countRejectedAttempts(quest.id, submission.participantAddress);
  if (rejectedAttempts >= quest.maxAttemptsPerParticipant) {
    throw new Error(`Maximum retry count reached for this quest. Allowed attempts: ${quest.maxAttemptsPerParticipant}.`);
  }

  if (getQuestActiveParticipantCount(quest.id) >= quest.maxParticipants) {
    throw new Error('Quest capacity has been reached.');
  }

  if (getQuestApprovedRewardUnits(quest.id) + BigInt(quest.rewardPerSubmissionUnits) > BigInt(quest.totalBudgetUnits)) {
    throw new Error('Quest budget is exhausted.');
  }

  if (quest.taskType === 'text') {
    const wordCount = getSubmissionWordCount(submission.proofText);
    if (wordCount < (quest.textMinimumWords ?? 0)) {
      throw new Error(`Submission is too short. Minimum word count is ${quest.textMinimumWords ?? 0}.`);
    }
    if (quest.textMaximumWords && wordCount > quest.textMaximumWords) {
      throw new Error(`Submission is too long. Maximum word count is ${quest.textMaximumWords}.`);
    }
  }

  if (quest.taskType !== 'text' && !submission.proofUri.trim()) {
    throw new Error('Proof upload is required.');
  }
}

async function verifyParticipantSubmissionSignature(payload: SubmitVerificationPayload) {
  const recoveredAddress = await recoverTypedDataAddress({
    ...buildSubmissionIntentTypedData(scriptEnv.arc.chainId, payload.submission.submission),
    signature: payload.submission.signature,
  });

  if (recoveredAddress.toLowerCase() !== payload.submission.submission.participantAddress.toLowerCase()) {
    throw new Error('Submission signature does not match the participant address.');
  }
}

async function ensureQuestRegistered(payload: RegisterQuestPayload) {
  const deployment = readGenLayerDeployment();
  if (!deployment) {
    throw new Error('GenLayer verifier deployment not found. Run pnpm genlayer:deploy:verifier first.');
  }
  if (!scriptEnv.genlayer.privateKey) {
    throw new Error('GENLAYER_PRIVATE_KEY is required to register quests.');
  }

  const existing = await readRegisteredQuest({
    verifierAddress: deployment.verifierAddress,
    questId: payload.quest.questId,
    privateKey: scriptEnv.genlayer.privateKey,
  });

  const expected = JSON.stringify({
    title: payload.quest.title,
    objective: payload.quest.objective,
    acceptance_criteria: payload.quest.acceptanceCriteria,
    proof_type: payload.quest.proofType,
    brand_context: payload.quest.brandContext,
    reward_token_symbol: payload.quest.rewardTokenSymbol,
    start_at: payload.quest.startAt,
    end_at: payload.quest.endAt,
    max_attempts_per_participant: payload.quest.maxAttemptsPerParticipant,
    text_minimum_words: payload.quest.textMinimumWords,
    text_maximum_words: payload.quest.textMaximumWords,
  });

  if (existing === expected) {
    return {
      verifierAddress: deployment.verifierAddress,
      txHash: null,
    };
  }

  const txHash = await registerQuestSpec({
    privateKey: scriptEnv.genlayer.privateKey,
    verifierAddress: deployment.verifierAddress,
    quest: payload.quest,
  });

  return {
    verifierAddress: deployment.verifierAddress,
    txHash,
  };
}

async function refreshJob(job: HybridVerificationJob): Promise<HybridVerificationJob> {
  if (!scriptEnv.genlayer.privateKey) {
    return job;
  }
  if (job.status !== 'submitted') {
    return job;
  }

  const tx = await getGenLayerTransaction({
    privateKey: scriptEnv.genlayer.privateKey,
    txHash: job.genlayerTxHash,
  }).catch(() => null);

  if (!tx) {
    return {
      ...job,
      attempts: job.attempts + 1,
      updatedAt: new Date().toISOString(),
    };
  }

  const statusName = tx.statusName ?? tx.status;
  const now = new Date().toISOString();

  if (
    statusName === TransactionStatus.VALIDATORS_TIMEOUT
    || statusName === TransactionStatus.LEADER_TIMEOUT
    || statusName === TransactionStatus.UNDETERMINED
    || statusName === TransactionStatus.CANCELED
  ) {
    return {
      ...job,
      status: 'manual-review' as const,
      attempts: job.attempts + 1,
      updatedAt: now,
      notes: `GenLayer transaction entered degraded status ${statusName}.`,
    } satisfies HybridVerificationJob;
  }

  if (statusName !== TransactionStatus.ACCEPTED && statusName !== TransactionStatus.FINALIZED) {
    return {
      ...job,
      attempts: job.attempts + 1,
      updatedAt: now,
    };
  }

  if (tx.txExecutionResultName !== ExecutionResult.FINISHED_WITH_RETURN) {
    return {
      ...job,
      status: 'failed' as const,
      attempts: job.attempts + 1,
      updatedAt: now,
      finalizedAt: now,
      notes: `GenLayer execution finished with ${tx.txExecutionResultName}.`,
    } satisfies HybridVerificationJob;
  }

  const result = await readSubmissionResult({
    verifierAddress: job.genlayerVerifierAddress,
    submissionId: job.submissionId,
    privateKey: scriptEnv.genlayer.privateKey,
  });
  const finalizedStatus: HybridVerificationJob['status'] =
    result.decision.status === 'approved' ? 'finalized-approved' : 'finalized-rejected';

  return {
    ...job,
    status: finalizedStatus,
    attempts: job.attempts + 1,
    updatedAt: now,
    finalizedAt: now,
    decisionStatus: result.decision.status,
    decisionConfidence: result.decision.confidence,
    decisionReason: result.decision.reason,
    decisionSummary: result.decision.summary,
    decisionSource: 'genlayer',
    notes: result.decision.reason,
  } satisfies HybridVerificationJob;
}

async function refreshJobsForSubmissionIds(submissionIds: string[]) {
  const requested = new Set(submissionIds);
  const jobs = readJobs();
  let changed = false;
  const nextJobs: HybridVerificationJob[] = [];

  for (const job of jobs) {
    if (!requested.has(job.submissionId)) {
      nextJobs.push(job);
      continue;
    }

    const refreshed = await refreshJob(job);
    if (JSON.stringify(refreshed) !== JSON.stringify(job)) {
      changed = true;
    }
    nextJobs.push(refreshed);
  }

  if (changed) {
    writeJobs(nextJobs);
  }

  return nextJobs.filter((job) => requested.has(job.submissionId));
}

async function refreshJobBySubmissionId(submissionId: string) {
  const [job] = await refreshJobsForSubmissionIds([submissionId]);
  return job ?? null;
}

async function handleRegisterQuest(request: IncomingMessage, response: ServerResponse) {
  const payload = await readBody<RegisterQuestPayload>(request);
  const result = await ensureQuestRegistered(payload);

  respondJson(response, 200, {
    questId: payload.quest.questId,
    verifierAddress: result.verifierAddress,
    txHash: result.txHash,
  });
}

async function handlePublishQuest(request: IncomingMessage, response: ServerResponse) {
  const payload = await readBody<PublishQuestPayload>(request);
  upsertPublishedQuest(payload.quest);
  respondJson(response, 200, { quest: payload.quest });
}

function handleListQuests(_request: IncomingMessage, response: ServerResponse) {
  const quests = readPublishedQuests();
  for (const quest of quests) {
    if (isQuestReadyForActivation(quest)) {
      queuePendingQuestActivation(quest.id);
    }
  }
  respondJson(response, 200, {
    quests,
  });
}

async function handleCancelQuest(request: IncomingMessage, response: ServerResponse) {
  const payload = await readBody<CancelQuestPayload>(request);
  const quest = updatePublishedQuest(payload.questId, (existing) => ({
    ...existing,
    status: payload.status,
  }));

  if (!quest) {
    throw new Error(`Published quest not found for ${payload.questId}`);
  }

  respondJson(response, 200, {
    questId: quest.id,
    status: quest.status,
  });
}

async function handleSubmitVerification(request: IncomingMessage, response: ServerResponse) {
  if (!scriptEnv.genlayer.privateKey) {
    throw new Error('GENLAYER_PRIVATE_KEY is required to submit verification jobs.');
  }

  const arcDeployment = readArcDeployment();
  const genlayerDeployment = readGenLayerDeployment();
  if (!arcDeployment) {
    throw new Error('Arc escrow deployment not found. Run pnpm arc:deploy:escrow first.');
  }
  if (!genlayerDeployment) {
    throw new Error('GenLayer verifier deployment not found. Run pnpm genlayer:deploy:verifier first.');
  }

  const payload = await readBody<SubmitVerificationPayload>(request);
  const submissionIntent = payload.submission.submission;
  const quest = findPublishedQuest(submissionIntent.questId);
  if (!quest) {
    throw new Error(`Published quest not found for ${submissionIntent.questId}`);
  }

  await verifyParticipantSubmissionSignature(payload);
  validateSubmissionForSponsoredGenLayer(quest, payload);
  await ensureQuestRegistered({ quest: buildQuestVerificationSpec(quest) });

  const existing = findJobBySubmissionId(submissionIntent.submissionId);
  if (existing) {
    respondJson(response, 200, {
      jobId: existing.id,
      submissionId: existing.submissionId,
      genlayerTxHash: existing.genlayerTxHash,
      status: existing.status,
    });
    return;
  }

  const { txHash } = await submitVerificationRequest({
    privateKey: scriptEnv.genlayer.privateKey,
    verifierAddress: genlayerDeployment.verifierAddress,
    submissionId: submissionIntent.submissionId,
    questId: submissionIntent.questId,
    participantAddress: submissionIntent.participantAddress,
    proofUri: submissionIntent.proofUri,
    proofText: submissionIntent.proofText,
  });

  const now = new Date().toISOString();
  const job: HybridVerificationJob = {
    id: randomUUID(),
    campaignId: quest.id,
    questId: quest.id,
    submissionId: submissionIntent.submissionId,
    participantAddress: submissionIntent.participantAddress,
    recipientAddress: submissionIntent.recipientAddress,
    rewardAmountUnits: quest.rewardPerSubmissionUnits,
    rewardTokenAddress: quest.rewardTokenAddress,
    rewardTokenSymbol: quest.rewardTokenSymbol,
    proofUri: submissionIntent.proofUri,
    proofText: submissionIntent.proofText,
    genlayerTxHash: txHash,
    genlayerVerifierAddress: genlayerDeployment.verifierAddress,
    arcEscrowAddress: arcDeployment.escrowAddress,
    status: 'submitted',
    attempts: 0,
    createdAt: now,
    updatedAt: now,
  };

  upsertJob(job);

  respondJson(response, 200, {
    jobId: job.id,
    submissionId: job.submissionId,
    genlayerTxHash: txHash,
    status: job.status,
  });
}

async function handleManualDecision(request: IncomingMessage, response: ServerResponse) {
  const payload = await readBody<ManualDecisionPayload>(request);
  const job = findJobBySubmissionId(payload.submissionId);

  if (!job) {
    throw new Error(`Hybrid verification job not found for submission ${payload.submissionId}`);
  }

  const now = new Date().toISOString();
  const decisionSource = payload.actorType === 'client' ? 'client-fallback' : 'operator-fallback';

  if (payload.decision === 'approved') {
    const updatedJob: HybridVerificationJob = {
      ...job,
      status: 'finalized-approved',
      updatedAt: now,
      finalizedAt: now,
      decisionStatus: 'approved',
      decisionReason: payload.note ?? 'Approved through Questfire fallback review.',
      decisionSummary: 'Fallback review approved payout claim.',
      decisionSource,
      reviewedByType: payload.actorType,
      reviewedByAddress: payload.actorAddress,
      notes: payload.note ?? 'Fallback review approved reward claim.',
    };
    upsertJob(updatedJob);

    respondJson(response, 200, {
      submissionId: updatedJob.submissionId,
      status: updatedJob.status,
      updatedAt: updatedJob.updatedAt,
    });
    return;
  }

  const updatedJob: HybridVerificationJob = {
    ...job,
    status: 'finalized-rejected',
    updatedAt: now,
    finalizedAt: now,
    decisionStatus: 'rejected',
    decisionReason: payload.note ?? 'Rejected through Questfire fallback review.',
    decisionSummary: 'Fallback review rejected submission.',
    decisionSource,
    reviewedByType: payload.actorType,
    reviewedByAddress: payload.actorAddress,
    notes: payload.note ?? 'Fallback review rejected submission.',
  };
  upsertJob(updatedJob);

  respondJson(response, 200, {
    submissionId: updatedJob.submissionId,
    status: updatedJob.status,
    updatedAt: updatedJob.updatedAt,
  });
}

async function handleAuthorizeClaim(request: IncomingMessage, response: ServerResponse) {
  const payload = await readBody<ClaimAuthorizationPayload>(request);
  const job = await refreshJobBySubmissionId(payload.submissionId);

  if (!job) {
    throw new Error(`Hybrid verification job not found for submission ${payload.submissionId}`);
  }
  if (job.status === 'paid') {
    throw new Error('Reward has already been claimed.');
  }
  if (job.status !== 'finalized-approved') {
    throw new Error(`Reward is not claimable yet. Current status: ${job.status}.`);
  }
  if (payload.recipientAddress.toLowerCase() !== job.recipientAddress.toLowerCase()) {
    throw new Error('Claim recipient does not match the approved reward recipient.');
  }

  const signerEnv = resolveRequiredPayoutSignerEnv();
  const deadline = BigInt(Math.floor(Date.now() / 1000) + 30 * 60);
  const signature = await signRewardClaimApproval({
    escrowAddress: job.arcEscrowAddress,
    chainId: signerEnv.chainId,
    signerPrivateKey: signerEnv.privateKey,
    campaignId: job.campaignId,
    submissionId: job.submissionId,
    recipient: job.recipientAddress as Address,
    amount: BigInt(job.rewardAmountUnits),
    deadline,
  });

  respondJson(response, 200, {
    chainId: signerEnv.chainId,
    settlementNetwork: 'arc',
    escrowAddress: job.arcEscrowAddress,
    recipient: job.recipientAddress,
    amount: job.rewardAmountUnits,
    deadline: deadline.toString(),
    signature,
  });
}

async function handleCompleteClaim(request: IncomingMessage, response: ServerResponse) {
  const payload = await readBody<{
    submissionId: string;
    arcPayoutTxHash: `0x${string}`;
  }>(request);
  const job = findJobBySubmissionId(payload.submissionId);

  if (!job) {
    throw new Error(`Hybrid verification job not found for submission ${payload.submissionId}`);
  }

  const now = new Date().toISOString();
  const updatedJob: HybridVerificationJob = {
    ...job,
    status: 'paid',
    updatedAt: now,
    finalizedAt: job.finalizedAt ?? now,
    arcPayoutTxHash: payload.arcPayoutTxHash,
  };
  upsertJob(updatedJob);

  respondJson(response, 200, {
    submissionId: updatedJob.submissionId,
    status: updatedJob.status,
    arcPayoutTxHash: updatedJob.arcPayoutTxHash,
    updatedAt: updatedJob.updatedAt,
  });
}

async function handleSubmissionStatus(request: IncomingMessage, response: ServerResponse) {
  const url = new URL(request.url ?? '/', 'http://localhost');
  const ids = (url.searchParams.get('ids') ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);

  const jobs = await refreshJobsForSubmissionIds(ids);
  const requested = new Set(ids);
  const submissions = jobs
    .filter((job) => requested.has(job.submissionId))
    .map((job) => ({
      submissionId: job.submissionId,
      jobId: job.id,
      status: job.status,
      attempts: job.attempts,
      genlayerTxHash: job.genlayerTxHash,
      arcPayoutTxHash: job.arcPayoutTxHash,
      decisionStatus: job.decisionStatus,
      decisionConfidence: job.decisionConfidence,
      decisionReason: job.decisionReason,
      decisionSummary: job.decisionSummary,
      decisionSource: job.decisionSource,
      reviewedByType: job.reviewedByType,
      reviewedByAddress: job.reviewedByAddress,
      finalizedAt: job.finalizedAt,
      updatedAt: job.updatedAt,
    }));

  respondJson(response, 200, { submissions });
}

const server = createServer(async (request, response) => {
  try {
    if (request.method === 'OPTIONS') {
      respondJson(response, 204, {});
      return;
    }

    if (request.method === 'GET' && request.url === '/health') {
      respondJson(response, 200, {
        ok: true,
        arcDeployment: Boolean(readArcDeployment()),
        genlayerDeployment: Boolean(readGenLayerDeployment()),
      });
      return;
    }

    if (request.method === 'POST' && request.url === '/quests/register') {
      await handleRegisterQuest(request, response);
      return;
    }

    if (request.method === 'POST' && request.url === '/quests/publish') {
      await handlePublishQuest(request, response);
      return;
    }

    if (request.method === 'POST' && request.url === '/quests/cancel') {
      await handleCancelQuest(request, response);
      return;
    }

    if (request.method === 'GET' && request.url === '/quests') {
      handleListQuests(request, response);
      return;
    }

    if (request.method === 'POST' && request.url === '/submissions') {
      await handleSubmitVerification(request, response);
      return;
    }

    if (request.method === 'GET' && request.url?.startsWith('/submissions/status')) {
      await handleSubmissionStatus(request, response);
      return;
    }

    if (request.method === 'POST' && request.url === '/submissions/manual-decision') {
      await handleManualDecision(request, response);
      return;
    }

    if (request.method === 'POST' && request.url === '/claims/authorize') {
      await handleAuthorizeClaim(request, response);
      return;
    }

    if (request.method === 'POST' && request.url === '/claims/complete') {
      await handleCompleteClaim(request, response);
      return;
    }

    respondError(response, 404, 'Not found');
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown server error';
    respondError(response, 500, message);
  }
});

server.listen(scriptEnv.orchestrator.port, () => {
  console.log(JSON.stringify({
    service: 'questfire-orchestrator',
    port: scriptEnv.orchestrator.port,
  }, null, 2));
});
