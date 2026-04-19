import type { IncomingMessage, ServerResponse } from 'node:http';
import { randomUUID } from 'node:crypto';
import { recoverTypedDataAddress, type Address } from 'viem';
import { readArcDeployment, readGenLayerDeployment } from '../lib/deployments.js';
import { resolveRequiredPayoutSignerEnv, scriptEnv } from '../lib/env.js';
import {
  buildQuestVerificationSpec,
  type CancelQuestPayload,
  type ClaimAuthorizationPayload,
  type CompletePaymentIntentPayload,
  type ManualDecisionPayload,
  type PublishQuestPayload,
  type RegisterQuestPayload,
  type SettleFundingIntentPayload,
  type SubmitVerificationPayload,
} from '../../src/lib/protocol/orchestrator.js';
import { buildSubmissionIntentTypedData } from '../../src/lib/protocol/submission-intent.js';
import { toCampaignId, toQuestId, toSubmissionId } from '../../src/lib/protocol/arc-escrow.js';
import { normalizeTaskType, parseSubmissionEvidencePayload, type Quest } from '../../src/lib/quest-arena.js';
import type { Campaign } from '../../src/lib/types/platform.js';
import {
  findJobBySubmissionId,
  findPaymentIntentById,
  listRequestDrivenJobs,
  readPublishedQuests,
  readQuestJobs,
  upsertJob,
  upsertPaymentIntent,
  upsertPublishedQuest,
  updatePublishedQuest,
} from './state.js';
import type { HybridVerificationJob } from '../lib/job-store.js';
import type { FundingIntentRecord, PayoutIntentRecord } from '../lib/intent-store.js';

const questActivationInFlight = new Set<string>();
const QUEST_APPROVAL_GRACE_PERIOD_MS = 15_000;
const REQUEST_DRIVEN_RECONCILE_LIMIT = 20;
const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';
const ZERO_HASH = '0x0000000000000000000000000000000000000000000000000000000000000000';

async function loadGenLayerRuntime() {
  const [
    genlayerLib,
    genlayerTypes,
  ] = await Promise.all([
    import('../lib/genlayer.js'),
    import('genlayer-js/types'),
  ]);

  return {
    ...genlayerLib,
    ...genlayerTypes,
  };
}

async function loadArcRuntime() {
  return import('../lib/arc.js');
}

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

  if (chunks.length === 0) {
    return {} as T;
  }

  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as T;
}

