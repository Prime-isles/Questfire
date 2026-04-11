import { keccak256, stringToHex, type Abi } from 'viem';

export const questRewardsEscrowAbi = [
  {
    type: 'constructor',
    inputs: [
      { name: 'initialOperator', type: 'address', internalType: 'address' },
      { name: 'initialTreasury', type: 'address', internalType: 'address' },
      { name: 'initialPayoutSigner', type: 'address', internalType: 'address' },
      { name: 'initialWhitelistedTokens', type: 'address[]', internalType: 'address[]' },
    ],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'fundCampaign',
    inputs: [
      { name: 'campaignId', type: 'bytes32', internalType: 'bytes32' },
      { name: 'token', type: 'address', internalType: 'address' },
      { name: 'budgetAmount', type: 'uint256', internalType: 'uint256' },
      { name: 'platformFeeAmount', type: 'uint256', internalType: 'uint256' },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'claimReward',
    inputs: [
      { name: 'campaignId', type: 'bytes32', internalType: 'bytes32' },
      { name: 'submissionId', type: 'bytes32', internalType: 'bytes32' },
      { name: 'recipient', type: 'address', internalType: 'address' },
      { name: 'amount', type: 'uint256', internalType: 'uint256' },
      { name: 'deadline', type: 'uint256', internalType: 'uint256' },
      { name: 'signature', type: 'bytes', internalType: 'bytes' },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'closeCampaign',
    inputs: [{ name: 'campaignId', type: 'bytes32', internalType: 'bytes32' }],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'cancelCampaign',
    inputs: [{ name: 'campaignId', type: 'bytes32', internalType: 'bytes32' }],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'refundUnusedBudget',
    inputs: [
      { name: 'campaignId', type: 'bytes32', internalType: 'bytes32' },
      { name: 'amount', type: 'uint256', internalType: 'uint256' },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'collectPlatformFee',
    inputs: [{ name: 'campaignId', type: 'bytes32', internalType: 'bytes32' }],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'availableRewardBalance',
    inputs: [{ name: 'campaignId', type: 'bytes32', internalType: 'bytes32' }],
    outputs: [{ name: '', type: 'uint256', internalType: 'uint256' }],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'setWhitelistedToken',
    inputs: [
      { name: 'token', type: 'address', internalType: 'address' },
      { name: 'allowed', type: 'bool', internalType: 'bool' },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'setPayoutSigner',
    inputs: [{ name: 'newPayoutSigner', type: 'address', internalType: 'address' }],
    outputs: [],
    stateMutability: 'nonpayable',
  },
] as const satisfies Abi;

export function toCampaignId(id: string) {
  return keccak256(stringToHex(id));
}

export function toSubmissionId(id: string) {
  return keccak256(stringToHex(id));
}
