import { AppKit, Blockchain } from '@circle-fin/app-kit';
import { createViemAdapterFromProvider } from '@circle-fin/adapter-viem-v2';
import { appEnv } from '../env.js';
import {
  calculateFundingTotal,
  hydrateQuests,
  type Quest,
  type Submission,
} from '../quest-arena.js';
import type {
  ArcBridgeExecutionRequest,
  ArcFundingReceipt,
  ArcPayoutReceipt,
  ArcSettlementAdapter,
  ArcSwapExecutionRequest,
  CampaignFundingQuote,
  ClaimRouteKind,
  ClaimSubmissionOptions,
} from './types.js';
import {
  createPublicClient,
  createWalletClient,
  custom,
  formatUnits,
  http,
  parseUnits,
  type Address,
  type EIP1193Provider,
  type Hex,
} from 'viem';
import { arcTestnet, resolveArcFeeParams } from './arc-network.js';
import { questRewardsEscrowAbi, toCampaignId, toQuestId, toSubmissionId } from './arc-escrow.js';
import { questClaimRouterAbi } from './arc-claim-router.js';
import {
  authorizeRewardClaim,
  cancelQuestInOrchestrator,
  completePaymentIntent,
  completeRewardClaim,
  fetchPublishedQuests,
  mergePublishedQuests,
  publishQuestToOrchestrator,
  requestPayoutIntent,
} from './orchestrator.js';
import {
  ARC_TESTNET_CHAIN_ID,
  assertSupportedClaimRoute,
  BASE_SEPOLIA_CHAIN_ID,
  ETHEREUM_SEPOLIA_CHAIN_ID,
  getArcTokenAddress,
} from './arc-routing.js';

const erc20Abi = [
  {
    type: 'function',
    name: 'approve',
    inputs: [
      { name: 'spender', type: 'address', internalType: 'address' },
      { name: 'amount', type: 'uint256', internalType: 'uint256' },
    ],
    outputs: [{ name: '', type: 'bool', internalType: 'bool' }],
    stateMutability: 'nonpayable',
  },
] as const;

const ARC_STABLECOIN_SERVICE_URL = 'https://api.circle.com/v1/stablecoinKits/swap';
const DEFAULT_SWAP_SLIPPAGE_BPS = 300;
const DEFAULT_BRIDGE_FINALITY_THRESHOLD = 65;
const MIN_BRIDGE_FEE_BUFFER = 1_000n;

type BrowserEthereumProvider = EIP1193Provider;

interface CircleSwapInstructionResponse {
  target: `0x${string}`;
  data: `0x${string}`;
  value: string;
  tokenIn: `0x${string}`;
  amountToApprove: string;
  tokenOut: `0x${string}`;
  minTokenOut: string;
}

interface CircleSwapTokenRecipientResponse {
  token: `0x${string}`;
  beneficiary: `0x${string}`;
}

interface CircleSwapExecutionParamsResponse {
  execId: string;
  deadline: string;
  metadata: Hex;
  tokens: CircleSwapTokenRecipientResponse[];
  instructions: CircleSwapInstructionResponse[];
}

interface CircleSwapResponse {
  tokenInAddress: `0x${string}`;
  tokenOutAddress: `0x${string}`;
  amount: string;
  stopLimit: string;
  estimatedAmount: string;
  transaction: {
    signature: Hex;
    executionParams: CircleSwapExecutionParamsResponse;
  };
}

function getEthereumProvider() {
  if (typeof window === 'undefined') {
    throw new Error('Arc funding is only available in the browser.');
  }

  const provider = (window as Window & { ethereum?: BrowserEthereumProvider }).ethereum;
  if (!provider) {
    throw new Error('No injected wallet found. Connect a wallet before funding on Arc.');
  }

  return provider;
}

