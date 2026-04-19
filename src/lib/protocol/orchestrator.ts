import { appEnv } from '../env.js';
import { hydrateQuests, type Quest, type ReviewActorType, type Submission } from '../quest-arena.js';
import type { Campaign } from '../types/platform.js';
import type { ClaimAuthorizationReceipt, HybridSubmissionSnapshot } from './types.js';
import type { SignedSubmissionIntent } from './submission-intent.js';

export interface QuestVerificationSpec {
  questId: string;
  title: string;
  objective: string;
  evidenceType: Quest['taskType'];
  acceptedEvidenceInputs: Array<'url' | 'text' | 'note' | 'image' | 'transaction'>;
  urlRequired: boolean;
  supportsImageEvidence: boolean;
  supportsTransactionEvidence: boolean;
  acceptanceCriteria: string[];
  verificationGuidance: string[];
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

export interface FundingIntentPayload {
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
}

export interface PayoutIntentPayload {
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
}

export interface CompletePaymentIntentPayload {
  status: 'executing' | 'completed' | 'failed' | 'cancelled';
  amountOut?: string;
  orchestratorTxHash?: `0x${string}`;
  failureReason?: string;
}

export interface SettleQuestFundingIntentPayload {
  targetType: 'quest';
  amountOut: string;
  bridgeTxHashes: `0x${string}`[];
  quest: Quest;
}

export interface SettleCampaignFundingIntentPayload {
  targetType: 'campaign';
  amountOut: string;
  bridgeTxHashes: `0x${string}`[];
  campaign: Campaign;
}

export type SettleFundingIntentPayload =
  | SettleQuestFundingIntentPayload
  | SettleCampaignFundingIntentPayload;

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
  const trimmedTitle = quest.title.trim();
  const trimmedDescription = quest.description.trim();
  const objective = trimmedTitle && trimmedDescription && trimmedTitle !== trimmedDescription
    ? `Quest title: ${trimmedTitle}\nQuest description: ${trimmedDescription}`
    : trimmedDescription || trimmedTitle;
  const acceptanceCriteria = [
    `The submission should directly satisfy this quest objective: ${objective}`,
    quest.track ? `The quest track is ${quest.track}. Use that context when deciding whether the task evidence is relevant.` : undefined,
    `Review method is ${quest.reviewMethod}. If automated review is enabled, the verification decision should stand on the submitted evidence itself rather than waiting for manual interpretation.`,
    `The submitted evidence should match the required ${quest.taskType} format and be clearly attributable to the participant.`,
    `The quest runs from ${quest.startDate} until ${quest.endDate}. Evidence outside that window should be rejected.`,
    `The payout token for valid submissions is ${quest.rewardTokenSymbol}.`,
    'Evidence can be mixed across text, note, URL, image, and Arc transaction proof. Use whichever combination is actually present and sufficient for the task.',
    'Do not require a public URL unless the quest objective itself clearly requires one or the evidence type is explicitly URL-first.',
    'If the evidence is ambiguous, low quality, inconsistent, or insufficient to verify confidently, reject the submission.',
  ].filter((entry): entry is string => Boolean(entry));
  const verificationGuidance = [
    'Validate the quest against the real task instructions, not only against whether the participant restated every fact in the submission payload.',
    'When a transaction hash is present, inspect the onchain transaction and treat it as first-class evidence instead of a secondary note.',
    'When image URLs are present, analyze the images directly before deciding whether the quest was completed.',
  ];

  if (quest.subTasks.length > 0) {
    const subTaskSummary = quest.subTasks.map((subTask, index) => (
      `${index + 1}. ${subTask.title}: ${subTask.description || 'No extra description'} (${subTask.taskType})`
    ));
    acceptanceCriteria.push(`This quest contains ${quest.subTasks.length} sub-task(s): ${subTaskSummary.join(' | ')}`);

    if (quest.completionCondition?.type === 'complete_n') {
      acceptanceCriteria.push(`The participant only succeeds if at least ${quest.completionCondition.requiredCount ?? 1} task(s) are completed, counting the primary quest task and the configured sub-tasks together.`);
    } else {
      acceptanceCriteria.push('The participant only succeeds if all required tasks and sub-tasks are completed.');
    }
  }

  if (quest.taskType !== 'text') {
    acceptanceCriteria.push('When a public URL is submitted, the verifier should open the linked content and confirm whether it satisfies the quest instead of requiring a separate screenshot or manual transcription of facts already visible on the page.');
    verificationGuidance.push('If a public URL is present, fetch and inspect the linked page before deciding.');
  }

  if (quest.taskType === 'url') {
    acceptanceCriteria.push('For URL tasks, the linked page or post itself is the primary evidence. A plain URL submission is acceptable when the linked content can be inspected and confirmed.');
    verificationGuidance.push('Treat the linked page or post as the primary evidence artifact for URL quests.');
    verificationGuidance.push('If the URL points to an X/Twitter post and the public page exposes a view count, treat that public view count as the observable impression count unless the quest explicitly requires a different metric.');
  }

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
    title: trimmedTitle,
    objective,
    evidenceType: quest.taskType,
    acceptedEvidenceInputs: quest.taskType === 'text'
      ? ['text', 'note', 'url', 'transaction']
      : quest.taskType === 'image'
        ? ['image', 'url', 'note', 'transaction']
        : ['url', 'note', 'transaction'],
    urlRequired: quest.taskType === 'url',
    supportsImageEvidence: quest.taskType === 'image',
    supportsTransactionEvidence: true,
    acceptanceCriteria,
    verificationGuidance,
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

export async function requestFundingIntent(payload: FundingIntentPayload) {
  return readJson(`${getBaseUrl()}/funding-intents`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
}

export async function requestPayoutIntent(payload: PayoutIntentPayload) {
  return readJson(`${getBaseUrl()}/payout-intents`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
}

export async function completePaymentIntent(intentId: string, payload: CompletePaymentIntentPayload) {
  return readJson(`${getBaseUrl()}/payment-intents/${intentId}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
}

export async function getPaymentIntent(intentId: string) {
  return readJson(`${getBaseUrl()}/payment-intents/${intentId}`);
}

export async function settleFundingIntent(intentId: string, payload: SettleFundingIntentPayload) {
  return readJson<{
    intentId: string;
    status: 'completed';
    amountOut: string;
    orchestratorTxHash: `0x${string}`;
    bridgeTxHashes: `0x${string}`[];
  }>(`${getBaseUrl()}/funding-intents/${intentId}/settle`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
}

export async function reconcileFundingIntent(intentId: string) {
  return readJson<{
    intentId: string;
    status: 'completed';
    amountOut: string;
    orchestratorTxHash: `0x${string}`;
    bridgeTxHashes?: `0x${string}`[];
  }>(`${getBaseUrl()}/funding-intents/${intentId}/reconcile`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
    },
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
      validationStage: 'manual',
      payoutStatus: 'pending',
      rejectionReason: snapshot.decisionReason ?? submission.rejectionReason,
      rewardUnits: submission.rewardUnits,
      rewardTokenSymbol: submission.rewardTokenSymbol,
      requiresFallbackReview: true,
      decisionSource: snapshot.decisionSource ?? submission.decisionSource ?? 'manual-review',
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
