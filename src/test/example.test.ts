import { describe, expect, it } from 'vitest';
import { createInitialQuestArenaState, stripLegacyDemoData } from '@/data/seedData';
import {
  applySubmissionDecision,
  calculateFundingTotal,
  createQuestFromDraft,
  createSubmissionRecord,
  deriveQuestMetrics,
  updateQuestDraftFromInput,
  validateSubmission,
} from '@/lib/quest-arena';
import { isHybridRuntimeConfigured } from '@/lib/env';
import { buildQuestVerificationSpec } from '@/lib/protocol/orchestrator';
import { applyHybridSnapshot } from '@/lib/protocol/orchestrator';
import { createQuestArenaRuntime } from '@/lib/protocol/runtime';

function createBaseQuestDraft(overrides: Partial<Parameters<typeof createQuestFromDraft>[0]> = {}) {
  return {
    ownerIdentityId: '1',
    title: 'Quest',
    description: 'Quest description',
    taskType: 'text' as const,
    reviewMethod: 'manual' as const,
    subTasks: [],
    rewardTokenSymbol: 'USDC' as const,
    rewardTokenAddress: '0x3600000000000000000000000000000000000000' as `0x${string}`,
    rewardTokenDecimals: 6,
    rewardPerSubmission: '25',
    maxParticipants: 10,
    maxAttemptsPerParticipant: 1,
    startDate: '2026-04-01T09:00:00.000Z',
    endDate: '2026-04-30T09:00:00.000Z',
    totalBudget: '250',
    ...overrides,
  };
}

