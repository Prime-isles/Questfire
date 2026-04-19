import { parseUnits } from 'viem';
import { appEnv } from '@/lib/env';
import type { Quest, QuestArenaState, Submission } from '@/lib/quest-arena';
import { hydrateQuests, normalizeSubmissionEvidence, normalizeTaskType } from '@/lib/quest-arena';

const LEGACY_DEMO_QUEST_IDS = new Set(['q1', 'q2', 'q3', 'q4', 'q5']);
const LEGACY_DEMO_SUBMISSION_IDS = new Set(['s1', 's2', 's3', 's4', 's5']);

export function createInitialQuestArenaState(): QuestArenaState {
  return {
    quests: [],
    campaigns: [],
    submissions: [],
    pendingFundingQuestId: null,
    pendingFundingCampaignId: null,
    fallbackModeEnabled: false,
  };
}

export function stripHybridRuntimeState(state: QuestArenaState): QuestArenaState {
  const quests = state.quests.filter((quest) => !quest.fundedAt && !quest.arcFundingTxHash);
  const liveQuestIds = new Set(quests.map((quest) => quest.id));
  const submissions = state.submissions.filter((submission) => (
    !submission.verificationReference
    && !submission.verificationTxHash
    && liveQuestIds.has(submission.questId)
  ));

  return {
    quests: hydrateQuests(quests, submissions),
    campaigns: state.campaigns ?? [],
    submissions,
    pendingFundingQuestId: state.pendingFundingQuestId && liveQuestIds.has(state.pendingFundingQuestId)
      ? state.pendingFundingQuestId
      : null,
    pendingFundingCampaignId: state.pendingFundingCampaignId ?? null,
    fallbackModeEnabled: state.fallbackModeEnabled ?? false,
  };
}

function migrateQuest(quest: Quest | Record<string, unknown>) {
  const rewardTokenDecimals = Number(quest.rewardTokenDecimals ?? appEnv.arc.usdcDecimals);
  const rewardPerSubmission = Number(quest.rewardPerSubmission ?? 0);
  const totalBudget = Number(quest.totalBudget ?? 0);
  const rewardPerSubmissionUnits = String(
    quest.rewardPerSubmissionUnits ?? parseUnits(String(rewardPerSubmission), rewardTokenDecimals),
  );
  const totalBudgetUnits = String(
    quest.totalBudgetUnits ?? parseUnits(String(totalBudget), rewardTokenDecimals),
  );
  const platformFeeAmount = Number(quest.platformFeeAmount ?? Number((totalBudget * 0.02).toFixed(Math.min(rewardTokenDecimals, 6))));
  const platformFeeAmountUnits = String(
    quest.platformFeeAmountUnits ?? parseUnits(String(platformFeeAmount), rewardTokenDecimals),
  );
  const payoutTotal = Number(quest.payoutTotal ?? 0);
  const payoutTotalUnits = String(
    quest.payoutTotalUnits ?? parseUnits(String(payoutTotal), rewardTokenDecimals),
  );
  const budgetRemaining = Number(quest.budgetRemaining ?? totalBudget);
  const budgetRemainingUnits = String(
    quest.budgetRemainingUnits ?? parseUnits(String(budgetRemaining), rewardTokenDecimals),
  );

  return {
    ...quest,
    ownerIdentityId: String(quest.ownerIdentityId ?? ''),
    spaceId: typeof quest.spaceId === 'string' && quest.spaceId.length > 0 ? quest.spaceId : undefined,
    campaignId: typeof quest.campaignId === 'string' && quest.campaignId.length > 0 ? quest.campaignId : undefined,
    taskType: normalizeTaskType(String(quest.taskType ?? 'text')),
    reviewMethod: (quest.reviewMethod ?? 'manual') as Quest['reviewMethod'],
    track: typeof quest.track === 'string' ? quest.track as Quest['track'] : undefined,
    subTasks: Array.isArray(quest.subTasks) ? quest.subTasks as Quest['subTasks'] : [],
    completionCondition: typeof quest.completionCondition === 'object' && quest.completionCondition
      ? quest.completionCondition as Quest['completionCondition']
      : undefined,
    rewardTokenSymbol: (quest.rewardTokenSymbol ?? 'USDC') as Quest['rewardTokenSymbol'],
    rewardTokenAddress: (quest.rewardTokenAddress ?? appEnv.arc.usdcAddress) as `0x${string}`,
    rewardTokenDecimals,
    rewardPerSubmission,
    rewardPerSubmissionUnits,
    maxAttemptsPerParticipant: Number(quest.maxAttemptsPerParticipant ?? 1),
    textMinimumWords: typeof quest.textMinimumWords === 'number' ? quest.textMinimumWords : undefined,
    textMaximumWords: typeof quest.textMaximumWords === 'number' ? quest.textMaximumWords : undefined,
    totalBudget,
    totalBudgetUnits,
    budgetRemaining,
    budgetRemainingUnits,
    payoutTotal,
    payoutTotalUnits,
    status: (quest.status ?? 'draft') as Quest['status'],
    platformFeeAmount,
    platformFeeAmountUnits,
  } as Quest;
}

function migrateSubmission(submission: Submission | Record<string, unknown>, questsById: Map<string, Quest>) {
  const raw = submission as Record<string, unknown>;
  const quest = questsById.get(String(raw.questId));
  const reward = Number(raw.reward ?? quest?.rewardPerSubmission ?? 0);
  const rewardTokenDecimals = quest?.rewardTokenDecimals ?? appEnv.arc.usdcDecimals;
  const legacyType = normalizeTaskType(String(raw.evidenceType ?? raw.proofType ?? quest?.taskType ?? 'text'));
  const evidence = normalizeSubmissionEvidence(
    legacyType,
    typeof raw.evidence === 'object' && raw.evidence
      ? raw.evidence as Submission['evidence']
      : {
          type: legacyType,
          url: typeof raw.proofUrl === 'string' ? raw.proofUrl : undefined,
          text: typeof raw.proofText === 'string' ? raw.proofText : undefined,
        },
  );

  return {
    ...raw,
    evidenceType: legacyType,
    evidence,
    reward,
    rewardUnits: String(
      raw.rewardUnits ?? parseUnits(String(reward), rewardTokenDecimals),
    ),
    rewardTokenSymbol: (raw.rewardTokenSymbol ?? quest?.rewardTokenSymbol ?? 'USDC') as Submission['rewardTokenSymbol'],
  } as Submission;
}

export function stripLegacyDemoData(state: QuestArenaState): QuestArenaState {
  const quests = state.quests
    .filter((quest) => !LEGACY_DEMO_QUEST_IDS.has(quest.id))
    .map((quest) => migrateQuest(quest));
  const questsById = new Map(quests.map((quest) => [quest.id, quest]));
  const liveQuestIds = new Set(quests.map((quest) => quest.id));
  const submissions = state.submissions
    .filter((submission) => !LEGACY_DEMO_SUBMISSION_IDS.has(submission.id) && liveQuestIds.has(submission.questId))
    .map((submission) => migrateSubmission(submission, questsById));

  return {
    quests: hydrateQuests(quests, submissions),
    campaigns: state.campaigns ?? [],
    submissions,
    pendingFundingQuestId: state.pendingFundingQuestId && liveQuestIds.has(state.pendingFundingQuestId)
      ? state.pendingFundingQuestId
      : null,
    pendingFundingCampaignId: state.pendingFundingCampaignId ?? null,
    fallbackModeEnabled: state.fallbackModeEnabled ?? false,
  };
}
