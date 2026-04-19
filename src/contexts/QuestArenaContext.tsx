import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { createInitialQuestArenaState, stripHybridRuntimeState, stripLegacyDemoData } from '@/data/seedData';
import {
  assertCampaignFundingWindow,
  assertQuestFundingWindow,
  buildAdminStats,
  deriveQuestMetrics,
  hydrateQuests,
  type CampaignDraftInput,
  type ReviewActorType,
  type AdminStats,
  type Quest,
  type QuestArenaState,
  type QuestDraftInput,
  type PayoutStatus,
  type Submission,
  type SubmissionInput,
} from '@/lib/quest-arena';
import type { Campaign } from '@/lib/types/platform';
import { appEnv } from '@/lib/env';
import { createQuestArenaRuntime } from '@/lib/protocol/runtime';
import type { ClaimSubmissionOptions, FundingProgressReporter } from '@/lib/protocol/types';

interface QuestArenaContextType {
  quests: Quest[];
  submissions: Submission[];
  adminStats: AdminStats;
  campaigns: Campaign[];
  pendingFundingQuestId: string | null;
  pendingFundingCampaignId: string | null;
  fallbackModeEnabled: boolean;
  createQuestDraft: (input: QuestDraftInput, clientAddress: string) => Quest;
  updateQuestDraft: (questId: string, input: QuestDraftInput, clientAddress: string) => Quest;
  createCampaignDraft: (input: CampaignDraftInput) => Campaign;
  updateCampaignDraft: (campaignId: string, input: CampaignDraftInput) => Campaign;
  fundQuest: (questId: string) => Promise<void>;
  fundCampaign: (campaignId: string) => Promise<void>;
  bridgeFundQuest: (questId: string, sourceChainId: number, onProgress?: FundingProgressReporter) => Promise<void>;
  bridgeFundCampaign: (campaignId: string, sourceChainId: number, onProgress?: FundingProgressReporter) => Promise<void>;
  cancelPendingQuest: (questId: string) => Promise<void>;
  submitSubmission: (input: SubmissionInput) => Promise<Submission>;
  reviewSubmission: (
    submissionId: string,
    decision: 'approved' | 'rejected',
    review?: {
      actorType: Exclude<ReviewActorType, 'automation'>;
      actorAddress?: string;
    },
  ) => Promise<void>;
  claimSubmissionReward: (submissionId: string, options?: Partial<ClaimSubmissionOptions>) => Promise<void>;
  setFallbackModeEnabled: (enabled: boolean) => void;
  getQuest: (questId: string) => Quest | undefined;
  getCampaign: (campaignId: string) => Campaign | undefined;
  getFundingTotal: (quest: Quest) => number;
  getCampaignFundingTotal: (campaign: Campaign) => number;
}

const STORAGE_KEY = 'questfire.quest-arena.state';
const RUNTIME_SIGNATURE_KEY = 'questfire.quest-arena.runtime-signature';

const QuestArenaContext = createContext<QuestArenaContextType | null>(null);

function getRuntimeSignature() {
  return [
    'hybrid-runtime',
    appEnv.runtimeMode,
    appEnv.arc.escrowAddress,
    appEnv.genlayer.verifierAddress,
    window.location.origin,
  ].join(':');
}

function loadInitialState(): QuestArenaState {
  if (typeof window === 'undefined') {
    return createInitialQuestArenaState();
  }

  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    return createInitialQuestArenaState();
  }

  try {
    const parsed = JSON.parse(raw) as QuestArenaState;
    const nextState = stripLegacyDemoData({
      quests: hydrateQuests(parsed.quests, parsed.submissions),
      campaigns: parsed.campaigns ?? [],
      submissions: parsed.submissions,
      pendingFundingQuestId: parsed.pendingFundingQuestId ?? null,
      pendingFundingCampaignId: parsed.pendingFundingCampaignId ?? null,
      fallbackModeEnabled: parsed.fallbackModeEnabled ?? false,
    });

    const runtimeSignature = getRuntimeSignature();
    const previousSignature = window.localStorage.getItem(RUNTIME_SIGNATURE_KEY);
    window.localStorage.setItem(RUNTIME_SIGNATURE_KEY, runtimeSignature);

    if (previousSignature !== runtimeSignature) {
      return stripHybridRuntimeState(nextState);
    }

    return nextState;
  } catch {
    return createInitialQuestArenaState();
  }
}

