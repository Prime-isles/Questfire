import { keccak256, stringToHex, type Abi } from 'viem';

export const questRewardsEscrowAbi = [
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
    name: 'cancelQuest',
    inputs: [{ name: 'questId', type: 'bytes32', internalType: 'bytes32' }],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'releaseReward',
    inputs: [
      { name: 'questId', type: 'bytes32', internalType: 'bytes32' },
      { name: 'submissionId', type: 'bytes32', internalType: 'bytes32' },
    ],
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
  return keccak256(stringToHex(id));
}

export function toSubmissionId(id: string) {
  return keccak256(stringToHex(id));
}
