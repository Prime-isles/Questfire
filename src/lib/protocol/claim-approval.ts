import type { Address, Hex, TypedDataDomain } from 'viem';
import { toCampaignId, toSubmissionId } from '@/lib/protocol/arc-escrow';

export interface RewardClaimAuthorizationInput {
  campaignId: string;
  submissionId: string;
  recipient: Address;
  amount: bigint;
  deadline: bigint;
}

export interface RewardClaimAuthorization extends RewardClaimAuthorizationInput {
  signature: Hex;
}

export const rewardClaimTypes = {
  ClaimReward: [
    { name: 'campaignId', type: 'bytes32' },
    { name: 'submissionId', type: 'bytes32' },
    { name: 'recipient', type: 'address' },
    { name: 'amount', type: 'uint256' },
    { name: 'deadline', type: 'uint256' },
  ],
} as const;

export function buildRewardClaimDomain(chainId: number, escrowAddress: Address): TypedDataDomain {
  return {
    name: 'Questfire Rewards Escrow',
    version: '1',
    chainId,
    verifyingContract: escrowAddress,
  };
}

export function buildRewardClaimTypedData(
  chainId: number,
  escrowAddress: Address,
  input: RewardClaimAuthorizationInput,
) {
  return {
    domain: buildRewardClaimDomain(chainId, escrowAddress),
    types: rewardClaimTypes,
    primaryType: 'ClaimReward' as const,
    message: {
      campaignId: toCampaignId(input.campaignId),
      submissionId: toSubmissionId(input.submissionId),
      recipient: input.recipient,
      amount: input.amount,
      deadline: input.deadline,
    },
  };
}
