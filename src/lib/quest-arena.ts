import { formatUnits, parseUnits } from 'viem';
import {
  createCampaignId,
  type Campaign,
  type QuestCondition,
  type QuestTrack,
  type ReviewMethod,
  type SubQuest,
} from './types/platform';

export type TaskType = 'image' | 'video' | 'text' | 'url';
export type StableTokenSymbol = 'USDC' | 'EURC';
export type SubmissionStatus = 'pending' | 'approved' | 'rejected';
export type ValidationStage = 'deterministic' | 'ai' | 'decision';
export type PayoutStatus = 'pending' | 'claimable' | 'processing' | 'paid' | 'n/a';
export type ReviewActorType = 'automation' | 'client' | 'operator';
export type DecisionSource = 'deterministic' | 'genlayer' | 'client-fallback' | 'operator-fallback';
export type QuestStatus = 'draft' | 'pending_approval' | 'scheduled' | 'active' | 'completed' | 'terminated';

export interface SubmissionEvidence {
  type: TaskType;
  url?: string;
  text?: string;
  note?: string;
  imageUrls?: string[];
  transactionHash?: string;
  chainId?: number;
}

export interface Quest {
  id: string;
  ownerIdentityId: string;
  spaceId?: string;
  campaignId?: string;
  title: string;
  description: string;
  taskType: TaskType;
  track?: QuestTrack;
  reviewMethod: ReviewMethod;
  subTasks: SubQuest[];
  completionCondition?: QuestCondition;
  rewardTokenSymbol: StableTokenSymbol;
  rewardTokenAddress: `0x${string}`;
  rewardTokenDecimals: number;
  rewardPerSubmission: number;
  rewardPerSubmissionUnits: string;
  maxParticipants: number;
  maxAttemptsPerParticipant: number;
  textMinimumWords?: number;
  textMaximumWords?: number;
  currentParticipants: number;
  startDate: string;
  endDate: string;
  totalBudget: number;
  totalBudgetUnits: string;
  budgetRemaining: number;
  budgetRemainingUnits: string;
  submissionCount: number;
  approvalRate: number;
  payoutTotal: number;
  payoutTotalUnits: string;
  status: QuestStatus;
  clientAddress: string;
  createdAt: string;
  fundedAt?: string;
  arcFundingTxHash?: `0x${string}` | '';
  platformFeeBps: number;
  platformFeeAmount: number;
  platformFeeAmountUnits: string;
}

export interface Submission {
  id: string;
  questId: string;
  questTitle: string;
  participantAddress: string;
  evidenceType: TaskType;
  evidence: SubmissionEvidence;
  status: SubmissionStatus;
  rejectionReason?: string;
  payoutStatus: PayoutStatus;
  payoutEta?: string;
  validationStage: ValidationStage;
  submittedAt: string;
  reward: number;
  rewardUnits: string;
  rewardTokenSymbol: StableTokenSymbol;
  requiresFallbackReview?: boolean;
  decisionSource?: DecisionSource;
  reviewedByType?: ReviewActorType;
  reviewedByAddress?: string;
  reviewedAt?: string;
  verificationReference?: string;
  verificationTxHash?: `0x${string}` | '';
  arcPayoutTxHash?: `0x${string}` | '';
}

export interface AdminStats {
  totalQuests: number;
  activeQuests: number;
  totalSubmissions: number;
  approvalRate: number;
  totalPaidOut: number;
  pendingReview: number;
}

export interface QuestDraftInput {
  ownerIdentityId: string;
  spaceId?: string;
  campaignId?: string;
  title: string;
  description: string;
  taskType: TaskType;
  track?: QuestTrack;
  reviewMethod: ReviewMethod;
  subTasks: SubQuest[];
  completionCondition?: QuestCondition;
  rewardTokenSymbol: StableTokenSymbol;
  rewardTokenAddress: `0x${string}`;
  rewardTokenDecimals: number;
  rewardPerSubmission: string;
  maxParticipants: number;
  maxAttemptsPerParticipant: number;
  textMinimumWords?: number;
  textMaximumWords?: number;
  startDate: string;
  endDate: string;
  totalBudget: string;
}

