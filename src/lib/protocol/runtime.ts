import { appEnv, isHybridRuntimeConfigured, type QuestArenaRuntimeMode } from '../env.js';
import {
  applySubmissionDecision,
  createCampaignFromDraft,
  createQuestFromDraft,
  createSubmissionId,
  createSubmissionRecord,
  hydrateQuests,
  normalizeSubmissionEvidence,
  type CampaignDraftInput,
  type Quest,
  type QuestDraftInput,
  type Submission,
  updateCampaignDraftFromInput,
  updateQuestDraftFromInput,
} from '../quest-arena.js';
import {
  createHybridArcSettlementAdapter,
  createLocalArcSettlementAdapter,
} from './arc-settlement.js';
import {
  createHybridGenLayerVerificationAdapter,
  createLocalGenLayerVerificationAdapter,
} from './genlayer-verification.js';
import type {
  CampaignFundingQuote,
  ClaimSubmissionOptions,
  FundingProgressReporter,
  QuestArenaRuntimeAdapter,
  VerificationRequest,
} from './types.js';
import type { Campaign } from '../types/platform.js';
import { submitManualDecisionToOrchestrator } from './orchestrator.js';

function buildSubmissionFromDecision(
  request: VerificationRequest,
  decision: Awaited<ReturnType<ReturnType<typeof createLocalGenLayerVerificationAdapter>['verifySubmission']>>,
): Submission {
  return {
    id: decision.submissionId ?? createSubmissionId(),
    questId: request.quest.id,
    questTitle: request.quest.title,
    participantAddress: request.submissionInput.participantAddress,
    evidenceType: request.quest.taskType,
    evidence: normalizeSubmissionEvidence(request.quest.taskType, request.submissionInput.evidence),
    status: decision.status,
    rejectionReason: decision.rejectionReason,
    payoutStatus: decision.payoutStatus,
    payoutEta: decision.payoutEta,
    validationStage: decision.validationStage,
    submittedAt: request.nowIso,
    reward: request.quest.rewardPerSubmission,
    rewardUnits: request.quest.rewardPerSubmissionUnits,
    rewardTokenSymbol: request.quest.rewardTokenSymbol,
    requiresFallbackReview: false,
    decisionSource:
      decision.verificationSource === 'deterministic'
        ? 'deterministic'
        : decision.verificationSource === 'manual'
          ? 'manual-review'
          : 'genlayer',
    reviewedByType: decision.status === 'pending' ? undefined : 'automation',
    reviewedAt: decision.status === 'pending' ? undefined : request.nowIso,
    verificationReference: decision.reference,
    verificationTxHash: decision.verificationTxHash,
  };
}

export function createQuestArenaRuntime(mode: QuestArenaRuntimeMode = appEnv.runtimeMode): QuestArenaRuntimeAdapter {
  const resolvedMode = mode === 'hybrid' && isHybridRuntimeConfigured() ? 'hybrid' : 'local';
  const arc = resolvedMode === 'hybrid'
    ? createHybridArcSettlementAdapter()
    : createLocalArcSettlementAdapter();
  const genlayer = resolvedMode === 'hybrid'
    ? createHybridGenLayerVerificationAdapter()
    : createLocalGenLayerVerificationAdapter();

  return {
    mode: resolvedMode,
    createQuestDraft(input: QuestDraftInput, clientAddress: string, nowIso: string) {
      return createQuestFromDraft(input, clientAddress, nowIso);
    },
    updateQuestDraft(existingQuest: Quest, input: QuestDraftInput, clientAddress: string, nowIso: string) {
      return updateQuestDraftFromInput(existingQuest, input, clientAddress, nowIso);
    },
    createCampaignDraft(input: CampaignDraftInput, nowIso: string) {
      return createCampaignFromDraft(input, nowIso);
    },
    updateCampaignDraft(existingCampaign: Campaign, input: CampaignDraftInput, nowIso: string) {
      return updateCampaignDraftFromInput(existingCampaign, input, nowIso);
    },
    quoteFunding(quest: Quest): CampaignFundingQuote {
      return arc.quoteFunding(quest);
    },
    quoteCampaignFunding(campaign: Campaign) {
      return arc.quoteCampaignFunding(campaign);
    },
    async fundQuest(quest: Quest) {
      return arc.fundQuest(quest);
    },
    async fundCampaign(campaign: Campaign) {
      return arc.fundCampaign(campaign);
    },
    async bridgeFundQuest(quest: Quest, sourceChainId: number, onProgress?: FundingProgressReporter) {
      return arc.bridgeFundQuest(quest, sourceChainId, onProgress);
    },
    async bridgeFundCampaign(campaign: Campaign, sourceChainId: number, onProgress?: FundingProgressReporter) {
      return arc.bridgeFundCampaign(campaign, sourceChainId, onProgress);
    },
    async cancelPendingQuest(quest: Quest) {
      return arc.cancelPendingQuest(quest);
    },
    async assessSubmission(request: VerificationRequest) {
      if (resolvedMode === 'local') {
        return createSubmissionRecord(
          request.quest,
          request.submissionInput,
          request.existingSubmissions,
          request.nowIso,
        );
      }

      const decision = await genlayer.verifySubmission(request);
      return buildSubmissionFromDecision(request, decision);
    },
    async reviewSubmission(submission: Submission, decision: 'approved' | 'rejected', nowIso: string, review) {
      if (resolvedMode === 'hybrid' && submission.verificationReference) {
        await submitManualDecisionToOrchestrator({
          submissionId: submission.id,
          decision,
          actorType: review.actorType === 'automation' ? 'operator' : review.actorType,
          actorAddress: review.actorAddress,
        });
      }

      return applySubmissionDecision(submission, decision, nowIso, review);
    },
    async claimSubmissionReward(quest, submission, options?: Partial<ClaimSubmissionOptions>) {
      return arc.claimApprovedSubmission(quest, submission, options);
    },
    async syncQuests(quests, submissions) {
      if (resolvedMode === 'local') {
        return hydrateQuests(quests, submissions);
      }

      return arc.syncQuests(quests, submissions);
    },
    async syncSubmissions(quests, submissions) {
      if (resolvedMode === 'local') {
        return submissions;
      }

      return genlayer.syncSubmissions(quests, submissions);
    },
  };
}
