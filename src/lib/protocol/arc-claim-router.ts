import type { Abi } from 'viem';

export const questClaimRouterAbi = [
  {
    type: 'function',
    name: 'claimReward',
    inputs: [
      { name: 'questId', type: 'bytes32', internalType: 'bytes32' },
      { name: 'submissionId', type: 'bytes32', internalType: 'bytes32' },
      { name: 'recipient', type: 'address', internalType: 'address' },
      { name: 'destinationChainId', type: 'uint256', internalType: 'uint256' },
      { name: 'preferredPayoutToken', type: 'address', internalType: 'address' },
      {
        name: 'swapRequest',
        type: 'tuple',
        internalType: 'struct QuestClaimRouter.SwapExecutionRequest',
        components: [
          { name: 'enabled', type: 'bool', internalType: 'bool' },
          {
            name: 'executeParams',
            type: 'tuple',
            internalType: 'struct IArcAdapterContract.ExecutionParams',
            components: [
              {
                name: 'instructions',
                type: 'tuple[]',
                internalType: 'struct IArcAdapterContract.Instruction[]',
                components: [
                  { name: 'target', type: 'address', internalType: 'address' },
                  { name: 'data', type: 'bytes', internalType: 'bytes' },
                  { name: 'value', type: 'uint256', internalType: 'uint256' },
                  { name: 'tokenIn', type: 'address', internalType: 'address' },
                  { name: 'amountToApprove', type: 'uint256', internalType: 'uint256' },
                  { name: 'tokenOut', type: 'address', internalType: 'address' },
                  { name: 'minTokenOut', type: 'uint256', internalType: 'uint256' },
                ],
              },
              {
                name: 'tokens',
                type: 'tuple[]',
                internalType: 'struct IArcAdapterContract.TokenRecipient[]',
                components: [
                  { name: 'token', type: 'address', internalType: 'address' },
                  { name: 'beneficiary', type: 'address', internalType: 'address' },
                ],
              },
              { name: 'execId', type: 'uint256', internalType: 'uint256' },
              { name: 'deadline', type: 'uint256', internalType: 'uint256' },
              { name: 'metadata', type: 'bytes', internalType: 'bytes' },
            ],
          },
          { name: 'signature', type: 'bytes', internalType: 'bytes' },
          { name: 'tokenInAddress', type: 'address', internalType: 'address' },
          { name: 'inputAmount', type: 'uint256', internalType: 'uint256' },
          { name: 'expectedOutputToken', type: 'address', internalType: 'address' },
          { name: 'minExpectedOutput', type: 'uint256', internalType: 'uint256' },
        ],
      },
      {
        name: 'bridgeRequest',
        type: 'tuple',
        internalType: 'struct QuestClaimRouter.BridgeExecutionRequest',
        components: [
          { name: 'enabled', type: 'bool', internalType: 'bool' },
          { name: 'maxFee', type: 'uint256', internalType: 'uint256' },
          { name: 'minFinalityThreshold', type: 'uint32', internalType: 'uint32' },
        ],
      },
    ],
    outputs: [{ name: 'routeId', type: 'bytes32', internalType: 'bytes32' }],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'previewRoute',
    inputs: [
      { name: 'questId', type: 'bytes32', internalType: 'bytes32' },
      { name: 'submissionId', type: 'bytes32', internalType: 'bytes32' },
      { name: 'destinationChainId', type: 'uint256', internalType: 'uint256' },
      { name: 'preferredPayoutToken', type: 'address', internalType: 'address' },
    ],
    outputs: [
      { name: 'routeKind', type: 'uint8', internalType: 'enum QuestClaimRouter.RouteKind' },
      { name: 'fundingToken', type: 'address', internalType: 'address' },
      { name: 'amount', type: 'uint256', internalType: 'uint256' },
    ],
    stateMutability: 'view',
  },
] as const satisfies Abi;