function getSubmissionWordCount(text: string) {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function isHttpUrl(value?: string) {
  if (!value) {
    return false;
  }

  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isTransactionHash(value?: string) {
  return Boolean(value && /^0x[a-fA-F0-9]{64}$/.test(value.trim()));
}

function getNormalizedPath(request: IncomingMessage) {
  const url = new URL(request.url ?? '/', 'http://localhost');
  const pathname = url.pathname.startsWith('/api/')
    ? url.pathname.slice(4)
    : url.pathname === '/api'
      ? '/'
      : url.pathname;

  return {
    pathname,
    searchParams: url.searchParams,
  };
}

function classifyRoute(sourceChainId: number, destinationChainId: number, tokenIn: string, tokenOut: string) {
  const sameChain = sourceChainId === destinationChainId;
  const sameToken = tokenIn.toLowerCase() === tokenOut.toLowerCase();

  if (sameChain && sameToken) {
    return {
      routeKind: 'direct' as const,
      routeSummary: 'Direct Arc-side payout through the QuestFire ClaimRouter.',
    };
  }

  if (sameChain && !sameToken) {
    return {
      routeKind: 'swap' as const,
      routeSummary: 'Claim through the QuestFire ClaimRouter and swap on Arc during claim execution.',
    };
  }

  if (!sameChain && sameToken) {
    return {
      routeKind: 'bridge' as const,
      routeSummary: 'Claim through the QuestFire ClaimRouter and bridge USDC directly to the destination wallet.',
    };
  }

  return {
    routeKind: 'swap-bridge' as const,
    routeSummary: 'Claim through the QuestFire ClaimRouter, swap into USDC on Arc, then bridge directly to the destination wallet.',
  };
}

async function findPublishedQuest(questId: string) {
  return (await readPublishedQuests()).find((quest) => quest.id === questId) ?? null;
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
    const quest = await findPublishedQuest(questId);
    if (!quest || quest.status !== 'pending_approval') {
      return;
    }

    await updatePublishedQuest(questId, (existing) => {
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
    // Keep pending until a later request retries registration.
  } finally {
    questActivationInFlight.delete(questId);
  }
}

async function validateSubmissionForSponsoredGenLayer(quest: Quest, payload: SubmitVerificationPayload) {
  const { submission } = payload.submission;
  const evidence = parseSubmissionEvidencePayload(submission.submissionPayloadJson);
  const imageUrls = evidence.imageUrls ?? [];
  const validImageUrls = imageUrls.filter((value) => isHttpUrl(value));
  const hasTransactionHash = isTransactionHash(evidence.transactionHash);
  const questJobs = await readQuestJobs(quest.id);
  const participantQuestJobs = questJobs.filter((job) => job.participantAddress.toLowerCase() === submission.participantAddress.toLowerCase());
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
  if (evidence.type !== normalizeTaskType(quest.taskType)) {
    throw new Error('Submission evidence type does not match the quest type.');
  }

  const hasBlockingAttempt = participantQuestJobs.some((job) => (
    job.status === 'submitted'
      || job.status === 'manual-review'
      || job.status === 'finalized-approved'
      || job.status === 'paid'
  ));
  if (hasBlockingAttempt) {
    throw new Error('Participant already has an active or approved submission for this quest.');
  }

  const rejectedAttempts = participantQuestJobs.filter((job) => (
    job.status === 'finalized-rejected' || job.status === 'failed'
  )).length;
  if (rejectedAttempts >= quest.maxAttemptsPerParticipant) {
    throw new Error(`Maximum retry count reached for this quest. Allowed attempts: ${quest.maxAttemptsPerParticipant}.`);
  }

  const paidRewardUnits = questJobs
    .filter((job) => job.status === 'paid')
    .reduce((sum, job) => sum + BigInt(job.rewardAmountUnits), 0n);
  if (paidRewardUnits + BigInt(quest.rewardPerSubmissionUnits) > BigInt(quest.totalBudgetUnits)) {
    throw new Error('Quest budget is exhausted.');
  }

  if (quest.taskType === 'text') {
    if (!evidence.text) {
      throw new Error('Text is required.');
    }

    const wordCount = getSubmissionWordCount(evidence.text);
    if (wordCount < (quest.textMinimumWords ?? 0)) {
      throw new Error(`Submission is too short. Minimum word count is ${quest.textMinimumWords ?? 0}.`);
    }
    if (quest.textMaximumWords && wordCount > quest.textMaximumWords) {
      throw new Error(`Submission is too long. Maximum word count is ${quest.textMaximumWords}.`);
    }
  }

  if ((quest.taskType === 'url') && !isHttpUrl(evidence.url) && !hasTransactionHash) {
    throw new Error('Provide a public URL or a valid Arc transaction hash.');
  }

  if (quest.taskType === 'image' && !isHttpUrl(evidence.url) && validImageUrls.length === 0 && !hasTransactionHash) {
    throw new Error('Provide at least one public image URL, a public proof URL, or a valid Arc transaction hash.');
  }

  if (quest.taskType === 'url' && evidence.url && !isHttpUrl(evidence.url)) {
    throw new Error('Evidence URL must start with http:// or https://.');
  }

  if (quest.taskType === 'image' && imageUrls.length > 0 && validImageUrls.length !== imageUrls.length) {
    throw new Error('Every image URL must start with http:// or https://.');
  }

  if (evidence.transactionHash && !hasTransactionHash) {
    throw new Error('Transaction hash must be a valid 0x-prefixed 32-byte hash.');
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

  const {
    readRegisteredQuest,
    registerQuestSpec,
  } = await loadGenLayerRuntime();

  const existing = await readRegisteredQuest({
    verifierAddress: deployment.verifierAddress,
    questId: payload.quest.questId,
    privateKey: scriptEnv.genlayer.privateKey,
  }).catch(() => '');

  const expected = JSON.stringify({
    title: payload.quest.title,
    objective: payload.quest.objective,
    acceptance_criteria: payload.quest.acceptanceCriteria,
    verification_guidance: payload.quest.verificationGuidance,
    evidence_type: payload.quest.evidenceType,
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

function canAttemptDecisionRefresh(job: HybridVerificationJob) {
  if (job.status === 'submitted') {
    if (job.genlayerTxHash === ZERO_HASH) {
      return false;
    }
    return true;
  }

  return job.status === 'failed' && !job.decisionStatus;
}

async function refreshJob(job: HybridVerificationJob): Promise<HybridVerificationJob> {
  if (!scriptEnv.genlayer.privateKey || !canAttemptDecisionRefresh(job)) {
    return job;
  }

  const {
    getGenLayerTransaction,
    readSubmissionResult,
    ExecutionResult,
    TransactionStatus,
  } = await loadGenLayerRuntime();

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

  const statusName = String(tx.statusName ?? tx.status ?? '');
  const now = new Date().toISOString();

  if (
    statusName === TransactionStatus.VALIDATORS_TIMEOUT
    || statusName === TransactionStatus.LEADER_TIMEOUT
    || statusName === TransactionStatus.UNDETERMINED
    || statusName === TransactionStatus.CANCELED
    || statusName === 'VALIDATORS_TIMEOUT'
    || statusName === 'LEADER_TIMEOUT'
    || statusName === 'UNDETERMINED'
    || statusName === 'CANCELED'
  ) {
    return {
      ...job,
      status: 'manual-review',
      attempts: job.attempts + 1,
      updatedAt: now,
      notes: `GenLayer transaction entered degraded status ${statusName}.`,
    };
  }

  if (
    statusName !== TransactionStatus.ACCEPTED
    && statusName !== TransactionStatus.FINALIZED
    && statusName !== 'ACCEPTED'
    && statusName !== 'FINALIZED'
  ) {
    return {
      ...job,
      attempts: job.attempts + 1,
      updatedAt: now,
    };
  }

  const result = await readSubmissionResult({
    verifierAddress: job.genlayerVerifierAddress,
    submissionId: job.submissionId,
    privateKey: scriptEnv.genlayer.privateKey,
  }).catch(() => null);

  if (result?.decision?.status === 'approved' || result?.decision?.status === 'rejected') {
    return {
      ...job,
      status: result.decision.status === 'approved' ? 'finalized-approved' : 'finalized-rejected',
      attempts: job.attempts + 1,
      updatedAt: now,
      finalizedAt: now,
      decisionStatus: result.decision.status,
      decisionConfidence: result.decision.confidence,
      decisionReason: result.decision.reason,
      decisionSummary: result.decision.summary,
      decisionSource: 'genlayer',
      notes: result.decision.reason,
    };
  }

  const txLike = tx as typeof tx & {
    execution_result?: string;
    executionResult?: string;
  };
  const executionResultName = tx.txExecutionResultName ?? txLike.execution_result ?? txLike.executionResult;
  if (
    executionResultName
    && executionResultName !== ExecutionResult.FINISHED_WITH_RETURN
    && executionResultName !== 'FINISHED_WITH_RETURN'
    && executionResultName !== 'SUCCESS'
  ) {
    return {
      ...job,
      status: 'failed',
      attempts: job.attempts + 1,
      updatedAt: now,
      finalizedAt: now,
      notes: `GenLayer execution finished with ${String(executionResultName)}.`,
    };
  }

  return {
    ...job,
    attempts: job.attempts + 1,
    updatedAt: now,
  };
}

async function refreshJobBySubmissionId(submissionId: string) {
  const job = await findJobBySubmissionId(submissionId);
  if (!job) {
    return null;
  }

  const refreshed = await refreshJob(job);
  if (JSON.stringify(refreshed) !== JSON.stringify(job)) {
    await upsertJob(refreshed);
  }
  return refreshed;
}

async function reconcilePendingJobs(limit = REQUEST_DRIVEN_RECONCILE_LIMIT) {
  const jobs = await listRequestDrivenJobs(limit);
  for (const job of jobs) {
    const refreshed = await refreshJob(job);
    if (JSON.stringify(refreshed) !== JSON.stringify(job)) {
      await upsertJob(refreshed);
    }
  }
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
  await upsertPublishedQuest(payload.quest);
  respondJson(response, 200, { quest: payload.quest });
}

async function handleListQuests(response: ServerResponse) {
  const quests = await readPublishedQuests();
  const activationIds = quests
    .filter((quest) => isQuestReadyForActivation(quest))
    .map((quest) => quest.id);

  await Promise.all(activationIds.map((questId) => activatePublishedQuest(questId)));

  await reconcilePendingJobs();

  respondJson(response, 200, {
    quests: await readPublishedQuests(),
  });
}

async function handleCancelQuest(request: IncomingMessage, response: ServerResponse) {
  const payload = await readBody<CancelQuestPayload>(request);
  const quest = await updatePublishedQuest(payload.questId, (existing) => ({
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
  const arcDeployment = readArcDeployment();
  if (!arcDeployment) {
    throw new Error('Arc escrow deployment not found. Run pnpm arc:deploy:escrow first.');
  }

  const payload = await readBody<SubmitVerificationPayload>(request);
  const submissionIntent = payload.submission.submission;
  const quest = await findPublishedQuest(submissionIntent.questId);
  if (!quest) {
    throw new Error(`Published quest not found for ${submissionIntent.questId}`);
  }

  await verifyParticipantSubmissionSignature(payload);
  await validateSubmissionForSponsoredGenLayer(quest, payload);

  const existing = await findJobBySubmissionId(submissionIntent.submissionId);
  if (existing) {
    respondJson(response, 200, {
      jobId: existing.id,
      submissionId: existing.submissionId,
      genlayerTxHash: existing.genlayerTxHash,
      status: existing.status,
    });
    return;
  }

  const genlayerDeployment = readGenLayerDeployment();
  if (!genlayerDeployment) {
    throw new Error('GenLayer verifier deployment not found. Run pnpm genlayer:deploy:verifier first.');
  }

  if (quest.reviewMethod === 'manual') {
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
      submissionPayloadJson: submissionIntent.submissionPayloadJson,
      genlayerTxHash: ZERO_HASH,
      genlayerVerifierAddress: genlayerDeployment.verifierAddress,
      arcEscrowAddress: arcDeployment.escrowAddress,
      status: 'manual-review',
      attempts: 0,
      createdAt: now,
      updatedAt: now,
      notes: 'Queued directly for creator review because the quest uses manual review.',
    };

    await upsertJob(job);

    respondJson(response, 200, {
      jobId: job.id,
      submissionId: job.submissionId,
      genlayerTxHash: job.genlayerTxHash,
      status: job.status,
    });
    return;
  }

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
    submissionPayloadJson: submissionIntent.submissionPayloadJson,
    genlayerTxHash: ZERO_HASH,
    genlayerVerifierAddress: genlayerDeployment.verifierAddress,
    arcEscrowAddress: arcDeployment.escrowAddress,
    status: 'submitted',
    attempts: 0,
    createdAt: now,
    updatedAt: now,
    notes: 'Submission accepted by QuestFire and queued for background verification dispatch.',
  };

  await upsertJob(job);

  respondJson(response, 200, {
    jobId: job.id,
    submissionId: job.submissionId,
    genlayerTxHash: job.genlayerTxHash,
    status: job.status,
  });
}

async function handleManualDecision(request: IncomingMessage, response: ServerResponse) {
  const payload = await readBody<ManualDecisionPayload>(request);
  const job = await findJobBySubmissionId(payload.submissionId);

  if (!job) {
    throw new Error(`Hybrid verification job not found for submission ${payload.submissionId}`);
  }

  const now = new Date().toISOString();
  const decisionSource = payload.actorType === 'client' ? 'client-fallback' : 'operator-fallback';

  const updatedJob: HybridVerificationJob = payload.decision === 'approved'
    ? {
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
      }
    : {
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

  await upsertJob(updatedJob);

  respondJson(response, 200, {
    submissionId: updatedJob.submissionId,
    status: updatedJob.status,
    updatedAt: updatedJob.updatedAt,
  });
}

async function handleAuthorizeClaim(request: IncomingMessage, response: ServerResponse) {
  await reconcilePendingJobs();

  const arcDeployment = readArcDeployment();
  if (!arcDeployment) {
    throw new Error('Arc escrow deployment not found. Run pnpm arc:deploy:escrow first.');
  }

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
  const { approveRewardClaimOnArc } = await loadArcRuntime();
  const deadline = BigInt(Math.floor(Date.now() / 1000) + 30 * 60);
  const approvalTxHash = await approveRewardClaimOnArc({
    escrowAddress: job.arcEscrowAddress,
    questId: toQuestId(job.questId),
    submissionId: toSubmissionId(job.submissionId),
    recipient: job.recipientAddress as Address,
    amount: BigInt(job.rewardAmountUnits),
    deadline,
  });

  respondJson(response, 200, {
    chainId: signerEnv.chainId,
    settlementNetwork: 'arc',
    escrowAddress: job.arcEscrowAddress,
    claimRouterAddress: arcDeployment.claimRouterAddress,
    questId: job.questId,
    submissionId: job.submissionId,
    recipient: job.recipientAddress,
    amount: job.rewardAmountUnits,
    deadline: deadline.toString(),
    approvalTxHash,
  });
}

async function handleCompleteClaim(request: IncomingMessage, response: ServerResponse) {
  const payload = await readBody<{
    submissionId: string;
    arcPayoutTxHash: `0x${string}`;
  }>(request);
  const job = await findJobBySubmissionId(payload.submissionId);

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
  await upsertJob(updatedJob);

  respondJson(response, 200, {
    submissionId: updatedJob.submissionId,
    status: updatedJob.status,
    arcPayoutTxHash: updatedJob.arcPayoutTxHash,
    updatedAt: updatedJob.updatedAt,
  });
}

async function handleCreateFundingIntent(request: IncomingMessage, response: ServerResponse) {
  const payload = await readBody<{
    intentId: string;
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
    quest?: Quest;
    campaign?: Campaign;
  }>(request);

  const now = new Date().toISOString();
  const route = classifyRoute(payload.sourceChainId, payload.destinationChainId, payload.tokenIn, payload.tokenOut);
  const intent: FundingIntentRecord = {
    id: payload.intentId,
    intentType: 'funding',
    targetId: payload.targetId,
    targetType: payload.targetType,
    requesterIdentityId: payload.requesterIdentityId,
    requesterWallet: payload.requesterWallet,
    beneficiary: payload.beneficiary,
    sourceChainId: payload.sourceChainId,
    destinationChainId: payload.destinationChainId,
    tokenIn: payload.tokenIn,
    tokenOut: payload.tokenOut,
    amountIn: payload.amountIn,
    minAmountOut: payload.minAmountOut,
    routeKind: route.routeKind,
    routeSummary: route.routeSummary,
    status: 'quoted',
    questSnapshot: payload.quest,
    campaignSnapshot: payload.campaign,
    createdAt: now,
    updatedAt: now,
  };

  await upsertPaymentIntent(intent);
  respondJson(response, 200, intent);
}

async function reconcileFundingIntentRecord(intent: FundingIntentRecord) {
  if (intent.intentType !== 'funding') {
    throw new Error(`Funding intent not found for ${intent.id}`);
  }

  if (intent.status === 'completed') {
    return intent;
  }

  if (intent.status === 'cancelled') {
    throw new Error('Cancelled funding intents cannot be reconciled.');
  }

  const arcDeployment = readArcDeployment();
  if (!arcDeployment) {
    throw new Error('Arc escrow deployment not found. Run pnpm arc:deploy:escrow first.');
  }
  if (!arcDeployment.fundingRouterAddress || arcDeployment.fundingRouterAddress.toLowerCase() === ZERO_ADDRESS) {
    throw new Error('Arc funding router deployment not found. Run pnpm arc:deploy:escrow and set VITE_ARC_FUNDING_ROUTER_ADDRESS.');
  }

  const { executeCampaignFundingIntentOnArc, executeQuestFundingIntentOnArc } = await loadArcRuntime();
  const amountOut = intent.amountOut ?? intent.minAmountOut;

  let orchestratorTxHash: `0x${string}`;
  if (intent.targetType === 'quest') {
    const quest = intent.questSnapshot;
    if (!quest) {
      throw new Error('Funding intent is missing its quest snapshot, so the escrow balance cannot be deterministically assigned.');
    }
    if (quest.id !== intent.targetId) {
      throw new Error('Funding intent target quest does not match its stored snapshot.');
    }
    if (String(quest.ownerIdentityId) !== String(intent.requesterIdentityId)) {
      throw new Error('Funding intent requester does not own the stored quest snapshot.');
    }

    orchestratorTxHash = await executeQuestFundingIntentOnArc({
      fundingRouterAddress: arcDeployment.fundingRouterAddress as Address,
      intentId: intent.id,
      questId: toQuestId(quest.id),
      ownerIdentityId: BigInt(quest.ownerIdentityId),
      spaceId: quest.spaceId ? BigInt(quest.spaceId) : 0n,
      campaignId: toCampaignId(quest.campaignId ?? ''),
      reviewMethod: quest.reviewMethod,
      token: quest.rewardTokenAddress as Address,
      rewardPerCompletion: BigInt(quest.rewardPerSubmissionUnits),
      maxParticipants: BigInt(quest.maxParticipants),
      budgetAmount: quest.campaignId ? 0n : BigInt(quest.totalBudgetUnits),
      platformFeeAmount: quest.campaignId ? 0n : BigInt(quest.platformFeeAmountUnits),
      startAt: BigInt(Math.floor(new Date(quest.startDate).getTime() / 1000)),
      endAt: BigInt(Math.floor(new Date(quest.endDate).getTime() / 1000)),
    });

    const fundedQuest: Quest = {
      ...quest,
      arcFundingTxHash: orchestratorTxHash,
      fundedAt: new Date().toISOString(),
      status: 'pending_approval',
    };
    await upsertPublishedQuest(fundedQuest);
  } else if (intent.targetType === 'campaign') {
    const campaign = intent.campaignSnapshot;
    if (!campaign) {
      throw new Error('Funding intent is missing its campaign snapshot, so the escrow balance cannot be deterministically assigned.');
    }
    if (campaign.id !== intent.targetId) {
      throw new Error('Funding intent target campaign does not match its stored snapshot.');
    }
    if (String(campaign.ownerIdentityId) !== String(intent.requesterIdentityId)) {
      throw new Error('Funding intent requester does not own the stored campaign snapshot.');
    }

    const platformFeeAmount = (BigInt(campaign.totalBudgetUnits) * 2n) / 100n;
    orchestratorTxHash = await executeCampaignFundingIntentOnArc({
      fundingRouterAddress: arcDeployment.fundingRouterAddress as Address,
      intentId: intent.id,
      campaignId: toCampaignId(campaign.id),
      ownerIdentityId: BigInt(campaign.ownerIdentityId),
      spaceId: BigInt(campaign.spaceId),
      token: campaign.rewardTokenAddress as Address,
      budgetAmount: BigInt(campaign.totalBudgetUnits),
      platformFeeAmount,
      startAt: BigInt(Math.floor(new Date(campaign.startDate).getTime() / 1000)),
      endAt: BigInt(Math.floor(new Date(campaign.endDate).getTime() / 1000)),
    });
  } else {
    throw new Error(`Funding intent target type ${intent.targetType} is not supported for reconciliation.`);
  }

  const next: FundingIntentRecord = {
    ...intent,
    status: 'completed',
    amountOut,
    orchestratorTxHash,
    updatedAt: new Date().toISOString(),
    failureReason: undefined,
  };

  await upsertPaymentIntent(next);
  return next;
}

async function handleCreatePayoutIntent(request: IncomingMessage, response: ServerResponse) {
  const payload = await readBody<{
    intentId: string;
    questId: string;
    submissionId: string;
    recipient: `0x${string}`;
    sourceChainId: number;
    destinationChainId: number;
    tokenIn: `0x${string}`;
    tokenOut: `0x${string}`;
    amountIn: string;
    minAmountOut: string;
  }>(request);

  const now = new Date().toISOString();
  const route = classifyRoute(payload.sourceChainId, payload.destinationChainId, payload.tokenIn, payload.tokenOut);
  const intent: PayoutIntentRecord = {
    id: payload.intentId,
    intentType: 'payout',
    questId: payload.questId,
    submissionId: payload.submissionId,
    recipient: payload.recipient,
    sourceChainId: payload.sourceChainId,
    destinationChainId: payload.destinationChainId,
    tokenIn: payload.tokenIn,
    tokenOut: payload.tokenOut,
    amountIn: payload.amountIn,
    minAmountOut: payload.minAmountOut,
    routeKind: route.routeKind,
    routeSummary: route.routeSummary,
    status: 'quoted',
    createdAt: now,
    updatedAt: now,
  };

  await upsertPaymentIntent(intent);
  respondJson(response, 200, intent);
}

async function handleGetPaymentIntent(response: ServerResponse, intentId: string) {
  const intent = await findPaymentIntentById(intentId);
  if (!intent) {
    throw new Error(`Payment intent not found for ${intentId}`);
  }

  respondJson(response, 200, intent);
}

async function handleFinalizePaymentIntent(request: IncomingMessage, response: ServerResponse, intentId: string) {
  const intent = await findPaymentIntentById(intentId);
  if (!intent) {
    throw new Error(`Payment intent not found for ${intentId}`);
  }

  const payload = await readBody<CompletePaymentIntentPayload>(request);

  const next = {
    ...intent,
    status: payload.status,
    amountOut: payload.amountOut ?? intent.amountOut,
    orchestratorTxHash: payload.orchestratorTxHash ?? intent.orchestratorTxHash,
    failureReason: payload.failureReason,
    updatedAt: new Date().toISOString(),
  };

  await upsertPaymentIntent(next);
  respondJson(response, 200, next);
}

async function handleSettleFundingIntent(request: IncomingMessage, response: ServerResponse, intentId: string) {
  const intent = await findPaymentIntentById(intentId);
  if (!intent || intent.intentType !== 'funding') {
    throw new Error(`Funding intent not found for ${intentId}`);
  }

  const arcDeployment = readArcDeployment();
  if (!arcDeployment) {
    throw new Error('Arc escrow deployment not found. Run pnpm arc:deploy:escrow first.');
  }
  if (!arcDeployment.fundingRouterAddress || arcDeployment.fundingRouterAddress.toLowerCase() === ZERO_ADDRESS) {
    throw new Error('Arc funding router deployment not found. Run pnpm arc:deploy:escrow and set VITE_ARC_FUNDING_ROUTER_ADDRESS.');
  }

  const payload = await readBody<SettleFundingIntentPayload>(request);
  if (payload.targetType !== intent.targetType) {
    throw new Error('Funding intent target type does not match settle payload.');
  }

  const amountOut = BigInt(payload.amountOut);
  if (amountOut < BigInt(intent.minAmountOut)) {
    throw new Error('Settled funding amount is below the minimum quoted output.');
  }

  const { executeCampaignFundingIntentOnArc, executeQuestFundingIntentOnArc } = await loadArcRuntime();

  let orchestratorTxHash: `0x${string}`;
  if (payload.targetType === 'quest') {
    const quest = payload.quest;
    if (quest.id !== intent.targetId) {
      throw new Error('Funding intent target quest does not match settle payload.');
    }
    if (String(quest.ownerIdentityId) !== String(intent.requesterIdentityId)) {
      throw new Error('Funding intent requester does not own the quest payload.');
    }

    orchestratorTxHash = await executeQuestFundingIntentOnArc({
      fundingRouterAddress: arcDeployment.fundingRouterAddress as Address,
      intentId: intent.id,
      questId: toQuestId(quest.id),
      ownerIdentityId: BigInt(quest.ownerIdentityId),
      spaceId: quest.spaceId ? BigInt(quest.spaceId) : 0n,
      campaignId: toCampaignId(quest.campaignId ?? ''),
      reviewMethod: quest.reviewMethod,
      token: quest.rewardTokenAddress as Address,
      rewardPerCompletion: BigInt(quest.rewardPerSubmissionUnits),
      maxParticipants: BigInt(quest.maxParticipants),
      budgetAmount: quest.campaignId ? 0n : BigInt(quest.totalBudgetUnits),
      platformFeeAmount: quest.campaignId ? 0n : BigInt(quest.platformFeeAmountUnits),
      startAt: BigInt(Math.floor(new Date(quest.startDate).getTime() / 1000)),
      endAt: BigInt(Math.floor(new Date(quest.endDate).getTime() / 1000)),
    });

    const fundedQuest: Quest = {
      ...quest,
      arcFundingTxHash: orchestratorTxHash,
      fundedAt: new Date().toISOString(),
      status: 'pending_approval',
    };
    await upsertPublishedQuest(fundedQuest);
  } else {
    const campaign: Campaign = payload.campaign;
    if (campaign.id !== intent.targetId) {
      throw new Error('Funding intent target campaign does not match settle payload.');
    }
    if (String(campaign.ownerIdentityId) !== String(intent.requesterIdentityId)) {
      throw new Error('Funding intent requester does not own the campaign payload.');
    }

    const platformFeeAmount = (BigInt(campaign.totalBudgetUnits) * 2n) / 100n;
    orchestratorTxHash = await executeCampaignFundingIntentOnArc({
      fundingRouterAddress: arcDeployment.fundingRouterAddress as Address,
      intentId: intent.id,
      campaignId: toCampaignId(campaign.id),
      ownerIdentityId: BigInt(campaign.ownerIdentityId),
      spaceId: BigInt(campaign.spaceId),
      token: campaign.rewardTokenAddress as Address,
      budgetAmount: BigInt(campaign.totalBudgetUnits),
      platformFeeAmount,
      startAt: BigInt(Math.floor(new Date(campaign.startDate).getTime() / 1000)),
      endAt: BigInt(Math.floor(new Date(campaign.endDate).getTime() / 1000)),
    });
  }

  const next = {
    ...intent,
    status: 'completed' as const,
    amountOut: payload.amountOut,
    orchestratorTxHash,
    bridgeTxHashes: payload.bridgeTxHashes,
    updatedAt: new Date().toISOString(),
    failureReason: undefined,
  };

  await upsertPaymentIntent(next);
  respondJson(response, 200, {
    intentId: intent.id,
    status: next.status,
    amountOut: next.amountOut,
    orchestratorTxHash,
    bridgeTxHashes: payload.bridgeTxHashes,
  });
}

async function handleReconcileFundingIntent(response: ServerResponse, intentId: string) {
  const intent = await findPaymentIntentById(intentId);
  if (!intent || intent.intentType !== 'funding') {
    throw new Error(`Funding intent not found for ${intentId}`);
  }

  const next = await reconcileFundingIntentRecord(intent);
  respondJson(response, 200, {
    intentId: next.id,
    status: next.status,
    amountOut: next.amountOut,
    orchestratorTxHash: next.orchestratorTxHash,
    bridgeTxHashes: next.bridgeTxHashes,
  });
}

async function handleSubmissionStatus(request: IncomingMessage, response: ServerResponse, searchParams: URLSearchParams) {
  await reconcilePendingJobs();

  const ids = (searchParams.get('ids') ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);

  const jobs = await Promise.all(ids.map((id) => refreshJobBySubmissionId(id)));
  const submissions = jobs
    .filter((job): job is HybridVerificationJob => Boolean(job))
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

export async function handleHttpRequest(request: IncomingMessage, response: ServerResponse) {
  try {
    const { pathname, searchParams } = getNormalizedPath(request);

    if (request.method === 'OPTIONS') {
      respondJson(response, 204, {});
      return;
    }

    if (request.method === 'GET' && pathname === '/health') {
      respondJson(response, 200, {
        ok: true,
        arcDeployment: Boolean(readArcDeployment()),
        genlayerDeployment: Boolean(readGenLayerDeployment()),
        databaseBacked: Boolean(process.env.DATABASE_URL ?? process.env.QUESTFIRE_DATABASE_URL),
      });
      return;
    }

    if (request.method === 'POST' && pathname === '/quests/register') {
      await handleRegisterQuest(request, response);
      return;
    }

    if (request.method === 'POST' && pathname === '/quests/publish') {
      await handlePublishQuest(request, response);
      return;
    }

    if (request.method === 'POST' && pathname === '/quests/cancel') {
      await handleCancelQuest(request, response);
      return;
    }

    if (request.method === 'GET' && pathname === '/quests') {
      await handleListQuests(response);
      return;
    }

    if (request.method === 'POST' && pathname === '/submissions') {
      await handleSubmitVerification(request, response);
      return;
    }

    if (request.method === 'GET' && pathname === '/submissions/status') {
      await handleSubmissionStatus(request, response, searchParams);
      return;
    }

    if (request.method === 'POST' && pathname === '/submissions/manual-decision') {
      await handleManualDecision(request, response);
      return;
    }

    if (request.method === 'POST' && pathname === '/claims/authorize') {
      await handleAuthorizeClaim(request, response);
      return;
    }

    if (request.method === 'POST' && pathname === '/claims/complete') {
      await handleCompleteClaim(request, response);
      return;
    }

    if (request.method === 'POST' && pathname === '/funding-intents') {
      await handleCreateFundingIntent(request, response);
      return;
    }

    if (request.method === 'POST' && pathname.startsWith('/funding-intents/') && pathname.endsWith('/settle')) {
      const intentId = pathname.slice('/funding-intents/'.length, -'/settle'.length);
      await handleSettleFundingIntent(request, response, intentId);
      return;
    }

    if (request.method === 'POST' && pathname.startsWith('/funding-intents/') && pathname.endsWith('/reconcile')) {
      const intentId = pathname.slice('/funding-intents/'.length, -'/reconcile'.length);
      await handleReconcileFundingIntent(response, intentId);
      return;
    }

    if (request.method === 'POST' && pathname === '/payout-intents') {
      await handleCreatePayoutIntent(request, response);
      return;
    }

    if (pathname.startsWith('/payment-intents/')) {
      const intentId = pathname.slice('/payment-intents/'.length);
      if (request.method === 'GET') {
        await handleGetPaymentIntent(response, intentId);
        return;
      }

      if (request.method === 'POST') {
        await handleFinalizePaymentIntent(request, response, intentId);
        return;
      }
    }

    respondError(response, 404, 'Not found');
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown server error';
    respondError(response, 500, message);
  }
}
