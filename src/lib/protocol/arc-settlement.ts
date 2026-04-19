import { AppKit, Blockchain, BridgeChain } from '@circle-fin/app-kit';
import { createViemAdapterFromProvider } from '@circle-fin/adapter-viem-v2';
import {
  ArbitrumSepolia as AppKitArbitrumSepolia,
  BaseSepolia as AppKitBaseSepolia,
  EthereumSepolia as AppKitEthereumSepolia,
} from '@circle-fin/app-kit/chains';
import { appEnv } from '../env.js';
import {
  calculateFundingTotal,
  hydrateQuests,
  type Quest,
  type Submission,
} from '../quest-arena.js';
import type { Campaign, ReviewMethod } from '../types/platform.js';
import type {
  ArcBridgeExecutionRequest,
  ArcFundingReceipt,
  ArcPayoutReceipt,
  ArcSettlementAdapter,
  ArcSwapExecutionRequest,
  CampaignFundingQuote,
  ClaimRouteKind,
  ClaimSubmissionOptions,
  FundingProgressReporter,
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
  type Chain,
} from 'viem';
import { arbitrumSepolia, baseSepolia, sepolia } from 'viem/chains';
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
  requestFundingIntent,
  requestPayoutIntent,
  settleFundingIntent,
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

interface FundingSourceChainConfig {
  chainId: number;
  label: string;
  appKitChain: BridgeChain;
  walletChain: Chain;
  usdcAddress: Address;
}

interface FundingStepResult {
  txHashes: `0x${string}`[];
}

interface FundingBridgePlan {
  sourceAmountUnits: bigint;
  sourceAmountDecimal: string;
  expectedMintUnits: bigint;
  forwarderFeeUnits: bigint;
  providerFeeUnits: bigint;
}

const FUNDING_SOURCE_CHAIN_CONFIGS: Record<number, FundingSourceChainConfig> = {
  [BASE_SEPOLIA_CHAIN_ID]: {
    chainId: BASE_SEPOLIA_CHAIN_ID,
    label: 'Base Sepolia',
    appKitChain: BridgeChain.Base_Sepolia,
    walletChain: baseSepolia,
    usdcAddress: AppKitBaseSepolia.usdcAddress as Address,
  },
  [ETHEREUM_SEPOLIA_CHAIN_ID]: {
    chainId: ETHEREUM_SEPOLIA_CHAIN_ID,
    label: 'Ethereum Sepolia',
    appKitChain: BridgeChain.Ethereum_Sepolia,
    walletChain: sepolia,
    usdcAddress: AppKitEthereumSepolia.usdcAddress as Address,
  },
  [421_614]: {
    chainId: 421_614,
    label: 'Arbitrum Sepolia',
    appKitChain: BridgeChain.Arbitrum_Sepolia,
    walletChain: arbitrumSepolia,
    usdcAddress: AppKitArbitrumSepolia.usdcAddress as Address,
  },
};

function reportFundingProgress(onProgress: FundingProgressReporter | undefined, message: string) {
  onProgress?.(message);
}

function parseBridgeFeeUnits(amount: string | null | undefined) {
  if (!amount) {
    return 0n;
  }

  return parseUnits(amount, appEnv.arc.usdcDecimals);
}

function encodeReviewMethod(reviewMethod: ReviewMethod) {
  switch (reviewMethod) {
    case 'automated':
      return 1;
    case 'both':
      return 2;
    default:
      return 0;
  }
}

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

async function ensureWalletOnChain(chain: Chain) {
  const provider = getEthereumProvider();
  const chainId = `0x${chain.id.toString(16)}`;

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
          chainName: chain.name,
          rpcUrls: chain.rpcUrls.default.http,
          nativeCurrency: chain.nativeCurrency,
          blockExplorerUrls: chain.blockExplorers?.default?.url ? [chain.blockExplorers.default.url] : undefined,
        },
      ],
    });
  }

  const walletClient = createWalletClient({
    chain,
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
      chain,
      transport: http(chain.rpcUrls.default.http[0]),
    }),
  };
}

async function ensureArcWallet() {
  return ensureWalletOnChain(arcTestnet);
}

function resolveFundingSourceChain(chainId: number) {
  const chain = FUNDING_SOURCE_CHAIN_CONFIGS[chainId];
  if (!chain) {
    throw new Error(`Unsupported funding source chain ${chainId}. Choose Base Sepolia, Ethereum Sepolia, or Arbitrum Sepolia.`);
  }

  return chain;
}