async function ensureArcWallet() {
  const provider = getEthereumProvider();
  const chainId = `0x${appEnv.arc.chainId.toString(16)}`;

  try {
    await provider.request({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId }],
    });
  } catch (error) {
    const providerError = error as { code?: number };
    if (providerError.code !== 4902) {
      throw error;
    }

    await provider.request({
      method: 'wallet_addEthereumChain',
      params: [
        {
          chainId,
          chainName: 'Arc Testnet',
          rpcUrls: [appEnv.arc.rpcUrl],
          nativeCurrency: {
            name: 'USDC',
            symbol: 'USDC',
            decimals: 18,
          },
          blockExplorerUrls: ['https://testnet.arcscan.app'],
        },
      ],
    });
  }

  const walletClient = createWalletClient({
    chain: arcTestnet,
    transport: custom(provider),
  });

  const [account] = await walletClient.requestAddresses();
  if (!account) {
    throw new Error('Wallet is connected but no Arc account is available.');
  }

  return {
    provider,
    account,
    walletClient,
    publicClient: createPublicClient({
      chain: arcTestnet,
      transport: http(appEnv.arc.rpcUrl),
    }),
  };
}

function resolveAppKitChain(chainId: number) {
  switch (chainId) {
    case ARC_TESTNET_CHAIN_ID:
      return Blockchain.Arc_Testnet;
    case BASE_SEPOLIA_CHAIN_ID:
      return Blockchain.Base_Sepolia;
    case ETHEREUM_SEPOLIA_CHAIN_ID:
      return Blockchain.Ethereum_Sepolia;
    default:
      throw new Error(`Unsupported destination chain for Arc payout routing: ${chainId}.`);
  }
}

function resolveStablecoinServiceChain(chainId: number) {
  switch (chainId) {
    case ARC_TESTNET_CHAIN_ID:
      return 'Arc_Testnet';
    case BASE_SEPOLIA_CHAIN_ID:
      return 'Base_Sepolia';
    case ETHEREUM_SEPOLIA_CHAIN_ID:
      return 'Ethereum_Sepolia';
    default:
      throw new Error(`Unsupported chain for stablecoin route planning: ${chainId}.`);
  }
}

function requireKitKey() {
  if (!appEnv.arc.kitKey) {
    throw new Error('VITE_ARC_KIT_KEY is required for Arc swap and bridge route planning.');
  }

  return appEnv.arc.kitKey;
}