export function QuestArenaProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<QuestArenaState>(() => loadInitialState());
  const runtime = useMemo(() => createQuestArenaRuntime(), []);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }, [state]);

  useEffect(() => {
    if (runtime.mode !== 'hybrid') {
      return;
    }

    let cancelled = false;
    const syncQuests = async () => {
      const syncedQuests = await runtime.syncQuests(state.quests, state.submissions).catch(() => null);
      if (!syncedQuests || cancelled) {
        return;
      }

      setState((current) => {
        if (JSON.stringify(current.quests) === JSON.stringify(syncedQuests)) {
          return current;
        }

        return {
          ...current,
          quests: syncedQuests,
          pendingFundingQuestId: current.pendingFundingQuestId && syncedQuests.some((quest) => quest.id === current.pendingFundingQuestId && quest.status === 'draft')
            ? current.pendingFundingQuestId
            : null,
        };
      });
    };

    void syncQuests();
    const interval = window.setInterval(() => {
      void syncQuests();
    }, 10_000);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [runtime, state.quests, state.submissions]);

  useEffect(() => {
    if (runtime.mode !== 'hybrid') {
      return;
    }

    const hasTrackedSubmissions = state.submissions.some((submission) => submission.verificationReference);
    if (!hasTrackedSubmissions) {
      return;
    }

    let cancelled = false;
    const interval = window.setInterval(async () => {
      const syncedSubmissions = await runtime.syncSubmissions(state.quests, state.submissions).catch(() => null);
      if (!syncedSubmissions || cancelled) {
        return;
      }

      setState((current) => {
        const nextSubmissions = JSON.stringify(current.submissions) === JSON.stringify(syncedSubmissions)
          ? current.submissions
          : syncedSubmissions;

        if (nextSubmissions === current.submissions) {
          return current;
        }

        return {
          ...current,
          submissions: nextSubmissions,
          quests: current.quests.map((quest) => deriveQuestMetrics(quest, nextSubmissions)),
        };
      });
    }, 15_000);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [runtime, state.quests, state.submissions]);

  const adminStats = useMemo(() => buildAdminStats(state.quests, state.submissions), [state.quests, state.submissions]);

  const value = useMemo<QuestArenaContextType>(() => ({
    quests: state.quests,
    campaigns: state.campaigns,
    submissions: state.submissions,
    adminStats,
    pendingFundingQuestId: state.pendingFundingQuestId,
    pendingFundingCampaignId: state.pendingFundingCampaignId,
    fallbackModeEnabled: state.fallbackModeEnabled,
    createQuestDraft: (input, clientAddress) => {
      const quest = runtime.createQuestDraft(input, clientAddress, new Date().toISOString());

      setState((current) => ({
        ...current,
        quests: [...current.quests, quest],
        pendingFundingQuestId: quest.id,
      }));

      return quest;
    },
    createCampaignDraft: (input) => {
      const campaign = runtime.createCampaignDraft(input, new Date().toISOString());

      setState((current) => ({
        ...current,
        campaigns: [...current.campaigns, campaign],
        pendingFundingCampaignId: campaign.id,
      }));

      return campaign;
    },
    updateQuestDraft: (questId, input, clientAddress) => {
      const existingQuest = state.quests.find((quest) => quest.id === questId);
      if (!existingQuest) {
        throw new Error('Quest not found');
      }

      const quest = runtime.updateQuestDraft(existingQuest, input, clientAddress, new Date().toISOString());

      setState((current) => ({
        ...current,
        quests: current.quests.map((item) => (item.id === questId ? quest : item)),
        pendingFundingQuestId: current.pendingFundingQuestId === questId ? questId : current.pendingFundingQuestId,
      }));

      return quest;
    },
    updateCampaignDraft: (campaignId, input) => {
      const existingCampaign = state.campaigns.find((campaign) => campaign.id === campaignId);
      if (!existingCampaign) {
        throw new Error('Campaign not found');
      }

      const campaign = runtime.updateCampaignDraft(existingCampaign, input, new Date().toISOString());

      setState((current) => ({
        ...current,
        campaigns: current.campaigns.map((item) => (item.id === campaignId ? campaign : item)),
        pendingFundingCampaignId: current.pendingFundingCampaignId === campaignId ? campaignId : current.pendingFundingCampaignId,
      }));

      return campaign;
    },
    fundQuest: async (questId) => {
      const fundedAt = new Date().toISOString();
      const nextStatus = runtime.mode === 'hybrid' ? 'pending_approval' : 'active';
      const targetQuest = state.quests.find((quest) => quest.id === questId);
      if (targetQuest) {
        assertQuestFundingWindow(targetQuest, fundedAt);
        await runtime.fundQuest({
          ...targetQuest,
          fundedAt,
          status: nextStatus,
        });
      }

      setState((current) => {
        const quests = current.quests.map((quest) => (
          quest.id === questId
            ? deriveQuestMetrics(
                {
                  ...quest,
                  status: nextStatus,
                  fundedAt,
                },
                current.submissions,
              )
            : quest
        ));

        return {
          ...current,
          quests,
          pendingFundingQuestId: current.pendingFundingQuestId === questId ? null : current.pendingFundingQuestId,
        };
      });
    },
    fundCampaign: async (campaignId) => {
      const fundedAt = new Date().toISOString();
      const targetCampaign = state.campaigns.find((campaign) => campaign.id === campaignId);
      if (targetCampaign) {
        assertCampaignFundingWindow(targetCampaign, fundedAt);
        await runtime.fundCampaign({
          ...targetCampaign,
          fundedAt,
          status: 'active',
        });
      }

      setState((current) => ({
        ...current,
        campaigns: current.campaigns.map((campaign) => (
          campaign.id === campaignId
            ? {
                ...campaign,
                fundedAt,
                status: 'active',
              }
            : campaign
        )),
        pendingFundingCampaignId: current.pendingFundingCampaignId === campaignId ? null : current.pendingFundingCampaignId,
      }));
    },
    bridgeFundQuest: async (questId, sourceChainId, onProgress) => {
      const fundedAt = new Date().toISOString();
      const nextStatus = runtime.mode === 'hybrid' ? 'pending_approval' : 'active';
      const targetQuest = state.quests.find((quest) => quest.id === questId);
      if (targetQuest) {
        assertQuestFundingWindow(targetQuest, fundedAt);
        await runtime.bridgeFundQuest({
          ...targetQuest,
          fundedAt,
          status: nextStatus,
        }, sourceChainId, onProgress);
      }

      setState((current) => {
        const quests = current.quests.map((quest) => (
          quest.id === questId
            ? deriveQuestMetrics(
                {
                  ...quest,
                  status: nextStatus,
                  fundedAt,
                },
                current.submissions,
              )
            : quest
        ));

        return {
          ...current,
          quests,
          pendingFundingQuestId: current.pendingFundingQuestId === questId ? null : current.pendingFundingQuestId,
        };
      });
    },
    bridgeFundCampaign: async (campaignId, sourceChainId, onProgress) => {
      const fundedAt = new Date().toISOString();
      const targetCampaign = state.campaigns.find((campaign) => campaign.id === campaignId);
      if (targetCampaign) {
        assertCampaignFundingWindow(targetCampaign, fundedAt);
        await runtime.bridgeFundCampaign({
          ...targetCampaign,
          fundedAt,
          status: 'active',
        }, sourceChainId, onProgress);
      }

      setState((current) => ({
        ...current,
        campaigns: current.campaigns.map((campaign) => (
          campaign.id === campaignId
            ? {
                ...campaign,
                fundedAt,
                status: 'active',
              }
            : campaign
        )),
        pendingFundingCampaignId: current.pendingFundingCampaignId === campaignId ? null : current.pendingFundingCampaignId,
      }));
    },
    cancelPendingQuest: async (questId) => {
      const quest = state.quests.find((item) => item.id === questId);
      if (!quest) {
        return;
      }

      await runtime.cancelPendingQuest(quest);

      setState((current) => ({
        ...current,
        quests: current.quests.map((item) => (
          item.id === questId
            ? deriveQuestMetrics(
                {
                  ...item,
                  status: 'terminated',
                },
                current.submissions,
              )
            : item
        )),
      }));
    },
    submitSubmission: async (input) => {
      const quest = state.quests.find((item) => item.id === input.questId);
      if (!quest) {
        throw new Error('Quest not found');
      }

      const submission = await runtime.assessSubmission({
        quest,
        submissionInput: input,
        existingSubmissions: state.submissions,
        nowIso: new Date().toISOString(),
      });

      setState((current) => {
        const submissions = [...current.submissions, submission];
        return {
          ...current,
          submissions,
          quests: current.quests.map((item) => deriveQuestMetrics(item, submissions)),
        };
      });

      return submission;
    },
    reviewSubmission: async (submissionId, decision, review = { actorType: 'operator' }) => {
      const nowIso = new Date().toISOString();
      const submission = state.submissions.find((item) => item.id === submissionId);
      if (!submission) {
        return;
      }
      const reviewed = await runtime.reviewSubmission(submission, decision, nowIso, review);

      setState((current) => {
        const submissions = current.submissions.map((submission) => (
          submission.id === submissionId ? reviewed : submission
        ));

        return {
          ...current,
          submissions,
          quests: current.quests.map((quest) => deriveQuestMetrics(quest, submissions)),
        };
      });
    },
    claimSubmissionReward: async (submissionId, options) => {
      const submission = state.submissions.find((item) => item.id === submissionId);
      if (!submission) {
        return;
      }
      const quest = state.quests.find((item) => item.id === submission.questId);
      if (!quest) {
        return;
      }

      const receipt = await runtime.claimSubmissionReward(quest, submission, options);

      setState((current) => {
        const submissions = current.submissions.map((item) => (
          item.id === submissionId
            ? {
                ...item,
                payoutStatus: 'paid' as PayoutStatus,
                arcPayoutTxHash: receipt.txHash,
                rewardTokenSymbol: receipt.payoutTokenSymbol,
                payoutEta: undefined,
              }
            : item
        ));

        return {
          ...current,
          submissions,
          quests: current.quests.map((item) => deriveQuestMetrics(item, submissions)),
        };
      });
    },
    setFallbackModeEnabled: (enabled) => {
      setState((current) => ({
        ...current,
        fallbackModeEnabled: enabled,
      }));
    },
    getQuest: (questId) => state.quests.find((quest) => quest.id === questId),
    getCampaign: (campaignId) => state.campaigns.find((campaign) => campaign.id === campaignId),
    getFundingTotal: (quest) => runtime.quoteFunding(quest).totalAmount,
    getCampaignFundingTotal: (campaign) => runtime.quoteCampaignFunding(campaign).totalAmount,
  }), [adminStats, runtime, state]);

  return (
    <QuestArenaContext.Provider value={value}>
      {children}
    </QuestArenaContext.Provider>
  );
}

export function useQuestArena() {
  const ctx = useContext(QuestArenaContext);
  if (!ctx) {
    throw new Error('useQuestArena must be used within QuestArenaProvider');
  }

  return ctx;
}
