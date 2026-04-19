import type {
  ReviewActorType,
  Quest,
  QuestDraftInput,
  CampaignDraftInput,
  StableTokenSymbol,
  Submission,
  SubmissionInput,
} from '../quest-arena.js';
import type { Campaign } from '../types/platform.js';
import type { QuestArenaRuntimeMode } from '../env.js';

export interface CampaignFundingQuote {
  budgetAmount: number;
  platformFeeAmount: number;
  totalAmount: number;
  rewardTokenSymbol: StableTokenSymbol;
  gasTokenSymbol: 'USDC';
  settlementNetwork: 'arc';
}

export type ClaimRouteKind = 'direct' | 'swap' | 'bridge' | 'swap-bridge';

export interface ClaimSubmissionOptions {
  destinationChainId: number;
  preferredPayoutTokenSymbol: StableTokenSymbol;
}

export interface ArcSwapInstruction {
  target: `0x${string}`;
  data: `0x${string}`;
  value: bigint;
  tokenIn: `0x${string}`;
  amountToApprove: bigint;
  tokenOut: `0x${string}`;
  minTokenOut: bigint;
}

export interface ArcSwapTokenRecipient {
  token: `0x${string}`;
  beneficiary: `0x${string}`;
}

export interface ArcSwapExecutionParams {
  instructions: ArcSwapInstruction[];
  tokens: ArcSwapTokenRecipient[];
  execId: bigint;
  deadline: bigint;
  metadata: `0x${string}`;
}

export interface ArcSwapExecutionRequest {
  enabled: boolean;
  executeParams: ArcSwapExecutionParams;
  signature: `0x${string}`;
  tokenInAddress: `0x${string}`;
  inputAmount: bigint;
  expectedOutputToken: `0x${string}`;
  minExpectedOutput: bigint;
}

export interface ArcBridgeExecutionRequest {
  enabled: boolean;
  maxFee: bigint;
  minFinalityThreshold: number;
}

export interface VerificationDecision {
  submissionId?: string;
  status: Submission['status'];
  validationStage: Submission['validationStage'];
  rejectionReason?: string;
  payoutStatus: Submission['payoutStatus'];
  payoutEta?: string;
  verificationSource: 'genlayer' | 'manual' | 'deterministic';
  reference?: string;
  verificationTxHash?: `0x${string}`;
  confidence?: number;
}

export interface ArcPayoutReceipt {
  chainId: number;
  txHash: `0x${string}` | '';
  settlementNetwork: 'arc';
  escrowAddress: `0x${string}` | '';
  claimRouterAddress?: `0x${string}` | '';
  paymentIntentId?: string;
  destinationChainId: number;
  payoutTokenSymbol: StableTokenSymbol;
  routeKind: ClaimRouteKind;
  bridgeTxHashes?: `0x${string}`[];
}

export interface ArcFundingReceipt {
  chainId: number;
  txHash: `0x${string}` | '';
  settlementNetwork: 'arc';
  escrowAddress: `0x${string}` | '';
  paymentIntentId?: string;
  sourceChainId?: number;
  bridgeTxHashes?: `0x${string}`[];
  swapTxHashes?: `0x${string}`[];
}

export type FundingProgressReporter = (message: string) => void;

export interface VerificationRequest {
  quest: Quest;
  submissionInput: SubmissionInput;
  existingSubmissions: Submission[];
  nowIso: string;
}

export interface HybridSubmissionSnapshot {
  submissionId: string;
  jobId: string;
  status:
    | 'submitted'
    | 'finalized-approved'
    | 'finalized-rejected'
    | 'manual-review'
    | 'paid'
    | 'failed';
  attempts: number;
  genlayerTxHash: `0x${string}`;
  arcPayoutTxHash?: `0x${string}`;
  decisionStatus?: 'approved' | 'rejected';
  decisionConfidence?: number;
  decisionReason?: string;
  decisionSummary?: string;
  decisionSource?: Submission['decisionSource'];
  reviewedByType?: Submission['reviewedByType'];
  reviewedByAddress?: Submission['reviewedByAddress'];
  finalizedAt?: string;
  updatedAt: string;
}

export interface ClaimAuthorizationReceipt {
  chainId: number;
  settlementNetwork: 'arc';
  escrowAddress: `0x${string}` | '';
  claimRouterAddress: `0x${string}` | '';
  questId: string;
  submissionId: string;
  recipient: `0x${string}`;
  amount: string;
  deadline: string;
}

export interface GenLayerVerificationAdapter {
  verifySubmission(request: VerificationRequest): Promise<VerificationDecision>;
  syncSubmissions(quests: Quest[], submissions: Submission[]): Promise<Submission[]>;
}

export interface ArcSettlementAdapter {
  quoteFunding(quest: Quest): CampaignFundingQuote;
  quoteCampaignFunding(campaign: Campaign): CampaignFundingQuote;
  fundQuest(quest: Quest): Promise<ArcFundingReceipt>;
  fundCampaign(campaign: Campaign): Promise<ArcFundingReceipt>;
  bridgeFundQuest(quest: Quest, sourceChainId: number, onProgress?: FundingProgressReporter): Promise<ArcFundingReceipt>;
  bridgeFundCampaign(campaign: Campaign, sourceChainId: number, onProgress?: FundingProgressReporter): Promise<ArcFundingReceipt>;
  cancelPendingQuest(quest: Quest): Promise<ArcFundingReceipt>;
  claimApprovedSubmission(
    quest: Quest,
    submission: Submission,
    options?: Partial<ClaimSubmissionOptions>,
  ): Promise<ArcPayoutReceipt>;
  syncQuests(quests: Quest[], submissions: Submission[]): Promise<Quest[]>;
}

export interface QuestArenaRuntimeAdapter {
  mode: QuestArenaRuntimeMode;
  createQuestDraft(input: QuestDraftInput, clientAddress: string, nowIso: string): Quest;
  updateQuestDraft(existingQuest: Quest, input: QuestDraftInput, clientAddress: string, nowIso: string): Quest;
  createCampaignDraft(input: CampaignDraftInput, nowIso: string): Campaign;
  updateCampaignDraft(existingCampaign: Campaign, input: CampaignDraftInput, nowIso: string): Campaign;
  quoteFunding(quest: Quest): CampaignFundingQuote;
  quoteCampaignFunding(campaign: Campaign): CampaignFundingQuote;
  fundQuest(quest: Quest): Promise<ArcFundingReceipt>;
  fundCampaign(campaign: Campaign): Promise<ArcFundingReceipt>;
  bridgeFundQuest(quest: Quest, sourceChainId: number, onProgress?: FundingProgressReporter): Promise<ArcFundingReceipt>;
  bridgeFundCampaign(campaign: Campaign, sourceChainId: number, onProgress?: FundingProgressReporter): Promise<ArcFundingReceipt>;
  cancelPendingQuest(quest: Quest): Promise<ArcFundingReceipt>;
  assessSubmission(request: VerificationRequest): Promise<Submission>;
  reviewSubmission(
    submission: Submission,
    decision: 'approved' | 'rejected',
    nowIso: string,
    review: {
      actorType: ReviewActorType;
      actorAddress?: string;
    },
  ): Promise<Submission>;
  claimSubmissionReward(
    quest: Quest,
    submission: Submission,
    options?: Partial<ClaimSubmissionOptions>,
  ): Promise<ArcPayoutReceipt>;
  syncQuests(quests: Quest[], submissions: Submission[]): Promise<Quest[]>;
  syncSubmissions(quests: Quest[], submissions: Submission[]): Promise<Submission[]>;
}
