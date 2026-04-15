import { appEnv } from '../env.js';
import {
  calculateFundingTotal,
  hydrateQuests,
  type Quest,
  type Submission,
} from '../quest-arena.js';
import type {
  ArcFundingReceipt,
  ArcPayoutReceipt,
  ArcSettlementAdapter,
  CampaignFundingQuote,
} from './types.js';
import {
  createPublicClient,
  createWalletClient,
  custom,
  http,
  type Address,
} from 'viem';
import { arcTestnet, resolveArcFeeParams } from './arc-network.js';
import { questRewardsEscrowAbi, toCampaignId, toQuestId, toSubmissionId } from './arc-escrow.js';
import {
  authorizeRewardClaim,
  cancelQuestInOrchestrator,
  completeRewardClaim,
  fetchPublishedQuests,
  mergePublishedQuests,
  publishQuestToOrchestrator,
} from './orchestrator.js';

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

interface BrowserEthereumProvider {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>;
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
    account,
    walletClient,
    publicClient: createPublicClient({
      chain: arcTestnet,
      transport: http(appEnv.arc.rpcUrl),
    }),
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
    async claimApprovedSubmission() {
      return {
        chainId: appEnv.arc.chainId,
        txHash: '',
        settlementNetwork: 'arc',
        escrowAddress: appEnv.arc.escrowAddress,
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
    async claimApprovedSubmission(quest: Quest, submission: Submission): Promise<ArcPayoutReceipt> {
      if (!appEnv.arc.escrowAddress) {
        throw new Error('VITE_ARC_ESCROW_ADDRESS is required for hybrid Arc claims.');
      }
      if (submission.payoutStatus !== 'claimable') {
        throw new Error('Reward is not claimable yet.');
      }

      const { account, walletClient, publicClient } = await ensureArcWallet();
      const authorization = await authorizeRewardClaim({
        submissionId: submission.id,
        recipientAddress: account,
      });
      const latestBlock = await publicClient.getBlock();
      const feeConfig = resolveArcFeeParams(latestBlock.baseFeePerGas ?? undefined);

      const txHash = await walletClient.writeContract({
        address: authorization.escrowAddress as Address,
        abi: questRewardsEscrowAbi,
        functionName: 'releaseReward',
        args: [
          toQuestId(quest.id),
          toSubmissionId(submission.id),
        ],
        account,
        chain: arcTestnet,
        ...feeConfig,
      });

      await publicClient.waitForTransactionReceipt({ hash: txHash });
      await completeRewardClaim({
        submissionId: submission.id,
        arcPayoutTxHash: txHash,
      }).catch(() => undefined);

      return {
        chainId: appEnv.arc.chainId,
        txHash,
        settlementNetwork: 'arc',
        escrowAddress: authorization.escrowAddress,
      };
    },
    async syncQuests(quests, submissions) {
      const published = await fetchPublishedQuests().catch(() => []);
      return mergePublishedQuests(quests, published, submissions);
    },
  };
}
