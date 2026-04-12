import { appEnv } from '@/lib/env';
import { hydrateQuests, type Quest, type ReviewActorType, type Submission } from '@/lib/quest-arena';
import type { ClaimAuthorizationReceipt, HybridSubmissionSnapshot } from '@/lib/protocol/types';
import type { SignedSubmissionIntent } from '@/lib/protocol/submission-intent';

export interface QuestVerificationSpec {
  questId: string;
  title: string;
  objective: string;
  evidenceType: Quest['taskType'];
  acceptanceCriteria: string[];
  brandContext: string;
  rewardTokenSymbol: Quest['rewardTokenSymbol'];
  startAt: string;
  endAt: string;
  maxAttemptsPerParticipant: number;
  textMinimumWords?: number;
  textMaximumWords?: number;
}

export interface RegisterQuestPayload {
  quest: QuestVerificationSpec;
}

export interface PublishQuestPayload {
  quest: Quest;
}

export interface CancelQuestPayload {
  questId: string;
  status: Quest['status'];
}

export interface SubmitVerificationPayload {
  submission: SignedSubmissionIntent;
}

export interface ManualDecisionPayload {
  submissionId: string;
  decision: 'approved' | 'rejected';
  actorType: Exclude<ReviewActorType, 'automation'>;
  actorAddress?: string;
  note?: string;
}

export interface ClaimAuthorizationPayload {
  submissionId: string;
  recipientAddress: `0x${string}`;
}

export interface CompleteClaimPayload {
  submissionId: string;
  arcPayoutTxHash: `0x${string}`;
}

function getBaseUrl() {
  if (!appEnv.orchestratorUrl) {
    throw new Error('VITE_QUESTFIRE_ORCHESTRATOR_URL is required for hybrid runtime.');
  }

  return appEnv.orchestratorUrl.replace(/\/$/, '');
}

async function readJson<T>(input: RequestInfo | URL, init?: RequestInit) {
  const response = await fetch(input, init);
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(detail || `Request failed with status ${response.status}`);
  }

  return response.json() as Promise<T>;
}

export function buildQuestVerificationSpec(quest: Quest): QuestVerificationSpec {
  const acceptanceCriteria = [
    `The submission should directly satisfy this quest objective: ${quest.description}`,
    `The submitted evidence should match the required ${quest.taskType} format and be clearly attributable to the participant.`,
    `The quest runs from ${quest.startDate} until ${quest.endDate}. Evidence outside that window should be rejected.`,
    `The payout token for valid submissions is ${quest.rewardTokenSymbol}.`,
    'If the evidence is ambiguous, low quality, inconsistent, or insufficient to verify confidently, reject the submission.',
  ];

  if (quest.taskType === 'text') {
    if (typeof quest.textMinimumWords === 'number' && quest.textMinimumWords > 0) {
      acceptanceCriteria.push(`Text submissions must contain at least ${quest.textMinimumWords} words.`);
    }

    if (typeof quest.textMaximumWords === 'number' && quest.textMaximumWords > 0) {
      acceptanceCriteria.push(`Text submissions must contain no more than ${quest.textMaximumWords} words.`);
    }
  }

  return {
    questId: quest.id,
    title: quest.title,
    objective: quest.description,
    evidenceType: quest.taskType,
    acceptanceCriteria,
    brandContext: 'Questfire uses GenLayer for verification consensus and Arc for funding and settlement.',
    rewardTokenSymbol: quest.rewardTokenSymbol,
    startAt: quest.startDate,
    endAt: quest.endDate,
    maxAttemptsPerParticipant: quest.maxAttemptsPerParticipant,
    textMinimumWords: quest.textMinimumWords,
    textMaximumWords: quest.textMaximumWords,
  };
}

export async function registerQuestWithOrchestrator(quest: Quest) {
  return readJson<{
    questId: string;
    verifierAddress: `0x${string}`;
    txHash: `0x${string}` | null;
  }>(`${getBaseUrl()}/quests/register`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      quest: buildQuestVerificationSpec(quest),
    } satisfies RegisterQuestPayload),
  });
}

export async function publishQuestToOrchestrator(quest: Quest) {
  return readJson<{ quest: Quest }>(`${getBaseUrl()}/quests/publish`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      quest,
    } satisfies PublishQuestPayload),
  }).then((response) => response.quest);
}

