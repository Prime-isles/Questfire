import { keccak256, stringToHex, type Abi } from 'viem';

const ZERO_BYTES32 = '0x0000000000000000000000000000000000000000000000000000000000000000';

export const questRewardsEscrowAbi = [
  {
    type: 'function',
    name: 'fundSpacePlanUpgrade',
    inputs: [
      { name: 'spaceId', type: 'uint256', internalType: 'uint256' },
      { name: 'token', type: 'address', internalType: 'address' },
      { name: 'amount', type: 'uint256', internalType: 'uint256' },
      { name: 'plan', type: 'uint8', internalType: 'uint8' },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'spacePlanPaymentsBySpace',
    inputs: [{ name: '', type: 'uint256', internalType: 'uint256' }],
    outputs: [
      { name: 'payer', type: 'address', internalType: 'address' },
      { name: 'token', type: 'address', internalType: 'address' },
      { name: 'amount', type: 'uint256', internalType: 'uint256' },
      { name: 'paidAt', type: 'uint64', internalType: 'uint64' },
      { name: 'refundedAt', type: 'uint64', internalType: 'uint64' },
      { name: 'exists', type: 'bool', internalType: 'bool' },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'submitSpacePlanRefundAppeal',
    inputs: [
      { name: 'spaceId', type: 'uint256', internalType: 'uint256' },
      { name: 'reason', type: 'string', internalType: 'string' },
    ],
    outputs: [{ name: '', type: 'uint256', internalType: 'uint256' }],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'approveSpacePlanRefundAppeal',
    inputs: [{ name: 'appealId', type: 'uint256', internalType: 'uint256' }],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'rejectSpacePlanRefundAppeal',
    inputs: [{ name: 'appealId', type: 'uint256', internalType: 'uint256' }],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'adminDowngradeSpacePlan',
    inputs: [{ name: 'spaceId', type: 'uint256', internalType: 'uint256' }],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'spacePlanRefundAppeals',
    inputs: [{ name: '', type: 'uint256', internalType: 'uint256' }],
    outputs: [
      { name: 'appealId', type: 'uint256', internalType: 'uint256' },
      { name: 'spaceId', type: 'uint256', internalType: 'uint256' },
      { name: 'requesterIdentityId', type: 'uint256', internalType: 'uint256' },
      { name: 'requesterWallet', type: 'address', internalType: 'address' },
      { name: 'refundRecipient', type: 'address', internalType: 'address' },
      { name: 'reason', type: 'string', internalType: 'string' },
      { name: 'status', type: 'uint8', internalType: 'uint8' },
      { name: 'createdAt', type: 'uint64', internalType: 'uint64' },
      { name: 'resolvedAt', type: 'uint64', internalType: 'uint64' },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'getSpacePlanRefundAppealIds',
    inputs: [],
    outputs: [{ name: '', type: 'uint256[]', internalType: 'uint256[]' }],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'activeSpacePlanRefundAppealBySpace',
    inputs: [{ name: '', type: 'uint256', internalType: 'uint256' }],
    outputs: [{ name: '', type: 'uint256', internalType: 'uint256' }],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'fundQuest',
    inputs: [
      { name: 'questId', type: 'bytes32', internalType: 'bytes32' },
      { name: 'ownerIdentityId', type: 'uint256', internalType: 'uint256' },
      { name: 'spaceId', type: 'uint256', internalType: 'uint256' },
      { name: 'campaignId', type: 'bytes32', internalType: 'bytes32' },
      { name: 'reviewMode', type: 'uint8', internalType: 'enum QuestRewardsEscrow.ReviewMode' },
      { name: 'token', type: 'address', internalType: 'address' },
      { name: 'rewardPerCompletion', type: 'uint256', internalType: 'uint256' },
      { name: 'maxParticipants', type: 'uint256', internalType: 'uint256' },
      { name: 'budgetAmount', type: 'uint256', internalType: 'uint256' },
      { name: 'platformFeeAmount', type: 'uint256', internalType: 'uint256' },
      { name: 'startAt', type: 'uint64', internalType: 'uint64' },
      { name: 'endAt', type: 'uint64', internalType: 'uint64' },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'fundCampaign',
    inputs: [
      { name: 'campaignId', type: 'bytes32', internalType: 'bytes32' },
      { name: 'ownerIdentityId', type: 'uint256', internalType: 'uint256' },
      { name: 'spaceId', type: 'uint256', internalType: 'uint256' },
      { name: 'token', type: 'address', internalType: 'address' },
      { name: 'budgetAmount', type: 'uint256', internalType: 'uint256' },
      { name: 'platformFeeAmount', type: 'uint256', internalType: 'uint256' },
      { name: 'startAt', type: 'uint64', internalType: 'uint64' },
      { name: 'endAt', type: 'uint64', internalType: 'uint64' },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'fundQuestFromEscrowBalance',
    inputs: [
      { name: 'questId', type: 'bytes32', internalType: 'bytes32' },
      { name: 'ownerIdentityId', type: 'uint256', internalType: 'uint256' },
      { name: 'spaceId', type: 'uint256', internalType: 'uint256' },
      { name: 'campaignId', type: 'bytes32', internalType: 'bytes32' },
      { name: 'reviewMode', type: 'uint8', internalType: 'enum QuestRewardsEscrow.ReviewMode' },
      { name: 'token', type: 'address', internalType: 'address' },
      { name: 'rewardPerCompletion', type: 'uint256', internalType: 'uint256' },
      { name: 'maxParticipants', type: 'uint256', internalType: 'uint256' },
      { name: 'budgetAmount', type: 'uint256', internalType: 'uint256' },
      { name: 'platformFeeAmount', type: 'uint256', internalType: 'uint256' },
      { name: 'startAt', type: 'uint64', internalType: 'uint64' },
      { name: 'endAt', type: 'uint64', internalType: 'uint64' },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'fundCampaignFromEscrowBalance',
    inputs: [
      { name: 'campaignId', type: 'bytes32', internalType: 'bytes32' },
      { name: 'ownerIdentityId', type: 'uint256', internalType: 'uint256' },
      { name: 'spaceId', type: 'uint256', internalType: 'uint256' },
      { name: 'token', type: 'address', internalType: 'address' },
      { name: 'budgetAmount', type: 'uint256', internalType: 'uint256' },
      { name: 'platformFeeAmount', type: 'uint256', internalType: 'uint256' },
      { name: 'startAt', type: 'uint64', internalType: 'uint64' },
      { name: 'endAt', type: 'uint64', internalType: 'uint64' },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'cancelQuest',
    inputs: [{ name: 'questId', type: 'bytes32', internalType: 'bytes32' }],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'increaseQuestBudget',
    inputs: [
      { name: 'questId', type: 'bytes32', internalType: 'bytes32' },
      { name: 'budgetAmount', type: 'uint256', internalType: 'uint256' },
      { name: 'platformFeeAmount', type: 'uint256', internalType: 'uint256' },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'requestFundingIntent',
    inputs: [
      { name: 'intentId', type: 'bytes32', internalType: 'bytes32' },
      { name: 'targetId', type: 'bytes32', internalType: 'bytes32' },
      { name: 'targetType', type: 'uint8', internalType: 'enum QuestRewardsEscrow.TargetType' },
      { name: 'requesterIdentityId', type: 'uint256', internalType: 'uint256' },
      { name: 'sourceChainId', type: 'uint256', internalType: 'uint256' },
      { name: 'destinationChainId', type: 'uint256', internalType: 'uint256' },
      { name: 'tokenIn', type: 'address', internalType: 'address' },
      { name: 'tokenOut', type: 'address', internalType: 'address' },
      { name: 'amountIn', type: 'uint256', internalType: 'uint256' },
      { name: 'minAmountOut', type: 'uint256', internalType: 'uint256' },
      { name: 'beneficiary', type: 'address', internalType: 'address' },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
] as const satisfies Abi;

export function toQuestId(id: string) {
  return keccak256(stringToHex(id));
}

export function toCampaignId(id: string) {
  if (!id) {
    return ZERO_BYTES32;
  }
  return keccak256(stringToHex(id));
}

export function toSubmissionId(id: string) {
  return keccak256(stringToHex(id));
}