describe('quest arena engine', () => {
  it('calculates platform fee-inclusive funding total', () => {
    expect(calculateFundingTotal(2_500)).toBe(2_550);
  });

  it('keeps valid text submissions in the GenLayer review path', () => {
    const quest = createQuestFromDraft(createBaseQuestDraft({
      title: 'Story Quest',
      reviewMethod: 'automated',
      textMinimumWords: 3,
    }), '0xclient', '2026-04-01T09:00:00.000Z');

    const activeQuest = { ...quest, fundedAt: '2026-04-01T09:05:00.000Z', status: 'active' as const };

    const result = validateSubmission(activeQuest, {
      questId: activeQuest.id,
      participantAddress: '0xparticipant',
      evidence: {
        type: 'text',
        text: 'This story clears the configured minimum.',
      },
    }, [], '2026-04-02T10:00:00.000Z');

    expect(result.status).toBe('pending');
    expect(result.validationStage).toBe('ai');
  });

  it('routes manual-review quests straight into creator review', () => {
    const quest = createQuestFromDraft(createBaseQuestDraft({
      title: 'Manual Review Quest',
      reviewMethod: 'manual',
      textMinimumWords: 3,
    }), '0xclient', '2026-04-01T09:00:00.000Z');

    const activeQuest = { ...quest, fundedAt: '2026-04-01T09:05:00.000Z', status: 'active' as const };

    const result = validateSubmission(activeQuest, {
      questId: activeQuest.id,
      participantAddress: '0xparticipant',
      evidence: {
        type: 'text',
        text: 'This manual review proof passes validation.',
      },
    }, [], '2026-04-02T10:00:00.000Z');

    expect(result.status).toBe('pending');
    expect(result.validationStage).toBe('manual');
  });

  it('builds URL quest specs that tell the verifier to fetch the submitted page', () => {
    const quest = createQuestFromDraft(createBaseQuestDraft({
      title: 'Copy and paste any Twitter URL with 10k+ impressions',
      description: 'Submit any public X/Twitter post URL whose public view count is at least 10k.',
      taskType: 'url',
    }), '0xclient', '2026-04-01T09:00:00.000Z');

    const spec = buildQuestVerificationSpec(quest);

    expect(spec.objective).toContain('Quest title: Copy and paste any Twitter URL with 10k+ impressions');
    expect(spec.objective).toContain('Quest description: Submit any public X/Twitter post URL whose public view count is at least 10k.');
    expect(spec.acceptanceCriteria.some((criterion) => criterion.includes('open the linked content'))).toBe(true);
    expect(spec.acceptanceCriteria.some((criterion) => criterion.includes('primary evidence'))).toBe(true);
    expect(spec.verificationGuidance.some((entry) => entry.includes('fetch and inspect the linked page'))).toBe(true);
    expect(spec.verificationGuidance.some((entry) => entry.includes('public view count as the observable impression count'))).toBe(true);
  });

  it('allows a retry after a rejection when the quest policy permits it', () => {
    const quest = createQuestFromDraft(createBaseQuestDraft({
      title: 'Image Quest',
      taskType: 'image',
      rewardPerSubmission: '25',
      maxParticipants: 5,
      maxAttemptsPerParticipant: 2,
    }), '0xclient', '2026-04-01T09:00:00.000Z');

    const activeQuest = { ...quest, fundedAt: '2026-04-01T09:05:00.000Z', status: 'active' as const };
    const first = createSubmissionRecord(activeQuest, {
      questId: activeQuest.id,
      participantAddress: '0xparticipant',
      evidence: {
        type: 'image',
        url: 'https://example.com/proof.png',
      },
    }, [], '2026-04-02T10:00:00.000Z');
    const rejected = applySubmissionDecision(first, 'rejected', '2026-04-02T10:30:00.000Z');

    const retry = validateSubmission(activeQuest, {
      questId: activeQuest.id,
      participantAddress: '0xparticipant',
      evidence: {
        type: 'image',
        url: 'https://example.com/proof-2.png',
      },
    }, [rejected], '2026-04-02T11:00:00.000Z');

    expect(retry.status).toBe('pending');
  });

  it('does not treat target winners as a submit-cap before payout is actually claimed', () => {
    const quest = createQuestFromDraft(createBaseQuestDraft({
      title: 'Open Bounty Quest',
      taskType: 'url',
      reviewMethod: 'automated',
      rewardPerSubmission: '25',
      maxParticipants: 1,
      totalBudget: '250',
    }), '0xclient', '2026-04-01T09:00:00.000Z');

    const activeQuest = { ...quest, fundedAt: '2026-04-01T09:05:00.000Z', status: 'active' as const };
    const existing = createSubmissionRecord(activeQuest, {
      questId: activeQuest.id,
      participantAddress: '0xwinner',
      evidence: {
        type: 'url',
        url: 'https://example.com/already-approved',
      },
    }, [], '2026-04-02T10:00:00.000Z');
    const approved = applySubmissionDecision(existing, 'approved', '2026-04-02T10:10:00.000Z');

    const result = validateSubmission(activeQuest, {
      questId: activeQuest.id,
      participantAddress: '0xnext-user',
      evidence: {
        type: 'url',
        url: 'https://example.com/still-open',
      },
    }, [approved], '2026-04-02T10:20:00.000Z');

    expect(result.status).toBe('pending');
    expect(result.validationStage).toBe('ai');
  });

  it('accepts Arc transaction hashes as first-class evidence for image quests', () => {
    const quest = createQuestFromDraft(createBaseQuestDraft({
      title: 'Arc Onchain Quest',
      taskType: 'image',
      reviewMethod: 'automated',
      rewardPerSubmission: '25',
      maxParticipants: 5,
      maxAttemptsPerParticipant: 2,
    }), '0xclient', '2026-04-01T09:00:00.000Z');

    const activeQuest = { ...quest, fundedAt: '2026-04-01T09:05:00.000Z', status: 'active' as const };
    const result = validateSubmission(activeQuest, {
      questId: activeQuest.id,
      participantAddress: '0xparticipant',
      evidence: {
        type: 'image',
        transactionHash: '0x0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
        chainId: 5042002,
      },
    }, [], '2026-04-02T10:00:00.000Z');

    expect(result.status).toBe('pending');
    expect(result.validationStage).toBe('ai');
  });

  it('recomputes quest metrics after manual approval without consuming bounty budget before claim', () => {
    const quest = createQuestFromDraft(createBaseQuestDraft({
      title: 'URL Quest',
      taskType: 'url',
      rewardPerSubmission: '50',
      maxParticipants: 5,
      totalBudget: '500',
    }), '0xclient', '2026-04-01T09:00:00.000Z');

    const activeQuest = { ...quest, fundedAt: '2026-04-01T09:05:00.000Z', status: 'active' as const };
    const pending = createSubmissionRecord(activeQuest, {
      questId: activeQuest.id,
      participantAddress: '0xparticipant',
      evidence: {
        type: 'url',
        url: 'https://example.com/proof',
      },
    }, [], '2026-04-02T10:00:00.000Z');

    const approved = applySubmissionDecision(pending, 'approved', '2026-04-02T11:00:00.000Z');
    const hydratedQuest = deriveQuestMetrics(activeQuest, [approved]);

    expect(hydratedQuest.submissionCount).toBe(1);
    expect(hydratedQuest.payoutTotal).toBe(0);
    expect(hydratedQuest.budgetRemaining).toBe(500);
    expect(hydratedQuest.approvalRate).toBe(100);
  });

  it('keeps a quest active after approval until payout is actually claimed', () => {
    const quest = createQuestFromDraft(createBaseQuestDraft({
      title: 'Claim Race Quest',
      taskType: 'url',
      reviewMethod: 'automated',
      rewardPerSubmission: '50',
      maxParticipants: 1,
      totalBudget: '50',
    }), '0xclient', '2026-04-01T09:00:00.000Z');

    const activeQuest = { ...quest, fundedAt: '2026-04-01T09:05:00.000Z', status: 'active' as const };
    const pending = createSubmissionRecord(activeQuest, {
      questId: activeQuest.id,
      participantAddress: '0xparticipant',
      evidence: {
        type: 'url',
        url: 'https://example.com/proof',
      },
    }, [], '2026-04-02T10:00:00.000Z');
    const approved = applySubmissionDecision(pending, 'approved', '2026-04-02T11:00:00.000Z');

    const hydratedQuest = deriveQuestMetrics(activeQuest, [approved]);

    expect(hydratedQuest.status).toBe('active');
    expect(hydratedQuest.budgetRemaining).toBe(50);
  });

  it('completes a quest once claimed payouts exhaust the bounty budget', () => {
    const quest = createQuestFromDraft(createBaseQuestDraft({
      title: 'Exhausted Bounty Quest',
      taskType: 'url',
      reviewMethod: 'automated',
      rewardPerSubmission: '50',
      maxParticipants: 1,
      totalBudget: '50',
    }), '0xclient', '2026-04-01T09:00:00.000Z');

    const activeQuest = { ...quest, fundedAt: '2026-04-01T09:05:00.000Z', status: 'active' as const };
    const pending = createSubmissionRecord(activeQuest, {
      questId: activeQuest.id,
      participantAddress: '0xparticipant',
      evidence: {
        type: 'url',
        url: 'https://example.com/proof',
      },
    }, [], '2026-04-02T10:00:00.000Z');
    const approved = {
      ...applySubmissionDecision(pending, 'approved', '2026-04-02T11:00:00.000Z'),
      payoutStatus: 'paid' as const,
    };

    const hydratedQuest = deriveQuestMetrics(activeQuest, [approved]);

    expect(hydratedQuest.status).toBe('completed');
    expect(hydratedQuest.budgetRemaining).toBe(0);
  });

  it('moves hybrid manual-review snapshots into the creator review stage', () => {
    const quest = createQuestFromDraft(createBaseQuestDraft({
      title: 'Hybrid Manual Queue Quest',
    }), '0xclient', '2026-04-01T09:00:00.000Z');

    const pending = createSubmissionRecord({
      ...quest,
      fundedAt: '2026-04-01T09:05:00.000Z',
      status: 'active' as const,
    }, {
      questId: quest.id,
      participantAddress: '0xparticipant',
      evidence: {
        type: 'text',
        text: 'Evidence for escalation handling.',
      },
    }, [], '2026-04-02T10:00:00.000Z');

    const updated = applyHybridSnapshot(pending, {
      submissionId: pending.id,
      jobId: 'job_123',
      status: 'manual-review',
      attempts: 1,
      genlayerTxHash: '0x0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
      updatedAt: '2026-04-02T10:05:00.000Z',
    });

    expect(updated.validationStage).toBe('manual');
    expect(updated.requiresFallbackReview).toBe(true);
  });

  it('produces Arc funding quotes through the runtime adapter', () => {
    const runtime = createQuestArenaRuntime('local');
    const quest = createQuestFromDraft(createBaseQuestDraft({
      title: 'Infra Quest',
      taskType: 'image',
      rewardPerSubmission: '20',
      totalBudget: '1000',
    }), '0xclient', '2026-04-01T09:00:00.000Z');

    const quote = runtime.quoteFunding(quest);

    expect(quote.settlementNetwork).toBe('arc');
    expect(quote.rewardTokenSymbol).toBe('USDC');
    expect(quote.gasTokenSymbol).toBe('USDC');
    expect(quote.platformFeeAmount).toBe(20);
    expect(quote.totalAmount).toBe(1_020);
  });

  it('keeps exact stablecoin units for draft budgets', () => {
    const quest = createQuestFromDraft(createBaseQuestDraft({
      totalBudget: '2',
      rewardPerSubmission: '0.5',
    }), '0xclient', '2026-04-01T09:00:00.000Z');

    expect(quest.totalBudget).toBe(2);
    expect(quest.totalBudgetUnits).toBe('2000000');
    expect(quest.platformFeeAmount).toBe(0.04);
    expect(quest.platformFeeAmountUnits).toBe('40000');
  });

  it('rejects draft quests whose end date is not after the start date', () => {
    expect(() => createQuestFromDraft(createBaseQuestDraft({
      startDate: '2026-04-01T09:00:00.000Z',
      endDate: '2026-04-01T09:00:00.000Z',
    }), '0xclient', '2026-04-01T08:00:00.000Z')).toThrow('Quest end date must be after the start date.');
  });

  it('rejects draft quests whose end date is already in the past before funding', () => {
    expect(() => createQuestFromDraft(createBaseQuestDraft({
      startDate: '2026-04-01T09:00:00.000Z',
      endDate: '2026-04-02T09:00:00.000Z',
    }), '0xclient', '2026-04-03T08:00:00.000Z')).toThrow('Quest end date must be in the future before funding.');
  });

  it('lets draft quests be edited without changing identity', () => {
    const original = createQuestFromDraft(createBaseQuestDraft({
      title: 'Old Quest',
      totalBudget: '2',
      rewardPerSubmission: '0.5',
    }), '0xclient', '2026-04-01T09:00:00.000Z');

    const updated = updateQuestDraftFromInput(original, createBaseQuestDraft({
      title: 'Updated Quest',
      totalBudget: '3',
      rewardPerSubmission: '0.75',
      maxAttemptsPerParticipant: 2,
    }), '0xclient', '2026-04-01T10:00:00.000Z');

    expect(updated.id).toBe(original.id);
    expect(updated.createdAt).toBe(original.createdAt);
    expect(updated.title).toBe('Updated Quest');
    expect(updated.totalBudget).toBe(3);
    expect(updated.totalBudgetUnits).toBe('3000000');
    expect(updated.rewardPerSubmissionUnits).toBe('750000');
    expect(updated.maxAttemptsPerParticipant).toBe(2);
  });

  it('activates hybrid runtime only when the deployed stack includes the claim router boundary', () => {
    const runtime = createQuestArenaRuntime('hybrid');

    expect(runtime.mode).toBe(isHybridRuntimeConfigured() ? 'hybrid' : 'local');
  });

  it('starts with an empty catalog instead of seeded demo quests', () => {
    const initialState = createInitialQuestArenaState();

    expect(initialState.quests).toHaveLength(0);
    expect(initialState.submissions).toHaveLength(0);
  });

  it('strips legacy seeded quests from persisted state', () => {
    const migrated = stripLegacyDemoData({
      quests: [
        {
          id: 'q1',
          ownerIdentityId: '1',
          title: 'Legacy Demo Quest',
          description: 'Should be removed',
          taskType: 'photo',
          reviewMethod: 'manual',
          subTasks: [],
          rewardTokenSymbol: 'USDC',
          rewardTokenAddress: '0x3600000000000000000000000000000000000000',
          rewardTokenDecimals: 6,
          rewardPerSubmission: 10,
          rewardPerSubmissionUnits: '10000000',
          maxParticipants: 10,
          maxAttemptsPerParticipant: 1,
          currentParticipants: 0,
          startDate: '2026-04-01T00:00:00.000Z',
          endDate: '2026-04-30T00:00:00.000Z',
          totalBudget: 100,
          totalBudgetUnits: '100000000',
          budgetRemaining: 100,
          budgetRemainingUnits: '100000000',
          submissionCount: 0,
          approvalRate: 0,
          payoutTotal: 0,
          payoutTotalUnits: '0',
          status: 'active',
          clientAddress: '0xclient',
          createdAt: '2026-04-01T00:00:00.000Z',
          fundedAt: '2026-04-01T00:00:01.000Z',
          platformFeeBps: 200,
          platformFeeAmount: 2,
          platformFeeAmountUnits: '2000000',
        } as never,
        createQuestFromDraft(createBaseQuestDraft({
          title: 'Real Quest',
        }), '0xclient', '2026-04-01T00:00:00.000Z'),
      ],
      campaigns: [],
      submissions: [
        {
          id: 's1',
          questId: 'q1',
          questTitle: 'Legacy Demo Quest',
          participantAddress: '0xparticipant',
          evidenceType: 'image',
          evidence: {
            type: 'image',
            url: 'https://example.com/demo.png',
          },
          status: 'approved',
          payoutStatus: 'paid',
          validationStage: 'decision',
          submittedAt: '2026-04-02T00:00:00.000Z',
          reward: 10,
          rewardUnits: '10000000',
          rewardTokenSymbol: 'USDC',
        } as never,
      ],
      pendingFundingQuestId: 'q1',
      pendingFundingCampaignId: null,
      fallbackModeEnabled: true,
    });

    expect(migrated.quests).toHaveLength(1);
    expect(migrated.quests[0].title).toBe('Real Quest');
    expect(migrated.submissions).toHaveLength(0);
    expect(migrated.pendingFundingQuestId).toBeNull();
    expect(migrated.fallbackModeEnabled).toBe(true);
  });
});