export async function cancelQuestInOrchestrator(payload: CancelQuestPayload) {
  return readJson<{ questId: string; status: Quest['status'] }>(`${getBaseUrl()}/quests/cancel`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
}

export async function fetchPublishedQuests() {
  return readJson<{ quests: Quest[] }>(`${getBaseUrl()}/quests`).then((response) => response.quests);
}

export async function submitVerificationToOrchestrator(params: SubmitVerificationPayload) {
  return readJson<{
    jobId: string;
    submissionId: string;
    genlayerTxHash: `0x${string}`;
    status: HybridSubmissionSnapshot['status'];
  }>(`${getBaseUrl()}/submissions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
    },
    body: JSON.stringify(params),
  });
}

export async function authorizeRewardClaim(payload: ClaimAuthorizationPayload) {
  return readJson<ClaimAuthorizationReceipt>(`${getBaseUrl()}/claims/authorize`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
}

export async function completeRewardClaim(payload: CompleteClaimPayload) {
  return readJson<{
    submissionId: string;
    status: HybridSubmissionSnapshot['status'];
    arcPayoutTxHash?: `0x${string}`;
    updatedAt: string;
  }>(`${getBaseUrl()}/claims/complete`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
}

export async function syncSubmissionSnapshots(submissionIds: string[]) {
  if (submissionIds.length === 0) {
    return [] as HybridSubmissionSnapshot[];
  }

  const params = new URLSearchParams();
  params.set('ids', submissionIds.join(','));

  return readJson<{
    submissions: HybridSubmissionSnapshot[];
  }>(`${getBaseUrl()}/submissions/status?${params.toString()}`).then((response) => response.submissions);
}

export async function submitManualDecisionToOrchestrator(payload: ManualDecisionPayload) {
  return readJson<{
    submissionId: string;
    status: HybridSubmissionSnapshot['status'];
    arcPayoutTxHash?: `0x${string}`;
    updatedAt: string;
  }>(`${getBaseUrl()}/submissions/manual-decision`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
}

export function applyHybridSnapshot(submission: Submission, snapshot?: HybridSubmissionSnapshot): Submission {
  if (!snapshot) {
    return submission;
  }

  if (snapshot.status === 'paid') {
    return {
      ...submission,
      status: 'approved',
      validationStage: 'decision',
      payoutStatus: 'paid',
      payoutEta: undefined,
      rejectionReason: undefined,
      rewardUnits: submission.rewardUnits,
      rewardTokenSymbol: submission.rewardTokenSymbol,
      requiresFallbackReview: false,
      decisionSource: snapshot.decisionSource ?? submission.decisionSource ?? 'genlayer',
      reviewedByType: snapshot.reviewedByType ?? submission.reviewedByType,
      reviewedByAddress: snapshot.reviewedByAddress ?? submission.reviewedByAddress,
      reviewedAt: snapshot.finalizedAt ?? submission.reviewedAt,
      verificationReference: snapshot.jobId,
      verificationTxHash: snapshot.genlayerTxHash,
      arcPayoutTxHash: snapshot.arcPayoutTxHash,
    };
  }

  if (snapshot.status === 'finalized-approved') {
    return {
      ...submission,
      status: 'approved',
      validationStage: 'decision',
      payoutStatus: 'claimable',
      payoutEta: undefined,
      rejectionReason: undefined,
      rewardUnits: submission.rewardUnits,
      rewardTokenSymbol: submission.rewardTokenSymbol,
      requiresFallbackReview: false,
      decisionSource: snapshot.decisionSource ?? submission.decisionSource ?? 'genlayer',
      reviewedByType: snapshot.reviewedByType ?? submission.reviewedByType,
      reviewedByAddress: snapshot.reviewedByAddress ?? submission.reviewedByAddress,
      reviewedAt: snapshot.finalizedAt ?? submission.reviewedAt,
      verificationReference: snapshot.jobId,
      verificationTxHash: snapshot.genlayerTxHash,
    };
  }

  if (snapshot.status === 'finalized-rejected') {
    return {
      ...submission,
      status: 'rejected',
      validationStage: 'decision',
      payoutStatus: 'n/a',
      payoutEta: undefined,
      rejectionReason: snapshot.decisionReason ?? submission.rejectionReason ?? 'Submission rejected by GenLayer verification.',
      rewardUnits: submission.rewardUnits,
      rewardTokenSymbol: submission.rewardTokenSymbol,
      requiresFallbackReview: false,
      decisionSource: snapshot.decisionSource ?? submission.decisionSource ?? 'genlayer',
      reviewedByType: snapshot.reviewedByType ?? submission.reviewedByType,
      reviewedByAddress: snapshot.reviewedByAddress ?? submission.reviewedByAddress,
      reviewedAt: snapshot.finalizedAt ?? submission.reviewedAt,
      verificationReference: snapshot.jobId,
      verificationTxHash: snapshot.genlayerTxHash,
    };
  }

  if (snapshot.status === 'manual-review') {
    return {
      ...submission,
      status: 'pending',
      validationStage: 'ai',
      payoutStatus: 'pending',
      rejectionReason: snapshot.decisionReason ?? submission.rejectionReason,
      rewardUnits: submission.rewardUnits,
      rewardTokenSymbol: submission.rewardTokenSymbol,
      requiresFallbackReview: true,
      decisionSource: submission.decisionSource ?? 'genlayer',
      verificationReference: snapshot.jobId,
      verificationTxHash: snapshot.genlayerTxHash,
    };
  }

  return {
    ...submission,
    verificationReference: snapshot.jobId,
    verificationTxHash: snapshot.genlayerTxHash,
  };
}

export function mergePublishedQuests(localQuests: Quest[], publishedQuests: Quest[], submissions: Submission[]) {
  const byId = new Map<string, Quest>();

  for (const quest of [...localQuests, ...publishedQuests]) {
    byId.set(quest.id, quest);
  }

  return hydrateQuests([...byId.values()], submissions);
}