interface ExistingDraftQuestOptions {
  id: string;
  createdAt: string;
}

export interface CampaignDraftInput {
  ownerIdentityId: string;
  spaceId: string;
  name: string;
  description: string;
  logoUrl: string;
  rewardTokenSymbol: StableTokenSymbol;
  rewardTokenAddress: `0x${string}`;
  rewardTokenDecimals: number;
  totalBudget: string;
  startDate: string;
  endDate: string;
}

interface ExistingDraftCampaignOptions {
  id: string;
  createdAt: string;
  fundedAt?: string;
}

export interface SubmissionInput {
  questId: string;
  participantAddress: string;
  evidence: SubmissionEvidence;
}

export interface QuestArenaState {
  quests: Quest[];
  campaigns: Campaign[];
  submissions: Submission[];
  pendingFundingQuestId: string | null;
  pendingFundingCampaignId: string | null;
  fallbackModeEnabled: boolean;
}

interface SubmissionAssessment {
  status: SubmissionStatus;
  validationStage: ValidationStage;
  rejectionReason?: string;
  payoutStatus: PayoutStatus;
  payoutEta?: string;
}

export const DEFAULT_CLIENT_ADDRESS = '0x1234...abcd';
export const DEFAULT_PARTICIPANT_ADDRESS = '0xabcd...1234';
export const PLATFORM_FEE_BPS = 200;

function clampTokenDecimals(decimals: number) {
  return Math.max(0, Math.min(decimals, 6));
}

function formatTokenNumber(units: string, decimals: number) {
  return Number(formatUnits(BigInt(units), decimals));
}

function roundDisplayAmount(value: number, decimals: number) {
  return Number(value.toFixed(clampTokenDecimals(decimals)));
}

function toDateString(value: string) {
  return new Date(value).toLocaleString();
}

function addDays(dateIso: string, days: number) {
  const date = new Date(dateIso);
  date.setDate(date.getDate() + days);
  return date.toISOString();
}

function parseRequiredDate(value: string, label: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`${label} is invalid.`);
  }

  return date;
}

function assertValidScheduleWindow(startDate: string, endDate: string, nowIso: string, label: 'Quest' | 'Campaign') {
  const now = parseRequiredDate(nowIso, 'Current time');
  const startAt = parseRequiredDate(startDate, `${label} start date`);
  const endAt = parseRequiredDate(endDate, `${label} end date`);

  if (endAt <= startAt) {
    throw new Error(`${label} end date must be after the start date.`);
  }

  if (endAt <= now) {
    throw new Error(`${label} end date must be in the future before funding.`);
  }
}