async function createStablecoinServiceSwap(params: {
  tokenInAddress: Address;
  tokenOutAddress: Address;
  amount: string;
  fromAddress: Address;
  toAddress: Address;
}) {
  const response = await fetch(ARC_STABLECOIN_SERVICE_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${requireKitKey()}`,
    },
    body: JSON.stringify({
      tokenInAddress: params.tokenInAddress,
      tokenInChain: resolveStablecoinServiceChain(appEnv.arc.chainId),
      tokenOutAddress: params.tokenOutAddress,
      tokenOutChain: resolveStablecoinServiceChain(appEnv.arc.chainId),
      fromAddress: params.fromAddress,
      toAddress: params.toAddress,
      amount: params.amount,
      slippageBps: DEFAULT_SWAP_SLIPPAGE_BPS,
    }),
  });

  if (!response.ok) {
    const details = await response.text().catch(() => '');
    throw new Error(`Arc stablecoin route planning failed (${response.status}): ${details || 'Unknown error'}`);
  }

  return response.json() as Promise<CircleSwapResponse>;
}

async function estimateBridgeMaxFee(params: {
  provider: BrowserEthereumProvider;
  recipient: Address;
  destinationChainId: number;
  amount: string;
}) {
  const adapter = await createViemAdapterFromProvider({ provider: params.provider });
  const kit = new AppKit();

  const estimate = await kit.estimateBridge({
    from: {
      adapter,
      chain: Blockchain.Arc_Testnet,
    },
    to: {
      chain: resolveAppKitChain(params.destinationChainId),
      recipientAddress: params.recipient,
      useForwarder: true,
    },
    amount: params.amount,
    token: 'USDC',
  });

  const totalFee = estimate.fees.reduce((sum, fee) => {
    if (!fee.amount) {
      return sum;
    }

    return sum + parseUnits(fee.amount, appEnv.arc.usdcDecimals);
  }, 0n);

  return totalFee + (totalFee / 10n) + MIN_BRIDGE_FEE_BUFFER;
}

async function buildSwapExecutionRequest(params: {
  quest: Quest;
  submission: Submission;
  payoutToken: Address;
  routerAddress: Address;
  routeKind: ClaimRouteKind;
}) {
  const tokenOutAddress = params.routeKind === 'swap-bridge' ? appEnv.arc.usdcAddress : params.payoutToken;
  const response = await createStablecoinServiceSwap({
    tokenInAddress: params.quest.rewardTokenAddress,
    tokenOutAddress,
    amount: params.submission.rewardUnits,
    fromAddress: params.routerAddress,
    toAddress: params.routerAddress,
  });

  return {
    swapRequest: {
      enabled: true,
      executeParams: {
        instructions: response.transaction.executionParams.instructions.map((instruction) => ({
          target: instruction.target,
          data: instruction.data,
          value: BigInt(instruction.value),
          tokenIn: instruction.tokenIn,
          amountToApprove: BigInt(instruction.amountToApprove),
          tokenOut: instruction.tokenOut,
          minTokenOut: BigInt(instruction.minTokenOut),
        })),
        tokens: response.transaction.executionParams.tokens.map((token) => ({
          token: token.token,
          beneficiary: token.beneficiary,
        })),
        execId: BigInt(response.transaction.executionParams.execId),
        deadline: BigInt(response.transaction.executionParams.deadline),
        metadata: response.transaction.executionParams.metadata,
      },
      signature: response.transaction.signature,
      tokenInAddress: response.tokenInAddress,
      inputAmount: BigInt(response.amount),
      expectedOutputToken: response.tokenOutAddress,
      minExpectedOutput: BigInt(response.stopLimit),
    } satisfies ArcSwapExecutionRequest,
    minOutputAmount: BigInt(response.stopLimit),
    estimatedOutputAmount: BigInt(response.estimatedAmount),
  };
}

async function buildRouteExecutionRequests(params: {
  provider: BrowserEthereumProvider;
  recipient: Address;
  quest: Quest;
  submission: Submission;
  routeKind: ClaimRouteKind;
  resolved: ClaimSubmissionOptions;
  claimRouterAddress: Address;
}) {
  const payoutToken = getArcTokenAddress(params.resolved.preferredPayoutTokenSymbol);

  if (params.routeKind === 'direct') {
    return {
      swapRequest: {
        enabled: false,
        executeParams: {
          instructions: [],
          tokens: [],
          execId: 0n,
          deadline: 0n,
          metadata: '0x',
        },
        signature: '0x',
        tokenInAddress: params.quest.rewardTokenAddress,
        inputAmount: 0n,
        expectedOutputToken: payoutToken,
        minExpectedOutput: 0n,
      } satisfies ArcSwapExecutionRequest,
      bridgeRequest: {
        enabled: false,
        maxFee: 0n,
        minFinalityThreshold: 0,
      } satisfies ArcBridgeExecutionRequest,
    };
  }

  if (params.routeKind === 'bridge') {
    const maxFee = await estimateBridgeMaxFee({
      provider: params.provider,
      recipient: params.recipient,
      destinationChainId: params.resolved.destinationChainId,
      amount: String(params.submission.reward),
    });

    return {
      swapRequest: {
        enabled: false,
        executeParams: {
          instructions: [],
          tokens: [],
          execId: 0n,
          deadline: 0n,
          metadata: '0x',
        },
        signature: '0x',
        tokenInAddress: params.quest.rewardTokenAddress,
        inputAmount: 0n,
        expectedOutputToken: payoutToken,
        minExpectedOutput: 0n,
      } satisfies ArcSwapExecutionRequest,
      bridgeRequest: {
        enabled: true,
        maxFee,
        minFinalityThreshold: DEFAULT_BRIDGE_FINALITY_THRESHOLD,
      } satisfies ArcBridgeExecutionRequest,
    };
  }

  const { swapRequest, estimatedOutputAmount } = await buildSwapExecutionRequest({
    quest: params.quest,
    submission: params.submission,
    payoutToken,
    routerAddress: params.claimRouterAddress,
    routeKind: params.routeKind,
  });

  if (params.routeKind === 'swap') {
    return {
      swapRequest,
      bridgeRequest: {
        enabled: false,
        maxFee: 0n,
        minFinalityThreshold: 0,
      } satisfies ArcBridgeExecutionRequest,
    };
  }

  const bridgeAmount = estimatedOutputAmount > 0n ? estimatedOutputAmount : swapRequest.minExpectedOutput;
  const bridgeAmountDecimal = bridgeAmount === 0n
    ? String(params.submission.reward)
    : formatUnits(bridgeAmount, appEnv.arc.usdcDecimals);

  const maxFee = await estimateBridgeMaxFee({
    provider: params.provider,
    recipient: params.recipient,
    destinationChainId: params.resolved.destinationChainId,
    amount: bridgeAmountDecimal,
  });

  return {
    swapRequest,
    bridgeRequest: {
      enabled: true,
      maxFee,
      minFinalityThreshold: DEFAULT_BRIDGE_FINALITY_THRESHOLD,
    } satisfies ArcBridgeExecutionRequest,
  };
}

export function createLocalArcSettlementAdapter(): ArcSettlementAdapter {
  return {
    quoteFunding(quest): CampaignFundingQuote {
      return {
        budgetAmount: quest.totalBudget,
        platformFeeAmount: quest.platformFeeAmount,
        totalAmount: calculateFundingTotal(quest.totalBudget, quest.rewardTokenDecimals),
        rewardTokenSymbol: quest.rewardTokenSymbol,
        gasTokenSymbol: 'USDC',
        settlementNetwork: 'arc',
      };
    },
    async fundQuest() {
      return {
        chainId: appEnv.arc.chainId,
        txHash: '',
        settlementNetwork: 'arc',
        escrowAddress: appEnv.arc.escrowAddress,
      };
    },
    async cancelPendingQuest() {
      return {
        chainId: appEnv.arc.chainId,
        txHash: '',
        settlementNetwork: 'arc',
        escrowAddress: appEnv.arc.escrowAddress,
      };
    },
    async claimApprovedSubmission(quest, _submission, options) {
      const { routeKind, options: resolved } = assertSupportedClaimRoute(quest, options);
      return {
        chainId: appEnv.arc.chainId,
        txHash: '',
        settlementNetwork: 'arc',
        escrowAddress: appEnv.arc.escrowAddress,
        claimRouterAddress: appEnv.arc.claimRouterAddress,
        destinationChainId: resolved.destinationChainId,
        payoutTokenSymbol: resolved.preferredPayoutTokenSymbol,
        routeKind,
      };
    },
    async syncQuests(quests, submissions) {
      return hydrateQuests(quests, submissions);
    },
  };
}

export function createHybridArcSettlementAdapter(): ArcSettlementAdapter {
  return {
    quoteFunding(quest) {
      return {
        budgetAmount: quest.totalBudget,
        platformFeeAmount: quest.platformFeeAmount,
        totalAmount: calculateFundingTotal(quest.totalBudget, quest.rewardTokenDecimals),
        rewardTokenSymbol: quest.rewardTokenSymbol,
        gasTokenSymbol: 'USDC',
        settlementNetwork: 'arc',
      };
    },
    async fundQuest(quest: Quest): Promise<ArcFundingReceipt> {
      if (!appEnv.arc.escrowAddress) {
        throw new Error('VITE_ARC_ESCROW_ADDRESS is required for hybrid Arc funding.');
      }

      const { account, walletClient, publicClient } = await ensureArcWallet();
      const budgetAmount = BigInt(quest.totalBudgetUnits);
      const platformFeeAmount = BigInt(quest.platformFeeAmountUnits);
      const totalAmount = budgetAmount + platformFeeAmount;
      const latestBlock = await publicClient.getBlock();
      const feeConfig = resolveArcFeeParams(latestBlock.baseFeePerGas ?? undefined);

      const approvalHash = await walletClient.writeContract({
        address: quest.rewardTokenAddress,
        abi: erc20Abi,
        functionName: 'approve',
        args: [appEnv.arc.escrowAddress as Address, totalAmount],
        account,
        chain: arcTestnet,
        ...feeConfig,
      });

      await publicClient.waitForTransactionReceipt({ hash: approvalHash });

      const txHash = await walletClient.writeContract({
        address: appEnv.arc.escrowAddress,
        abi: questRewardsEscrowAbi,
        functionName: 'fundQuest',
        args: [
          toQuestId(quest.id),
          0n,
          0n,
          toCampaignId(''),
          0,
          quest.rewardTokenAddress,
          BigInt(quest.rewardPerSubmissionUnits),
          BigInt(quest.maxParticipants),
          budgetAmount,
          platformFeeAmount,
          BigInt(Math.floor(new Date(quest.startDate).getTime() / 1000)),
          BigInt(Math.floor(new Date(quest.endDate).getTime() / 1000)),
        ],
        account,
        chain: arcTestnet,
        ...feeConfig,
      });

      await publicClient.waitForTransactionReceipt({ hash: txHash });

      const fundedQuest = {
        ...quest,
        arcFundingTxHash: txHash,
        status: 'pending_approval' as const,
      };
      await publishQuestToOrchestrator(fundedQuest);

      return {
        chainId: appEnv.arc.chainId,
        txHash,
        settlementNetwork: 'arc',
        escrowAddress: appEnv.arc.escrowAddress,
      };
    },
    async cancelPendingQuest(quest: Quest): Promise<ArcFundingReceipt> {
      if (!appEnv.arc.escrowAddress) {
        throw new Error('VITE_ARC_ESCROW_ADDRESS is required for hybrid Arc cancellation.');
      }

      const { account, walletClient, publicClient } = await ensureArcWallet();
      const latestBlock = await publicClient.getBlock();
      const feeConfig = resolveArcFeeParams(latestBlock.baseFeePerGas ?? undefined);

      const txHash = await walletClient.writeContract({
        address: appEnv.arc.escrowAddress,
        abi: questRewardsEscrowAbi,
        functionName: 'cancelQuest',
        args: [toQuestId(quest.id)],
        account,
        chain: arcTestnet,
        ...feeConfig,
      });

      await publicClient.waitForTransactionReceipt({ hash: txHash });
      await cancelQuestInOrchestrator({
        questId: quest.id,
        status: 'terminated',
      }).catch(() => undefined);

      return {
        chainId: appEnv.arc.chainId,
        txHash,
        settlementNetwork: 'arc',
        escrowAddress: appEnv.arc.escrowAddress,
      };
    },
    async claimApprovedSubmission(
      quest: Quest,
      submission: Submission,
      options?: Partial<ClaimSubmissionOptions>,
    ): Promise<ArcPayoutReceipt> {
      if (!appEnv.arc.escrowAddress) {
        throw new Error('VITE_ARC_ESCROW_ADDRESS is required for hybrid Arc claims.');
      }
      if (!appEnv.arc.claimRouterAddress) {
        throw new Error('VITE_ARC_CLAIM_ROUTER_ADDRESS is required for hybrid Arc claims.');
      }
      if (submission.payoutStatus !== 'claimable') {
        throw new Error('Reward is not claimable yet.');
      }

      const { routeKind, options: resolved } = assertSupportedClaimRoute(quest, options);
      const preferredPayoutToken = getArcTokenAddress(resolved.preferredPayoutTokenSymbol);
      const { provider, account, walletClient, publicClient } = await ensureArcWallet();
      const authorization = await authorizeRewardClaim({
        submissionId: submission.id,
        recipientAddress: account,
      });

      const { swapRequest, bridgeRequest } = await buildRouteExecutionRequests({
        provider,
        recipient: account,
        quest,
        submission,
        routeKind,
        resolved,
        claimRouterAddress: authorization.claimRouterAddress as Address,
      });

      const paymentIntentId = `payout_${crypto.randomUUID()}`;
      await requestPayoutIntent({
        intentId: paymentIntentId,
        questId: quest.id,
        submissionId: submission.id,
        recipient: account,
        sourceChainId: appEnv.arc.chainId,
        destinationChainId: resolved.destinationChainId,
        tokenIn: quest.rewardTokenAddress,
        tokenOut: preferredPayoutToken,
        amountIn: submission.rewardUnits,
        minAmountOut:
          swapRequest.enabled && swapRequest.minExpectedOutput > 0n
            ? swapRequest.minExpectedOutput.toString()
            : submission.rewardUnits,
      }).catch(() => undefined);

      await completePaymentIntent(paymentIntentId, {
        status: 'executing',
      }).catch(() => undefined);

      const latestBlock = await publicClient.getBlock();
      const feeConfig = resolveArcFeeParams(latestBlock.baseFeePerGas ?? undefined);

      const txHash = await walletClient.writeContract({
        address: authorization.claimRouterAddress as Address,
        abi: questClaimRouterAbi,
        functionName: 'claimReward',
        args: [
          toQuestId(quest.id),
          toSubmissionId(submission.id),
          account,
          BigInt(resolved.destinationChainId),
          preferredPayoutToken,
          {
            enabled: swapRequest.enabled,
            executeParams: {
              instructions: swapRequest.executeParams.instructions,
              tokens: swapRequest.executeParams.tokens,
              execId: swapRequest.executeParams.execId,
              deadline: swapRequest.executeParams.deadline,
              metadata: swapRequest.executeParams.metadata,
            },
            signature: swapRequest.signature,
            tokenInAddress: swapRequest.tokenInAddress,
            inputAmount: swapRequest.inputAmount,
            expectedOutputToken: swapRequest.expectedOutputToken,
            minExpectedOutput: swapRequest.minExpectedOutput,
          },
          {
            enabled: bridgeRequest.enabled,
            maxFee: bridgeRequest.maxFee,
            minFinalityThreshold: bridgeRequest.minFinalityThreshold,
          },
        ],
        account,
        chain: arcTestnet,
        ...feeConfig,
      });

      await publicClient.waitForTransactionReceipt({ hash: txHash });

      await completePaymentIntent(paymentIntentId, {
        status: 'completed',
        amountOut:
          swapRequest.enabled && swapRequest.minExpectedOutput > 0n
            ? swapRequest.minExpectedOutput.toString()
            : submission.rewardUnits,
        orchestratorTxHash: txHash,
      }).catch(() => undefined);

      await completeRewardClaim({
        submissionId: submission.id,
        arcPayoutTxHash: txHash,
      }).catch(() => undefined);

      return {
        chainId: appEnv.arc.chainId,
        txHash,
        settlementNetwork: 'arc',
        escrowAddress: authorization.escrowAddress,
        claimRouterAddress: authorization.claimRouterAddress,
        paymentIntentId,
        destinationChainId: resolved.destinationChainId,
        payoutTokenSymbol: resolved.preferredPayoutTokenSymbol,
        routeKind,
        bridgeTxHashes: bridgeRequest.enabled ? [txHash] : undefined,
      };
    },
    async syncQuests(quests, submissions) {
      const published = await fetchPublishedQuests().catch(() => [] as Quest[]);
      return mergePublishedQuests(quests, published, submissions);
    },
  };
}
