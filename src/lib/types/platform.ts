/**
 * QuestFire V2 — Platform Types
 * Identity, Space, Campaign, Track, and related types
 */

export const QUEST_TRACKS = [
  'DeFi', 'Dex', 'Staking', 'Bridge', 'Yield Farming', 'GameFi', 'Launchpad',
  'CeFi', 'NFT', 'Collectibles', 'NFT Marketplace', 'NFT-Fi', 'NFT-Data',
  'Web3', 'DID', 'Social', 'DAO', 'Play-To-Earn', 'Metaverse', 'Infrastructure',
  'Wallet', 'Privacy', 'Storage', 'API Provider', 'Layer 1', 'Layer 2',
  'Depin', 'Perpetuals', 'Robotics', 'RWA',
] as const;

export type QuestTrack = typeof QUEST_TRACKS[number];

export type ReviewMethod = 'manual' | 'automated' | 'both';
export type SpacePlan = 'free' | 'pro';

export interface Identity {
  id: string;
  walletAddress: string;
  name: string;
  bio: string;
  imageUrl: string;
  createdAt: string;
}

export interface SpaceMember {
  identityId: string;
  role: 'creator' | 'moderator';
  joinedAt: string;
}

export interface Space {
  id: string;
  name: string;
  introduction: string;
  logoUrl: string;
  xAccountUrl: string;
  categories: QuestTrack[];
  categoryMask?: string;
  tokenInfo?: string;
  plan: SpacePlan;
  creatorIdentityId: string;
  members: SpaceMember[];
  pinned?: boolean;
  createdAt: string;
}

export interface SpacePlanPayment {
  payer: string;
  token: string;
  amount: string;
  paidAt: string;
  refundedAt?: string | null;
  exists: boolean;
}

export type SpacePlanRefundAppealStatus = 'pending' | 'rejected' | 'refunded';

export interface SpacePlanRefundAppeal {
  appealId: string;
  spaceId: string;
  requesterIdentityId: string;
  requesterWallet: string;
  refundRecipient: string;
  reason: string;
  status: SpacePlanRefundAppealStatus;
  createdAt: string;
  resolvedAt?: string | null;
}

export interface SubQuest {
  id: string;
  title: string;
  description: string;
  taskType: 'image' | 'url' | 'text';
}

export interface QuestCondition {
  type: 'complete_all' | 'complete_n';
  requiredCount?: number;
}

export interface Campaign {
  id: string;
  name: string;
  description: string;
  logoUrl: string;
  rewardTokenSymbol: string;
  rewardTokenAddress: string;
  rewardTokenDecimals: number;
  totalBudget: number;
  totalBudgetUnits: string;
  budgetRemaining: number;
  startDate: string;
  endDate: string;
  spaceId: string;
  ownerIdentityId: string;
  createdAt: string;
  fundedAt?: string;
  status: 'draft' | 'active' | 'completed' | 'terminated';
}

export function createIdentityId() {
  return `id_${Math.random().toString(36).slice(2, 10)}`;
}

export function createSpaceId() {
  return `sp_${Math.random().toString(36).slice(2, 10)}`;
}

export function createCampaignId() {
  return `camp_${Math.random().toString(36).slice(2, 10)}`;
}