function getWordCount(text?: string) {
  return text?.trim().split(/\s+/).filter(Boolean).length ?? 0;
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

export function normalizeTaskType(taskType: string): TaskType {
  if (taskType === 'photo' || taskType === 'screenshot') {
    return 'image';
  }

  if (taskType === 'video') {
    return 'url';
  }

  if (taskType === 'image' || taskType === 'text' || taskType === 'url') {
    return taskType;
  }

  return 'text';
}

export function normalizeSubmissionEvidence(taskType: TaskType, evidence: SubmissionEvidence): SubmissionEvidence {
  const normalizedImageUrls = Array.from(new Set(
    (evidence.imageUrls ?? [])
      .map((value) => value.trim())
      .filter(Boolean),
  ));
  const normalizedType = normalizeTaskType(evidence.type);
  const normalized = {
    type: normalizedType,
    url: evidence.url?.trim() || undefined,
    text: evidence.text?.trim() || undefined,
    note: evidence.note?.trim() || undefined,
    imageUrls: normalizedImageUrls.length > 0 ? normalizedImageUrls : undefined,
    transactionHash: evidence.transactionHash?.trim() || undefined,
    chainId: typeof evidence.chainId === 'number' && Number.isFinite(evidence.chainId)
      ? evidence.chainId
      : undefined,
  } satisfies SubmissionEvidence;

  if (taskType === 'text') {
    return {
      type: 'text',
      text: normalized.text,
      note: normalized.note,
      url: normalized.url,
      transactionHash: normalized.transactionHash,
      chainId: normalized.chainId,
    };
  }

  if (taskType === 'image') {
    const imageUrls = normalized.imageUrls ?? (normalized.url ? [normalized.url] : undefined);
    return {
      type: 'image',
      url: normalized.url,
      imageUrls,
      note: normalized.note,
      text: normalized.text,
      transactionHash: normalized.transactionHash,
      chainId: normalized.chainId,
    };
  }

  return {
    type: taskType,
    url: normalized.url,
    text: normalized.text,
    note: normalized.note,
    imageUrls: normalized.imageUrls,
    transactionHash: normalized.transactionHash,
    chainId: normalized.chainId,
  };
}

export function serializeSubmissionEvidence(evidence: SubmissionEvidence) {
  const normalized = normalizeSubmissionEvidence(normalizeTaskType(evidence.type), evidence);
  return JSON.stringify({
    type: normalized.type,
    url: normalized.url,
    text: normalized.text,
    note: normalized.note,
    image_urls: normalized.imageUrls,
    transaction_hash: normalized.transactionHash,
    chain_id: normalized.chainId,
  });
}

export function parseSubmissionEvidencePayload(payloadJson: string): SubmissionEvidence {
  const parsed = JSON.parse(payloadJson) as SubmissionEvidence & {
    image_urls?: string[];
    transaction_hash?: string;
    chain_id?: number;
  };
  return normalizeSubmissionEvidence(normalizeTaskType(parsed.type), {
    ...parsed,
    imageUrls: parsed.imageUrls ?? parsed.image_urls,
    transactionHash: parsed.transactionHash ?? parsed.transaction_hash,
    chainId: parsed.chainId ?? parsed.chain_id,
  });
}

export function describeSubmissionEvidence(evidence: SubmissionEvidence) {
  const shorten = (value: string) => value.length > 96 ? `${value.slice(0, 93)}...` : value;

  if (evidence.type === 'text') {
    return evidence.text ? shorten(evidence.text) : 'Text submission';
  }

  if (evidence.transactionHash) {
    return shorten(evidence.transactionHash);
  }

  if (evidence.imageUrls?.length) {
    return shorten(evidence.imageUrls[0]);
  }

  return evidence.url ? shorten(evidence.url) : `${evidence.type} evidence`;
}

function computePlatformFeeUnits(totalBudgetUnits: string) {
  return ((BigInt(totalBudgetUnits) * BigInt(PLATFORM_FEE_BPS)) / 10_000n).toString();
}

function getQuestParticipantCount(questId: string, submissions: Submission[]) {
  return new Set(
    submissions
      .filter((submission) => submission.questId === questId && submission.status !== 'rejected')
      .map((submission) => submission.participantAddress),
  ).size;
}

function normalizeQuestStatus(quest: Quest, submissions: Submission[]) {
  if (quest.status === 'terminated') {
    return quest.status;
  }

  if (quest.status === 'pending_approval') {
    return quest.status;
  }

  if (!quest.fundedAt || quest.status === 'draft') {
    return 'draft' as const;
  }

  const now = new Date();
  const startAt = new Date(quest.startDate);
  const endAt = new Date(quest.endDate);
  const participantCount = getQuestParticipantCount(quest.id, submissions);
  const approvedRewardUnits = submissions
    .filter((submission) => submission.questId === quest.id && submission.status === 'approved')
    .reduce((sum, submission) => sum + BigInt(submission.rewardUnits), 0n);
  const budgetRemainingUnits = BigInt(quest.totalBudgetUnits) - approvedRewardUnits;

  const questSubs = submissions.filter((s) => s.questId === quest.id);
  const hasPendingSubmissions = questSubs.some((s) => s.status === 'pending');
  const allRewardsClaimed = questSubs
    .filter((s) => s.status === 'approved')
    .every((s) => s.payoutStatus === 'paid');

  if (endAt <= now || participantCount >= quest.maxParticipants || budgetRemainingUnits < BigInt(quest.rewardPerSubmissionUnits)) {
    // Don't mark as completed if there are pending submissions or unclaimed rewards
    if (hasPendingSubmissions || (!allRewardsClaimed && questSubs.some((s) => s.status === 'approved'))) {
      return 'active' as const;
    }
    return 'completed' as const;
  }

  if (startAt > now) {
    return 'scheduled' as const;
  }

  return 'active' as const;
}

function buildQuestAmountSnapshot(quest: Quest, submissions: Submission[]) {
  const relevant = submissions.filter((submission) => submission.questId === quest.id);
  const approved = relevant.filter((submission) => submission.status === 'approved');
  const payoutTotalUnits = approved.reduce((sum, submission) => sum + BigInt(submission.rewardUnits), 0n);
  const budgetRemainingUnits = BigInt(quest.totalBudgetUnits) - payoutTotalUnits;

  return {
    currentParticipants: getQuestParticipantCount(quest.id, submissions),
    submissionCount: relevant.length,
    approvalRate: relevant.length > 0 ? Math.round((approved.length / relevant.length) * 100) : 0,
    payoutTotalUnits: payoutTotalUnits.toString(),
    payoutTotal: roundDisplayAmount(formatTokenNumber(payoutTotalUnits.toString(), quest.rewardTokenDecimals), quest.rewardTokenDecimals),
    budgetRemainingUnits: budgetRemainingUnits > 0n ? budgetRemainingUnits.toString() : '0',
    budgetRemaining: roundDisplayAmount(
      formatTokenNumber(budgetRemainingUnits > 0n ? budgetRemainingUnits.toString() : '0', quest.rewardTokenDecimals),
      quest.rewardTokenDecimals,
    ),
  };
}

export function calculatePlatformFee(totalBudget: number, decimals = 6) {
  return roundDisplayAmount((totalBudget * PLATFORM_FEE_BPS) / 10_000, decimals);
}

export function calculateFundingTotal(totalBudget: number, decimals = 6) {
  return roundDisplayAmount(totalBudget + calculatePlatformFee(totalBudget, decimals), decimals);
}

export function resolveActorAddress(address: string | null | undefined, fallback: string) {
  return address ?? fallback;
}

export function createQuestId() {
  return `quest_${Math.random().toString(36).slice(2, 10)}`;
}

export function createSubmissionId() {
  return `sub_${Math.random().toString(36).slice(2, 10)}`;
}

export function getAttemptSummary(quest: Quest, submissions: Submission[], participantAddress: string) {
  const participantSubmissions = submissions.filter((submission) => (
    submission.questId === quest.id && submission.participantAddress === participantAddress
  ));
  const rejectedAttempts = participantSubmissions.filter((submission) => submission.status === 'rejected').length;
  const activeAttempt = participantSubmissions.find((submission) => submission.status === 'approved' || submission.status === 'pending');

  return {
    usedAttempts: rejectedAttempts,
    remainingAttempts: Math.max(quest.maxAttemptsPerParticipant - rejectedAttempts, 0),
    hasBlockingSubmission: Boolean(activeAttempt),
  };
}

export function deriveQuestMetrics(quest: Quest, submissions: Submission[]): Quest {
  const amountSnapshot = buildQuestAmountSnapshot(quest, submissions);

  return {
    ...quest,
    ...amountSnapshot,
    status: normalizeQuestStatus(
      {
        ...quest,
        ...amountSnapshot,
      },
      submissions,
    ),
  };
}

export function hydrateQuests(quests: Quest[], submissions: Submission[]) {
  return quests.map((quest) => deriveQuestMetrics(quest, submissions));
}

export function buildAdminStats(quests: Quest[], submissions: Submission[]): AdminStats {
  const approved = submissions.filter((submission) => submission.status === 'approved');
  const pending = submissions.filter((submission) => submission.status === 'pending');

  return {
    totalQuests: quests.length,
    activeQuests: quests.filter((quest) => quest.status === 'active').length,
    totalSubmissions: submissions.length,
    approvalRate: submissions.length > 0 ? Math.round((approved.length / submissions.length) * 100) : 0,
    totalPaidOut: approved.reduce((sum, submission) => sum + submission.reward, 0),
    pendingReview: pending.length,
  };
}

function buildQuestFromDraft(
  input: QuestDraftInput,
  clientAddress: string,
  nowIso: string,
  existing?: ExistingDraftQuestOptions,
): Quest {
  assertValidScheduleWindow(input.startDate, input.endDate, nowIso, 'Quest');

  const rewardPerSubmissionUnits = parseUnits(input.rewardPerSubmission, input.rewardTokenDecimals).toString();
  const totalBudgetUnits = parseUnits(input.totalBudget, input.rewardTokenDecimals).toString();
  const platformFeeAmountUnits = computePlatformFeeUnits(totalBudgetUnits);
  const rewardPerSubmission = roundDisplayAmount(
    formatTokenNumber(rewardPerSubmissionUnits, input.rewardTokenDecimals),
    input.rewardTokenDecimals,
  );
  const totalBudget = roundDisplayAmount(
    formatTokenNumber(totalBudgetUnits, input.rewardTokenDecimals),
    input.rewardTokenDecimals,
  );
  const platformFeeAmount = roundDisplayAmount(
    formatTokenNumber(platformFeeAmountUnits, input.rewardTokenDecimals),
    input.rewardTokenDecimals,
  );

  const normalizedSubTasks = input.subTasks.map((subTask) => {
    const normalizedTaskType = normalizeTaskType(subTask.taskType);

    return {
      id: subTask.id,
      title: subTask.title.trim(),
      description: subTask.description.trim(),
      taskType: normalizedTaskType === 'image' || normalizedTaskType === 'text' ? normalizedTaskType : 'url',
    } satisfies SubQuest;
  });

  return {
    id: existing?.id ?? createQuestId(),
    ownerIdentityId: input.ownerIdentityId,
    spaceId: input.spaceId,
    campaignId: input.campaignId,
    title: input.title.trim(),
    description: input.description.trim(),
    taskType: normalizeTaskType(input.taskType),
    track: input.track,
    reviewMethod: input.reviewMethod,
    subTasks: normalizedSubTasks,
    completionCondition: input.completionCondition,
    rewardTokenSymbol: input.rewardTokenSymbol,
    rewardTokenAddress: input.rewardTokenAddress,
    rewardTokenDecimals: input.rewardTokenDecimals,
    rewardPerSubmission,
    rewardPerSubmissionUnits,
    maxParticipants: input.maxParticipants,
    maxAttemptsPerParticipant: Math.max(1, input.maxAttemptsPerParticipant),
    textMinimumWords: input.taskType === 'text' ? Math.max(0, input.textMinimumWords ?? 0) : undefined,
    textMaximumWords: input.taskType === 'text' && input.textMaximumWords ? Math.max(input.textMaximumWords, input.textMinimumWords ?? 0) : undefined,
    currentParticipants: 0,
    startDate: input.startDate,
    endDate: input.endDate,
    totalBudget,
    totalBudgetUnits,
    budgetRemaining: totalBudget,
    budgetRemainingUnits: totalBudgetUnits,
    submissionCount: 0,
    approvalRate: 0,
    payoutTotal: 0,
    payoutTotalUnits: '0',
    status: 'draft',
    clientAddress,
    createdAt: existing?.createdAt ?? nowIso,
    platformFeeBps: PLATFORM_FEE_BPS,
    platformFeeAmount,
    platformFeeAmountUnits,
  };
}

export function createQuestFromDraft(input: QuestDraftInput, clientAddress: string, nowIso: string): Quest {
  return buildQuestFromDraft(input, clientAddress, nowIso);
}

export function updateQuestDraftFromInput(existingQuest: Quest, input: QuestDraftInput, clientAddress: string, nowIso: string): Quest {
  if (existingQuest.status !== 'draft') {
    throw new Error('Only draft quests can be edited.');
  }

  return buildQuestFromDraft(input, clientAddress, nowIso, {
    id: existingQuest.id,
    createdAt: existingQuest.createdAt,
  });
}

function buildCampaignFromDraft(
  input: CampaignDraftInput,
  nowIso: string,
  existing?: ExistingDraftCampaignOptions,
): Campaign {
  assertValidScheduleWindow(input.startDate, input.endDate, nowIso, 'Campaign');

  const totalBudgetUnits = parseUnits(input.totalBudget, input.rewardTokenDecimals).toString();
  const totalBudget = roundDisplayAmount(
    formatTokenNumber(totalBudgetUnits, input.rewardTokenDecimals),
    input.rewardTokenDecimals,
  );

  return {
    id: existing?.id ?? createCampaignId(),
    name: input.name.trim(),
    description: input.description.trim(),
    logoUrl: input.logoUrl.trim(),
    rewardTokenSymbol: input.rewardTokenSymbol,
    rewardTokenAddress: input.rewardTokenAddress,
    rewardTokenDecimals: input.rewardTokenDecimals,
    totalBudget,
    totalBudgetUnits,
    budgetRemaining: totalBudget,
    startDate: input.startDate,
    endDate: input.endDate,
    spaceId: input.spaceId,
    ownerIdentityId: input.ownerIdentityId,
    createdAt: existing?.createdAt ?? nowIso,
    fundedAt: existing?.fundedAt,
    status: existing?.fundedAt ? 'active' : 'draft',
  };
}

export function createCampaignFromDraft(input: CampaignDraftInput, nowIso: string): Campaign {
  return buildCampaignFromDraft(input, nowIso);
}

export function updateCampaignDraftFromInput(existingCampaign: Campaign, input: CampaignDraftInput, nowIso: string): Campaign {
  if (existingCampaign.status !== 'draft') {
    throw new Error('Only draft campaigns can be edited.');
  }

  return buildCampaignFromDraft(input, nowIso, {
    id: existingCampaign.id,
    createdAt: existingCampaign.createdAt,
    fundedAt: existingCampaign.fundedAt,
  });
}

export function assertQuestFundingWindow(quest: Quest, nowIso: string) {
  assertValidScheduleWindow(quest.startDate, quest.endDate, nowIso, 'Quest');
}

export function assertCampaignFundingWindow(campaign: Campaign, nowIso: string) {
  assertValidScheduleWindow(campaign.startDate, campaign.endDate, nowIso, 'Campaign');
}

export function validateSubmission(quest: Quest, payload: SubmissionInput, existingSubmissions: Submission[], nowIso: string): SubmissionAssessment {
  const relevant = existingSubmissions.filter((submission) => submission.questId === quest.id);
  const attempts = getAttemptSummary(quest, existingSubmissions, payload.participantAddress);
  const evidence = normalizeSubmissionEvidence(quest.taskType, payload.evidence);
  const hasValidUrl = isHttpUrl(evidence.url);
  const imageUrls = evidence.imageUrls ?? [];
  const validImageUrls = imageUrls.filter((value) => isHttpUrl(value));
  const hasTransactionHash = isTransactionHash(evidence.transactionHash);
  const now = new Date(nowIso);
  const startAt = new Date(quest.startDate);
  const endAt = new Date(quest.endDate);

  if (!quest.fundedAt || quest.status === 'draft') {
    return {
      status: 'rejected' as const,
      validationStage: 'deterministic' as const,
      rejectionReason: 'Quest has not been funded on Arc yet.',
      payoutStatus: 'n/a' as const,
    };
  }

  if (quest.status === 'pending_approval') {
    return {
      status: 'rejected' as const,
      validationStage: 'deterministic' as const,
      rejectionReason: 'Quest approval is still pending. Try again once verification setup completes.',
      payoutStatus: 'n/a' as const,
    };
  }

  if (quest.status === 'terminated') {
    return {
      status: 'rejected' as const,
      validationStage: 'deterministic' as const,
      rejectionReason: 'Quest has been terminated.',
      payoutStatus: 'n/a' as const,
    };
  }

  if (now < startAt) {
    return {
      status: 'rejected' as const,
      validationStage: 'deterministic' as const,
      rejectionReason: `Quest has not started yet. It opens at ${toDateString(quest.startDate)}.`,
      payoutStatus: 'n/a' as const,
    };
  }

  if (now >= endAt || quest.status === 'completed') {
    return {
      status: 'rejected' as const,
      validationStage: 'deterministic' as const,
      rejectionReason: `Quest deadline passed at ${toDateString(quest.endDate)}.`,
      payoutStatus: 'n/a' as const,
    };
  }

  if (attempts.hasBlockingSubmission) {
    return {
      status: 'rejected' as const,
      validationStage: 'deterministic' as const,
      rejectionReason: 'Participant already has an active or approved submission for this quest.',
      payoutStatus: 'n/a' as const,
    };
  }

  if (attempts.remainingAttempts <= 0) {
    return {
      status: 'rejected' as const,
      validationStage: 'deterministic' as const,
      rejectionReason: `Maximum retry count reached for this quest. Allowed attempts: ${quest.maxAttemptsPerParticipant}.`,
      payoutStatus: 'n/a' as const,
    };
  }

  const participantCount = getQuestParticipantCount(quest.id, existingSubmissions);
  if (participantCount >= quest.maxParticipants) {
    return {
      status: 'rejected' as const,
      validationStage: 'deterministic' as const,
      rejectionReason: 'Quest capacity has been reached.',
      payoutStatus: 'n/a' as const,
    };
  }

  const approvedRewardUnits = relevant
    .filter((submission) => submission.status === 'approved')
    .reduce((sum, submission) => sum + BigInt(submission.rewardUnits), 0n);

  if (approvedRewardUnits + BigInt(quest.rewardPerSubmissionUnits) > BigInt(quest.totalBudgetUnits)) {
    return {
      status: 'rejected' as const,
      validationStage: 'deterministic' as const,
      rejectionReason: 'Quest budget is exhausted.',
      payoutStatus: 'n/a' as const,
    };
  }

  if (quest.taskType === 'text') {
    if (!evidence.text) {
      return {
        status: 'rejected' as const,
        validationStage: 'deterministic' as const,
        rejectionReason: 'Text is required.',
        payoutStatus: 'n/a' as const,
      };
    }

    const wordCount = getWordCount(evidence.text);
    if (wordCount < (quest.textMinimumWords ?? 0)) {
      return {
        status: 'rejected' as const,
        validationStage: 'deterministic' as const,
        rejectionReason: `Submission is too short. Minimum word count is ${quest.textMinimumWords ?? 0}.`,
        payoutStatus: 'n/a' as const,
      };
    }

    if (quest.textMaximumWords && wordCount > quest.textMaximumWords) {
      return {
        status: 'rejected' as const,
        validationStage: 'deterministic' as const,
        rejectionReason: `Submission is too long. Maximum word count is ${quest.textMaximumWords}.`,
        payoutStatus: 'n/a' as const,
      };
    }
  }

  if (quest.taskType === 'image' && !hasValidUrl && validImageUrls.length === 0 && !hasTransactionHash) {
    return {
      status: 'rejected' as const,
      validationStage: 'deterministic' as const,
      rejectionReason: 'Provide at least one public image URL, a public proof URL, or a valid Arc transaction hash.',
      payoutStatus: 'n/a' as const,
    };
  }

  if (quest.taskType === 'url' && !hasValidUrl && !hasTransactionHash) {
    return {
      status: 'rejected' as const,
      validationStage: 'deterministic' as const,
      rejectionReason: 'Provide a public URL or a valid Arc transaction hash.',
      payoutStatus: 'n/a' as const,
    };
  }

  if (quest.taskType === 'url' && evidence.url && !hasValidUrl) {
    return {
      status: 'rejected' as const,
      validationStage: 'deterministic' as const,
      rejectionReason: 'Evidence URL must start with http:// or https://.',
      payoutStatus: 'n/a' as const,
    };
  }

  if (quest.taskType === 'image' && imageUrls.length > 0 && validImageUrls.length !== imageUrls.length) {
    return {
      status: 'rejected' as const,
      validationStage: 'deterministic' as const,
      rejectionReason: 'Every image URL must start with http:// or https://.',
      payoutStatus: 'n/a' as const,
    };
  }

  if (evidence.transactionHash && !hasTransactionHash) {
    return {
      status: 'rejected' as const,
      validationStage: 'deterministic' as const,
      rejectionReason: 'Transaction hash must be a valid 0x-prefixed 32-byte hash.',
      payoutStatus: 'n/a' as const,
    };
  }

  return {
    status: 'pending' as const,
    validationStage: 'ai' as const,
    payoutStatus: 'pending' as const,
  };
}

export function createSubmissionRecord(quest: Quest, payload: SubmissionInput, existingSubmissions: Submission[], nowIso: string): Submission {
  const assessment = validateSubmission(quest, payload, existingSubmissions, nowIso);
  const evidence = normalizeSubmissionEvidence(quest.taskType, payload.evidence);

  return {
    id: createSubmissionId(),
    questId: quest.id,
    questTitle: quest.title,
    participantAddress: payload.participantAddress,
    evidenceType: quest.taskType,
    evidence,
    status: assessment.status,
    rejectionReason: assessment.rejectionReason,
    payoutStatus: assessment.payoutStatus,
    payoutEta: assessment.payoutEta,
    validationStage: assessment.validationStage,
    submittedAt: nowIso,
    reward: quest.rewardPerSubmission,
    rewardUnits: quest.rewardPerSubmissionUnits,
    rewardTokenSymbol: quest.rewardTokenSymbol,
    requiresFallbackReview: false,
    decisionSource: assessment.validationStage === 'deterministic' ? 'deterministic' : 'genlayer',
    reviewedByType: assessment.status === 'pending' ? undefined : 'automation',
    reviewedAt: assessment.status === 'pending' ? undefined : nowIso,
  };
}

export function applySubmissionDecision(
  submission: Submission,
  decision: 'approved' | 'rejected',
  nowIso: string,
  review: {
    actorType: ReviewActorType;
    actorAddress?: string;
  } = {
    actorType: 'operator',
  },
): Submission {
  const decisionSource = review.actorType === 'client' ? 'client-fallback' : 'operator-fallback';

  if (decision === 'approved') {
    return {
      ...submission,
      status: 'approved',
      validationStage: 'decision',
      rejectionReason: undefined,
      payoutStatus: 'claimable',
      payoutEta: undefined,
      requiresFallbackReview: false,
      decisionSource,
      reviewedByType: review.actorType,
      reviewedByAddress: review.actorAddress,
      reviewedAt: nowIso,
    };
  }

  return {
    ...submission,
    status: 'rejected',
    validationStage: 'decision',
    payoutStatus: 'n/a',
    payoutEta: undefined,
    requiresFallbackReview: false,
    decisionSource,
    reviewedByType: review.actorType,
    reviewedByAddress: review.actorAddress,
    reviewedAt: nowIso,
    rejectionReason: submission.rejectionReason ?? 'Submission failed automated review and was rejected by an operator.',
  };
}