function getFundingTargetUnits(target: Quest | Campaign) {
  const rewardDecimals = target.rewardTokenDecimals;
  if ('platformFeeAmountUnits' in target) {
    const totalUnits = BigInt(target.totalBudgetUnits) + BigInt(target.platformFeeAmountUnits);
    return {
      rewardTokenSymbol: target.rewardTokenSymbol,
      rewardTokenAddress: target.rewardTokenAddress as Address,
      rewardTokenDecimals: rewardDecimals,
      totalUnits,
      totalAmountDecimal: formatUnits(totalUnits, rewardDecimals),
    };
  }

  const platformFeeUnits = parseUnits(
    Number((target.totalBudget * 0.02).toFixed(rewardDecimals)).toString(),
    rewardDecimals,
  );
  const totalUnits = BigInt(target.totalBudgetUnits) + platformFeeUnits;
  return {
    rewardTokenSymbol: target.rewardTokenSymbol as Quest['rewardTokenSymbol'],
    rewardTokenAddress: target.rewardTokenAddress as Address,
    rewardTokenDecimals: rewardDecimals,
    totalUnits,
    totalAmountDecimal: formatUnits(totalUnits, rewardDecimals),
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

function extractSuccessfulStepTxHashes(result: { steps?: Array<{ state?: string; txHash?: string }> }): `0x${string}`[] {
  const txHashes = (result.steps ?? [])
    .filter((step): step is { state: string; txHash: `0x${string}` } => step.state === 'success' && Boolean(step.txHash))
    .map((step) => step.txHash);

  const forwardTxHashes = (result.steps ?? [])
    .flatMap((step) => {
      if (step.state !== 'success') {
        return [];
      }

      const data = (step as { data?: { forwardTxHash?: string | null } }).data;
      if (!data?.forwardTxHash) {
        return [];
      }

      return [data.forwardTxHash as `0x${string}`];
    });

  return Array.from(new Set([...txHashes, ...forwardTxHashes]));
}

function buildBridgeFailureMessage(result: { state?: string; steps?: Array<{ name?: string; state?: string; errorMessage?: string }> }) {
  const failedStep = result.steps?.find((step) => step.state === 'error');
  if (!failedStep) {
    return `Bridge transfer ended in state ${result.state ?? 'unknown'}.`;
  }

  return failedStep.errorMessage
    ? `${failedStep.name ?? 'Bridge step'} failed: ${failedStep.errorMessage}`
    : `${failedStep.name ?? 'Bridge step'} failed during the App Kit transfer.`;
}

async function executeFundingBridge(params: {
  sourceChainId: number;
  amount: string;
  recipient: Address;
  onProgress?: FundingProgressReporter;
}) {
  const provider = getEthereumProvider();
  const sourceChain = resolveFundingSourceChain(params.sourceChainId);
  const adapter = await createViemAdapterFromProvider({ provider });
  const kit = new AppKit();

  kit.on('*', (payload) => {
    if (typeof payload?.method !== 'string') {
      return;
    }

    const step = String(payload.method).replace(/^bridge\./, '');
    const prettyStep = step.charAt(0).toUpperCase() + step.slice(1);
    reportFundingProgress(params.onProgress, `Bridge step: ${prettyStep}`);
  });

  reportFundingProgress(params.onProgress, `Bridging ${params.amount} USDC from ${sourceChain.label} to Arc...`);
  const result = await kit.bridge({
    from: { adapter, chain: sourceChain.appKitChain },
    to: {
      chain: BridgeChain.Arc_Testnet,
      recipientAddress: params.recipient,
      useForwarder: true,
    },
    amount: params.amount,
    token: 'USDC',
    config: {
      transferSpeed: 'FAST',
    },
  });

  if (result.state !== 'success') {
    throw new Error(buildBridgeFailureMessage(result));
  }

  reportFundingProgress(params.onProgress, 'Bridge completed on Arc.');

  return {
    txHashes: extractSuccessfulStepTxHashes(result),
  } satisfies FundingStepResult;
}

async function createFundingBridgePlan(params: {
  sourceChainId: number;
  targetAmountUnits: bigint;
  recipient: Address;
  onProgress?: FundingProgressReporter;
}) {
  const provider = getEthereumProvider();
  const sourceChain = resolveFundingSourceChain(params.sourceChainId);
  const adapter = await createViemAdapterFromProvider({ provider });
  const kit = new AppKit();

  let sourceAmountUnits = params.targetAmountUnits;
  let bestPlan: FundingBridgePlan | null = null;

  reportFundingProgress(params.onProgress, `Estimating forwarded bridge from ${sourceChain.label} to Arc...`);

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const sourceAmountDecimal = formatUnits(sourceAmountUnits, appEnv.arc.usdcDecimals);
    const estimate = await kit.estimateBridge({
      from: { adapter, chain: sourceChain.appKitChain },
      to: {
        chain: BridgeChain.Arc_Testnet,
        recipientAddress: params.recipient,
        useForwarder: true,
      },
      amount: sourceAmountDecimal,
      token: 'USDC',
      config: {
        transferSpeed: 'FAST',
      },
    });

    const providerFeeUnits = parseBridgeFeeUnits(estimate.fees.find((fee) => fee.type === 'provider')?.amount);
    const forwarderFeeUnits = parseBridgeFeeUnits(estimate.fees.find((fee) => fee.type === 'forwarder')?.amount);
    const totalFeeUnits = providerFeeUnits + forwarderFeeUnits;
    const expectedMintUnits = sourceAmountUnits > totalFeeUnits ? sourceAmountUnits - totalFeeUnits : 0n;

    bestPlan = {
      sourceAmountUnits,
      sourceAmountDecimal,
      expectedMintUnits,
      forwarderFeeUnits,
      providerFeeUnits,
    };

    if (expectedMintUnits >= params.targetAmountUnits) {
      if (providerFeeUnits > 0n) {
        reportFundingProgress(
          params.onProgress,
          `Estimated bridge provider fee: ${formatUnits(providerFeeUnits, appEnv.arc.usdcDecimals)} USDC`,
        );
      }
      if (forwarderFeeUnits > 0n) {
        reportFundingProgress(
          params.onProgress,
          `Estimated forwarder fee: ${formatUnits(forwarderFeeUnits, appEnv.arc.usdcDecimals)} USDC`,
        );
      }
      return bestPlan;
    }

    sourceAmountUnits += params.targetAmountUnits - expectedMintUnits;
  }

  if (!bestPlan) {
    throw new Error('Unable to estimate a forwarded Arc funding bridge.');
  }

  if (bestPlan.expectedMintUnits < params.targetAmountUnits) {
    throw new Error('Forwarded bridge estimate could not cover the required Arc funding amount.');
  }

  return bestPlan;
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
      if (quest.campaignId) {
        return {
          budgetAmount: 0,
          platformFeeAmount: 0,
          totalAmount: 0,
          rewardTokenSymbol: quest.rewardTokenSymbol,
          gasTokenSymbol: 'USDC',
          settlementNetwork: 'arc',
        };
      }

      return {
        budgetAmount: quest.totalBudget,
        platformFeeAmount: quest.platformFeeAmount,
        totalAmount: calculateFundingTotal(quest.totalBudget, quest.rewardTokenDecimals),
        rewardTokenSymbol: quest.rewardTokenSymbol,
        gasTokenSymbol: 'USDC',
        settlementNetwork: 'arc',
      };
    },
    quoteCampaignFunding(campaign): CampaignFundingQuote {
      return {
        budgetAmount: campaign.totalBudget,
        platformFeeAmount: Number((campaign.totalBudget * 0.02).toFixed(campaign.rewardTokenDecimals)),
        totalAmount: calculateFundingTotal(campaign.totalBudget, campaign.rewardTokenDecimals),
        rewardTokenSymbol: campaign.rewardTokenSymbol as CampaignFundingQuote['rewardTokenSymbol'],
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
    async fundCampaign() {
      return {
        chainId: appEnv.arc.chainId,
        txHash: '',
        settlementNetwork: 'arc',
        escrowAddress: appEnv.arc.escrowAddress,
      };
    },
    async bridgeFundQuest() {
      throw new Error('Cross-chain funding is only available in hybrid runtime.');
    },
    async bridgeFundCampaign() {
      throw new Error('Cross-chain funding is only available in hybrid runtime.');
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
  const fundQuestOnArc = async (quest: Quest): Promise<ArcFundingReceipt> => {
    if (!appEnv.arc.escrowAddress) {
      throw new Error('VITE_ARC_ESCROW_ADDRESS is required for hybrid Arc funding.');
    }

    const { account, walletClient, publicClient } = await ensureArcWallet();
    const budgetAmount = BigInt(quest.totalBudgetUnits);
    const platformFeeAmount = BigInt(quest.platformFeeAmountUnits);
    const totalAmount = budgetAmount + platformFeeAmount;
    const latestBlock = await publicClient.getBlock();
    const feeConfig = resolveArcFeeParams(latestBlock.baseFeePerGas ?? undefined);
    const usesCampaignBudget = Boolean(quest.campaignId);

    if (!usesCampaignBudget) {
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
    }

    const txHash = await walletClient.writeContract({
      address: appEnv.arc.escrowAddress,
      abi: questRewardsEscrowAbi,
      functionName: 'fundQuest',
      args: [
        toQuestId(quest.id),
        BigInt(quest.ownerIdentityId),
        quest.spaceId ? BigInt(quest.spaceId) : 0n,
        toCampaignId(quest.campaignId ?? ''),
        encodeReviewMethod(quest.reviewMethod),
        quest.rewardTokenAddress,
        BigInt(quest.rewardPerSubmissionUnits),
        BigInt(quest.maxParticipants),
        usesCampaignBudget ? 0n : budgetAmount,
        usesCampaignBudget ? 0n : platformFeeAmount,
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
  };

  const fundCampaignOnArc = async (campaign: Campaign): Promise<ArcFundingReceipt> => {
    if (!appEnv.arc.escrowAddress) {
      throw new Error('VITE_ARC_ESCROW_ADDRESS is required for hybrid Arc funding.');
    }

    const { account, walletClient, publicClient } = await ensureArcWallet();
    const budgetAmount = BigInt(campaign.totalBudgetUnits);
    const platformFeeAmount = BigInt(parseUnits(
      Number((campaign.totalBudget * 0.02).toFixed(campaign.rewardTokenDecimals)).toString(),
      campaign.rewardTokenDecimals,
    ));
    const totalAmount = budgetAmount + platformFeeAmount;
    const latestBlock = await publicClient.getBlock();
    const feeConfig = resolveArcFeeParams(latestBlock.baseFeePerGas ?? undefined);

    const approvalHash = await walletClient.writeContract({
      address: campaign.rewardTokenAddress as Address,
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
      functionName: 'fundCampaign',
      args: [
        toCampaignId(campaign.id),
        BigInt(campaign.ownerIdentityId),
        BigInt(campaign.spaceId),
        campaign.rewardTokenAddress as Address,
        budgetAmount,
        platformFeeAmount,
        BigInt(Math.floor(new Date(campaign.startDate).getTime() / 1000)),
        BigInt(Math.floor(new Date(campaign.endDate).getTime() / 1000)),
      ],
      account,
      chain: arcTestnet,
      ...feeConfig,
    });

    await publicClient.waitForTransactionReceipt({ hash: txHash });

    return {
      chainId: appEnv.arc.chainId,
      txHash,
      settlementNetwork: 'arc',
      escrowAddress: appEnv.arc.escrowAddress,
    };
  };

  const bridgeFundTarget = async (
    target: Quest | Campaign,
    targetType: 'quest' | 'campaign',
    sourceChainId: number,
    onProgress?: FundingProgressReporter,
  ): Promise<ArcFundingReceipt> => {
    if ('campaignId' in target && target.campaignId) {
      throw new Error('Campaign-linked quests inherit budget from their campaign pool and cannot run a separate cross-chain funding route.');
    }

    const sourceChain = resolveFundingSourceChain(sourceChainId);
    const { account } = await ensureWalletOnChain(sourceChain.walletChain);
    const paymentIntentId = `fund_${crypto.randomUUID()}`;
    const targetConfig = getFundingTargetUnits(target);
    if (targetConfig.rewardTokenSymbol !== 'USDC') {
      throw new Error('Direct cross-chain funding currently supports USDC-funded quests and campaigns only. EURC funding still needs escrow-side conversion logic.');
    }
    if (!appEnv.arc.fundingRouterAddress) {
      throw new Error('VITE_ARC_FUNDING_ROUTER_ADDRESS is required for direct cross-chain funding.');
    }

    const targetAmountUnits = targetConfig.totalUnits;
    const bridgePlan = await createFundingBridgePlan({
      sourceChainId,
      targetAmountUnits,
      recipient: appEnv.arc.fundingRouterAddress,
      onProgress,
    });

    await requestFundingIntent({
      intentId: paymentIntentId,
      targetId: target.id,
      targetType,
      requesterIdentityId: Number(target.ownerIdentityId),
      requesterWallet: account,
      beneficiary: appEnv.arc.fundingRouterAddress,
      sourceChainId,
      destinationChainId: appEnv.arc.chainId,
      tokenIn: sourceChain.usdcAddress,
      tokenOut: appEnv.arc.usdcAddress,
      amountIn: bridgePlan.sourceAmountUnits.toString(),
      minAmountOut: targetAmountUnits.toString(),
      quest: targetType === 'quest' ? target as Quest : undefined,
      campaign: targetType === 'campaign' ? target as Campaign : undefined,
    });

    await completePaymentIntent(paymentIntentId, {
      status: 'executing',
    }).catch(() => undefined);

    let bridgeCompleted = false;
    try {
      const bridge = await executeFundingBridge({
        sourceChainId,
        amount: bridgePlan.sourceAmountDecimal,
        recipient: appEnv.arc.fundingRouterAddress,
        onProgress,
      });
      bridgeCompleted = true;

      reportFundingProgress(onProgress, `Assigning forwarded USDC into the ${targetType} budget on Arc...`);
      const settlement = targetType === 'campaign'
        ? await settleFundingIntent(paymentIntentId, {
            targetType: 'campaign',
            amountOut: bridgePlan.expectedMintUnits.toString(),
            bridgeTxHashes: bridge.txHashes,
            campaign: target as Campaign,
          })
        : await settleFundingIntent(paymentIntentId, {
            targetType: 'quest',
            amountOut: bridgePlan.expectedMintUnits.toString(),
            bridgeTxHashes: bridge.txHashes,
            quest: target as Quest,
          });

      reportFundingProgress(onProgress, `Cross-chain funding completed for this ${targetType}.`);

      return {
        txHash: settlement.orchestratorTxHash,
        chainId: appEnv.arc.chainId,
        settlementNetwork: 'arc',
        escrowAddress: appEnv.arc.escrowAddress,
        paymentIntentId,
        sourceChainId,
        bridgeTxHashes: bridge.txHashes,
      };
    } catch (error) {
      await completePaymentIntent(paymentIntentId, {
        status: 'failed',
        failureReason: error instanceof Error ? error.message : 'Cross-chain funding failed.',
      }).catch(() => undefined);
      const detail = error instanceof Error ? error.message : 'Cross-chain funding failed.';
      if (bridgeCompleted) {
        throw new Error(`Cross-chain funding reached Arc but the backend relay still needs to finish task assignment for intent ${paymentIntentId}. ${detail}`);
      }
      throw new Error(detail);
    }
  };

  return {
    quoteFunding(quest) {
      if (quest.campaignId) {
        return {
          budgetAmount: 0,
          platformFeeAmount: 0,
          totalAmount: 0,
          rewardTokenSymbol: quest.rewardTokenSymbol,
          gasTokenSymbol: 'USDC',
          settlementNetwork: 'arc',
        };
      }

      return {
        budgetAmount: quest.totalBudget,
        platformFeeAmount: quest.platformFeeAmount,
        totalAmount: calculateFundingTotal(quest.totalBudget, quest.rewardTokenDecimals),
        rewardTokenSymbol: quest.rewardTokenSymbol,
        gasTokenSymbol: 'USDC',
        settlementNetwork: 'arc',
      };
    },
    quoteCampaignFunding(campaign) {
      return {
        budgetAmount: campaign.totalBudget,
        platformFeeAmount: Number((campaign.totalBudget * 0.02).toFixed(campaign.rewardTokenDecimals)),
        totalAmount: calculateFundingTotal(campaign.totalBudget, campaign.rewardTokenDecimals),
        rewardTokenSymbol: campaign.rewardTokenSymbol as CampaignFundingQuote['rewardTokenSymbol'],
        gasTokenSymbol: 'USDC',
        settlementNetwork: 'arc',
      };
    },
    async fundQuest(quest: Quest): Promise<ArcFundingReceipt> {
      return fundQuestOnArc(quest);
    },
    async fundCampaign(campaign: Campaign): Promise<ArcFundingReceipt> {
      return fundCampaignOnArc(campaign);
    },
    async bridgeFundQuest(quest: Quest, sourceChainId: number, onProgress?: FundingProgressReporter): Promise<ArcFundingReceipt> {
      return bridgeFundTarget(quest, 'quest', sourceChainId, onProgress);
    },
    async bridgeFundCampaign(campaign: Campaign, sourceChainId: number, onProgress?: FundingProgressReporter): Promise<ArcFundingReceipt> {
      return bridgeFundTarget(campaign, 'campaign', sourceChainId, onProgress);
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
