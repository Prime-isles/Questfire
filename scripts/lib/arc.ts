import fs from 'node:fs';
import path from 'node:path';
import solc from 'solc';
import {
  createPublicClient,
  createWalletClient,
  encodeFunctionData,
  http,
  keccak256,
  stringToHex,
  type Address,
  type Abi,
  type Hex,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { arcTestnet, resolveArcFeeParams } from '../../src/lib/protocol/arc-network.js';
import { resolveRequiredArcDeploymentEnv } from './env.js';
import { readArcDeployment } from './deployments.js';

const ARC_TESTNET_BRIDGE_CONTRACT = '0xC5567a5E3370d4DBfB0540025078e283e36A363d' as Address;
const ARC_TESTNET_ADAPTER_CONTRACT = '0xBBD70b01a1CAbc96d5b7b129Ae1AAabdf50dd40b' as Address;

function buildCompilerInput() {
  const contractsDir = path.join(process.cwd(), 'contracts', 'arc');
  const registryPath = path.join(contractsDir, 'QuestFireRegistry.sol');
  const escrowPath = path.join(contractsDir, 'QuestRewardsEscrow.sol');
  const claimRouterPath = path.join(contractsDir, 'QuestClaimRouter.sol');
  const fundingRouterPath = path.join(contractsDir, 'QuestFundingRouter.sol');

  return {
    language: 'Solidity',
    sources: {
      'QuestFireRegistry.sol': {
        content: fs.readFileSync(registryPath, 'utf8'),
      },
      'QuestRewardsEscrow.sol': {
        content: fs.readFileSync(escrowPath, 'utf8'),
      },
      'QuestClaimRouter.sol': {
        content: fs.readFileSync(claimRouterPath, 'utf8'),
      },
      'QuestFundingRouter.sol': {
        content: fs.readFileSync(fundingRouterPath, 'utf8'),
      },
    },
    settings: {
      optimizer: {
        enabled: true,
        runs: 200,
      },
      viaIR: true,
      outputSelection: {
        '*': {
          '*': ['abi', 'evm.bytecode'],
        },
      },
    },
  };
}

function toFundingIntentId(id: string) {
  return keccak256(stringToHex(id));
}

export function createArcClients(privateKey: `0x${string}`) {
  const account = privateKeyToAccount(privateKey);
  const transport = http(resolveRequiredArcDeploymentEnv().rpcUrl);

  return {
    account,
    publicClient: createPublicClient({
      chain: arcTestnet,
      transport,
    }),
    walletClient: createWalletClient({
      account,
      chain: arcTestnet,
      transport,
    }),
  };
}

export function compileArcContracts() {
  const output = JSON.parse(solc.compile(JSON.stringify(buildCompilerInput()))) as {
    contracts?: Record<string, Record<string, { abi: Abi; evm: { bytecode: { object: string } } }>>;
    errors?: Array<{ severity: string; formattedMessage: string }>;
  };

  const errors = output.errors?.filter((error) => error.severity === 'error') ?? [];
  if (errors.length > 0) {
    throw new Error(errors.map((error) => error.formattedMessage).join('\n'));
  }

  const registry = output.contracts?.['QuestFireRegistry.sol']?.QuestFireRegistry;
  const escrow = output.contracts?.['QuestRewardsEscrow.sol']?.QuestRewardsEscrow;
  const claimRouter = output.contracts?.['QuestClaimRouter.sol']?.QuestClaimRouter;
  const fundingRouter = output.contracts?.['QuestFundingRouter.sol']?.QuestFundingRouter;

  if (!registry || !escrow || !claimRouter || !fundingRouter) {
    throw new Error('Failed to compile Arc V2 contracts.');
  }

  return {
    registry: {
      abi: registry.abi,
      bytecode: `0x${registry.evm.bytecode.object}` as Hex,
    },
    escrow: {
      abi: escrow.abi,
      bytecode: `0x${escrow.evm.bytecode.object}` as Hex,
    },
    claimRouter: {
      abi: claimRouter.abi,
      bytecode: `0x${claimRouter.evm.bytecode.object}` as Hex,
    },
    fundingRouter: {
      abi: fundingRouter.abi,
      bytecode: `0x${fundingRouter.evm.bytecode.object}` as Hex,
    },
  };
}

export async function deployArcProtocol() {
  const env = resolveRequiredArcDeploymentEnv();
  const { registry, escrow, claimRouter, fundingRouter } = compileArcContracts();
  const { account, publicClient, walletClient } = createArcClients(env.deployerPrivateKey);
  const latestBlock = await publicClient.getBlock();
  const feeConfig = resolveArcFeeParams(latestBlock.baseFeePerGas ?? undefined);
  const whitelistedTokens = [env.usdcAddress, env.eurcAddress].filter(Boolean) as Address[];

  const registryHash = await walletClient.deployContract({
    abi: registry.abi,
    bytecode: registry.bytecode,
    args: [account.address],
    ...feeConfig,
  });
  const registryReceipt = await publicClient.waitForTransactionReceipt({ hash: registryHash });
  if (!registryReceipt.contractAddress) {
    throw new Error(`Arc registry deployment failed: ${registryHash}`);
  }

  const escrowHash = await walletClient.deployContract({
    abi: escrow.abi,
    bytecode: escrow.bytecode,
    args: [account.address, registryReceipt.contractAddress, whitelistedTokens],
    ...feeConfig,
  });
  const escrowReceipt = await publicClient.waitForTransactionReceipt({ hash: escrowHash });
  if (!escrowReceipt.contractAddress) {
    throw new Error(`Arc escrow deployment failed: ${escrowHash}`);
  }

  const claimRouterHash = await walletClient.deployContract({
    abi: claimRouter.abi,
    bytecode: claimRouter.bytecode,
    args: [
      account.address,
      escrowReceipt.contractAddress,
      ARC_TESTNET_ADAPTER_CONTRACT,
      ARC_TESTNET_BRIDGE_CONTRACT,
      env.usdcAddress,
    ],
    ...feeConfig,
  });
  const claimRouterReceipt = await publicClient.waitForTransactionReceipt({ hash: claimRouterHash });
  if (!claimRouterReceipt.contractAddress) {
    throw new Error(`Arc claim router deployment failed: ${claimRouterHash}`);
  }

  const fundingRouterHash = await walletClient.deployContract({
    abi: fundingRouter.abi,
    bytecode: fundingRouter.bytecode,
    args: [
      account.address,
      escrowReceipt.contractAddress,
      env.usdcAddress,
      account.address,
    ],
    ...feeConfig,
  });
  const fundingRouterReceipt = await publicClient.waitForTransactionReceipt({ hash: fundingRouterHash });
  if (!fundingRouterReceipt.contractAddress) {
    throw new Error(`Arc funding router deployment failed: ${fundingRouterHash}`);
  }

  const setEscrowHash = await walletClient.sendTransaction({
    to: registryReceipt.contractAddress,
    data: encodeFunctionData({
      abi: registry.abi,
      functionName: 'setEscrow',
      args: [escrowReceipt.contractAddress],
    }),
    ...feeConfig,
  });
  await publicClient.waitForTransactionReceipt({ hash: setEscrowHash });

  const setClaimRouterHash = await walletClient.sendTransaction({
    to: escrowReceipt.contractAddress,
    data: encodeFunctionData({
      abi: escrow.abi,
      functionName: 'setClaimRouter',
      args: [claimRouterReceipt.contractAddress],
    }),
    ...feeConfig,
  });
  await publicClient.waitForTransactionReceipt({ hash: setClaimRouterHash });

  const setOperatorHash = await walletClient.sendTransaction({
    to: escrowReceipt.contractAddress,
    data: encodeFunctionData({
      abi: escrow.abi,
      functionName: 'setOperator',
      args: [account.address, true],
    }),
    ...feeConfig,
  });
  await publicClient.waitForTransactionReceipt({ hash: setOperatorHash });

  const setFundingRouterOperatorHash = await walletClient.sendTransaction({
    to: escrowReceipt.contractAddress,
    data: encodeFunctionData({
      abi: escrow.abi,
      functionName: 'setOperator',
      args: [fundingRouterReceipt.contractAddress, true],
    }),
    ...feeConfig,
  });
  await publicClient.waitForTransactionReceipt({ hash: setFundingRouterOperatorHash });

  const treasuryAddress = (env.treasuryAddress || account.address) as Address;
  const setTreasuryHash = await walletClient.sendTransaction({
    to: escrowReceipt.contractAddress,
    data: encodeFunctionData({
      abi: escrow.abi,
      functionName: 'setTreasury',
      args: [treasuryAddress, true],
    }),
    ...feeConfig,
  });
  await publicClient.waitForTransactionReceipt({ hash: setTreasuryHash });

  return {
    registryAddress: registryReceipt.contractAddress,
    escrowAddress: escrowReceipt.contractAddress,
    claimRouterAddress: claimRouterReceipt.contractAddress,
    fundingRouterAddress: fundingRouterReceipt.contractAddress,
    registryTxHash: registryHash,
    escrowTxHash: escrowHash,
    claimRouterTxHash: claimRouterHash,
    fundingRouterTxHash: fundingRouterHash,
    linkTxHash: setEscrowHash,
    setClaimRouterTxHash: setClaimRouterHash,
    setOperatorTxHash: setOperatorHash,
    setFundingRouterOperatorTxHash: setFundingRouterOperatorHash,
    setTreasuryTxHash: setTreasuryHash,
    operatorAddress: account.address,
    treasuryAddress,
    usdcAddress: env.usdcAddress,
    eurcAddress: env.eurcAddress,
    supportedTokens: [
      {
        symbol: 'USDC' as const,
        address: env.usdcAddress,
        decimals: env.usdcDecimals,
      },
      ...(env.eurcAddress ? [{
        symbol: 'EURC' as const,
        address: env.eurcAddress,
        decimals: env.eurcDecimals,
      }] : []),
    ],
  };
}

export async function deployArcFundingRouter() {
  const env = resolveRequiredArcDeploymentEnv();
  const existingDeployment = readArcDeployment();
  const escrowAddress = existingDeployment?.escrowAddress || env.escrowAddress;
  if (!escrowAddress) {
    throw new Error('Arc escrow deployment not found. Set VITE_ARC_ESCROW_ADDRESS or deploy escrow first.');
  }

  const { fundingRouter, escrow } = compileArcContracts();
  const { account, publicClient, walletClient } = createArcClients(env.deployerPrivateKey);
  const latestBlock = await publicClient.getBlock();
  const feeConfig = resolveArcFeeParams(latestBlock.baseFeePerGas ?? undefined);

  const fundingRouterHash = await walletClient.deployContract({
    abi: fundingRouter.abi,
    bytecode: fundingRouter.bytecode,
    args: [
      account.address,
      escrowAddress,
      env.usdcAddress,
      account.address,
    ],
    ...feeConfig,
  });
  const fundingRouterReceipt = await publicClient.waitForTransactionReceipt({ hash: fundingRouterHash });
  if (!fundingRouterReceipt.contractAddress) {
    throw new Error(`Arc funding router deployment failed: ${fundingRouterHash}`);
  }

  const setFundingRouterOperatorHash = await walletClient.sendTransaction({
    to: escrowAddress,
    data: encodeFunctionData({
      abi: escrow.abi,
      functionName: 'setOperator',
      args: [fundingRouterReceipt.contractAddress, true],
    }),
    ...feeConfig,
  });
  await publicClient.waitForTransactionReceipt({ hash: setFundingRouterOperatorHash });

  return {
    escrowAddress,
    fundingRouterAddress: fundingRouterReceipt.contractAddress,
    fundingRouterTxHash: fundingRouterHash,
    setFundingRouterOperatorTxHash: setFundingRouterOperatorHash,
    operatorAddress: account.address,
    bridgeExecutorAddress: account.address,
    usdcAddress: env.usdcAddress,
  };
}

export async function migrateArcEscrowSuite() {
  const env = resolveRequiredArcDeploymentEnv();
  const existingDeployment = readArcDeployment();
  if (!existingDeployment) {
    throw new Error('Arc deployment not found. Run pnpm arc:deploy:escrow first.');
  }

  const registryAddress = existingDeployment.registryAddress || env.registryAddress;
  const fundingRouterAddress = existingDeployment.fundingRouterAddress || env.fundingRouterAddress;
  if (!registryAddress) {
    throw new Error('Arc registry deployment not found. Set VITE_ARC_REGISTRY_ADDRESS or deploy registry first.');
  }
  if (!fundingRouterAddress) {
    throw new Error('Arc funding router deployment not found. Set VITE_ARC_FUNDING_ROUTER_ADDRESS or deploy the funding router first.');
  }

  const { registry, escrow, claimRouter, fundingRouter } = compileArcContracts();
  const { account, publicClient, walletClient } = createArcClients(env.deployerPrivateKey);
  const latestBlock = await publicClient.getBlock();
  const feeConfig = resolveArcFeeParams(latestBlock.baseFeePerGas ?? undefined);
  const whitelistedTokens = [env.usdcAddress, env.eurcAddress].filter(Boolean) as Address[];

  const escrowHash = await walletClient.deployContract({
    abi: escrow.abi,
    bytecode: escrow.bytecode,
    args: [account.address, registryAddress, whitelistedTokens],
    ...feeConfig,
  });
  const escrowReceipt = await publicClient.waitForTransactionReceipt({ hash: escrowHash });
  if (!escrowReceipt.contractAddress) {
    throw new Error(`Arc escrow migration deployment failed: ${escrowHash}`);
  }

  const claimRouterHash = await walletClient.deployContract({
    abi: claimRouter.abi,
    bytecode: claimRouter.bytecode,
    args: [
      account.address,
      escrowReceipt.contractAddress,
      ARC_TESTNET_ADAPTER_CONTRACT,
      ARC_TESTNET_BRIDGE_CONTRACT,
      env.usdcAddress,
    ],
    ...feeConfig,
  });
  const claimRouterReceipt = await publicClient.waitForTransactionReceipt({ hash: claimRouterHash });
  if (!claimRouterReceipt.contractAddress) {
    throw new Error(`Arc claim router migration deployment failed: ${claimRouterHash}`);
  }

  const setRegistryEscrowHash = await walletClient.sendTransaction({
    to: registryAddress,
    data: encodeFunctionData({
      abi: registry.abi,
      functionName: 'setEscrow',
      args: [escrowReceipt.contractAddress],
    }),
    ...feeConfig,
  });
  await publicClient.waitForTransactionReceipt({ hash: setRegistryEscrowHash });

  const setClaimRouterHash = await walletClient.sendTransaction({
    to: escrowReceipt.contractAddress,
    data: encodeFunctionData({
      abi: escrow.abi,
      functionName: 'setClaimRouter',
      args: [claimRouterReceipt.contractAddress],
    }),
    ...feeConfig,
  });
  await publicClient.waitForTransactionReceipt({ hash: setClaimRouterHash });

  const setOperatorHash = await walletClient.sendTransaction({
    to: escrowReceipt.contractAddress,
    data: encodeFunctionData({
      abi: escrow.abi,
      functionName: 'setOperator',
      args: [account.address, true],
    }),
    ...feeConfig,
  });
  await publicClient.waitForTransactionReceipt({ hash: setOperatorHash });

  const setFundingRouterOperatorHash = await walletClient.sendTransaction({
    to: escrowReceipt.contractAddress,
    data: encodeFunctionData({
      abi: escrow.abi,
      functionName: 'setOperator',
      args: [fundingRouterAddress, true],
    }),
    ...feeConfig,
  });
  await publicClient.waitForTransactionReceipt({ hash: setFundingRouterOperatorHash });

  const treasuryAddress = (env.treasuryAddress || account.address) as Address;
  const setTreasuryHash = await walletClient.sendTransaction({
    to: escrowReceipt.contractAddress,
    data: encodeFunctionData({
      abi: escrow.abi,
      functionName: 'setTreasury',
      args: [treasuryAddress, true],
    }),
    ...feeConfig,
  });
  await publicClient.waitForTransactionReceipt({ hash: setTreasuryHash });

  const setFundingRouterEscrowHash = await walletClient.sendTransaction({
    to: fundingRouterAddress,
    data: encodeFunctionData({
      abi: fundingRouter.abi,
      functionName: 'setEscrow',
      args: [escrowReceipt.contractAddress],
    }),
    ...feeConfig,
  });
  await publicClient.waitForTransactionReceipt({ hash: setFundingRouterEscrowHash });

  return {
    registryAddress,
    escrowAddress: escrowReceipt.contractAddress,
    claimRouterAddress: claimRouterReceipt.contractAddress,
    fundingRouterAddress,
    escrowTxHash: escrowHash,
    claimRouterTxHash: claimRouterHash,
    setRegistryEscrowTxHash: setRegistryEscrowHash,
    setClaimRouterTxHash: setClaimRouterHash,
    setOperatorTxHash: setOperatorHash,
    setFundingRouterOperatorTxHash: setFundingRouterOperatorHash,
    setTreasuryTxHash: setTreasuryHash,
    setFundingRouterEscrowTxHash: setFundingRouterEscrowHash,
    operatorAddress: account.address,
    treasuryAddress,
    usdcAddress: env.usdcAddress,
    eurcAddress: env.eurcAddress,
    supportedTokens: [
      {
        symbol: 'USDC' as const,
        address: env.usdcAddress,
        decimals: env.usdcDecimals,
      },
      ...(env.eurcAddress ? [{
        symbol: 'EURC' as const,
        address: env.eurcAddress,
        decimals: env.eurcDecimals,
      }] : []),
    ],
  };
}

export async function signRewardClaimApproval(_params?: unknown) {
    throw new Error('Legacy signed claim approvals are no longer supported by the V2 Arc escrow flow.');
}

export async function approveRewardClaimOnArc(params: {
  escrowAddress: Address;
  questId: Hex;
  submissionId: Hex;
  recipient: Address;
  amount: bigint;
  deadline: bigint;
}) {
  const env = resolveRequiredArcDeploymentEnv();
  const operatorKey = env.operatorPrivateKey || env.deployerPrivateKey;
  const { account, publicClient, walletClient } = createArcClients(operatorKey);
  const latestBlock = await publicClient.getBlock();
  const feeConfig = resolveArcFeeParams(latestBlock.baseFeePerGas ?? undefined);
  const { escrow } = compileArcContracts();

  const hash = await walletClient.writeContract({
    address: params.escrowAddress,
    abi: escrow.abi,
    functionName: 'approveClaim',
    args: [
      params.questId,
      params.submissionId,
      params.recipient,
      params.amount,
      Number(params.deadline),
    ],
    account,
    chain: arcTestnet,
    ...feeConfig,
  });

  await publicClient.waitForTransactionReceipt({ hash });
  return hash;
}

function encodeReviewMode(reviewMethod: 'manual' | 'automated' | 'both') {
  switch (reviewMethod) {
    case 'automated':
      return 1;
    case 'both':
      return 2;
    default:
      return 0;
  }
}

export async function fundQuestFromEscrowBalanceOnArc(params: {
  escrowAddress: Address;
  questId: Hex;
  ownerIdentityId: bigint;
  spaceId: bigint;
  campaignId: Hex;
  reviewMethod: 'manual' | 'automated' | 'both';
  token: Address;
  rewardPerCompletion: bigint;
  maxParticipants: bigint;
  budgetAmount: bigint;
  platformFeeAmount: bigint;
  startAt: bigint;
  endAt: bigint;
}) {
  const env = resolveRequiredArcDeploymentEnv();
  const operatorKey = env.operatorPrivateKey || env.deployerPrivateKey;
  const { account, publicClient, walletClient } = createArcClients(operatorKey);
  const latestBlock = await publicClient.getBlock();
  const feeConfig = resolveArcFeeParams(latestBlock.baseFeePerGas ?? undefined);
  const { escrow } = compileArcContracts();

  const hash = await walletClient.writeContract({
    address: params.escrowAddress,
    abi: escrow.abi,
    functionName: 'fundQuestFromEscrowBalance',
    args: [
      params.questId,
      params.ownerIdentityId,
      params.spaceId,
      params.campaignId,
      encodeReviewMode(params.reviewMethod),
      params.token,
      params.rewardPerCompletion,
      params.maxParticipants,
      params.budgetAmount,
      params.platformFeeAmount,
      Number(params.startAt),
      Number(params.endAt),
    ],
    account,
    chain: arcTestnet,
    ...feeConfig,
  });

  await publicClient.waitForTransactionReceipt({ hash });
  return hash;
}

export async function fundCampaignFromEscrowBalanceOnArc(params: {
  escrowAddress: Address;
  campaignId: Hex;
  ownerIdentityId: bigint;
  spaceId: bigint;
  token: Address;
  budgetAmount: bigint;
  platformFeeAmount: bigint;
  startAt: bigint;
  endAt: bigint;
}) {
  const env = resolveRequiredArcDeploymentEnv();
  const operatorKey = env.operatorPrivateKey || env.deployerPrivateKey;
  const { account, publicClient, walletClient } = createArcClients(operatorKey);
  const latestBlock = await publicClient.getBlock();
  const feeConfig = resolveArcFeeParams(latestBlock.baseFeePerGas ?? undefined);
  const { escrow } = compileArcContracts();

  const hash = await walletClient.writeContract({
    address: params.escrowAddress,
    abi: escrow.abi,
    functionName: 'fundCampaignFromEscrowBalance',
    args: [
      params.campaignId,
      params.ownerIdentityId,
      params.spaceId,
      params.token,
      params.budgetAmount,
      params.platformFeeAmount,
      Number(params.startAt),
      Number(params.endAt),
    ],
    account,
    chain: arcTestnet,
    ...feeConfig,
  });

  await publicClient.waitForTransactionReceipt({ hash });
  return hash;
}

export async function executeQuestFundingIntentOnArc(params: {
  fundingRouterAddress: Address;
  intentId: string;
  questId: Hex;
  ownerIdentityId: bigint;
  spaceId: bigint;
  campaignId: Hex;
  reviewMethod: 'manual' | 'automated' | 'both';
  token: Address;
  rewardPerCompletion: bigint;
  maxParticipants: bigint;
  budgetAmount: bigint;
  platformFeeAmount: bigint;
  startAt: bigint;
  endAt: bigint;
}) {
  const env = resolveRequiredArcDeploymentEnv();
  const operatorKey = env.operatorPrivateKey || env.deployerPrivateKey;
  const { account, publicClient, walletClient } = createArcClients(operatorKey);
  const latestBlock = await publicClient.getBlock();
  const feeConfig = resolveArcFeeParams(latestBlock.baseFeePerGas ?? undefined);
  const { fundingRouter } = compileArcContracts();

  const hash = await walletClient.sendTransaction({
    to: params.fundingRouterAddress,
    data: encodeFunctionData({
      abi: fundingRouter.abi,
      functionName: 'executeQuestFunding',
      args: [[
        toFundingIntentId(params.intentId),
        params.questId,
        params.ownerIdentityId,
        params.spaceId,
        params.campaignId,
        encodeReviewMode(params.reviewMethod),
        params.token,
        params.rewardPerCompletion,
        params.maxParticipants,
        params.budgetAmount,
        params.platformFeeAmount,
        Number(params.startAt),
        Number(params.endAt),
      ]],
    }),
    account,
    chain: arcTestnet,
    ...feeConfig,
  });

  await publicClient.waitForTransactionReceipt({ hash });
  return hash;
}

export async function executeCampaignFundingIntentOnArc(params: {
  fundingRouterAddress: Address;
  intentId: string;
  campaignId: Hex;
  ownerIdentityId: bigint;
  spaceId: bigint;
  token: Address;
  budgetAmount: bigint;
  platformFeeAmount: bigint;
  startAt: bigint;
  endAt: bigint;
}) {
  const env = resolveRequiredArcDeploymentEnv();
  const operatorKey = env.operatorPrivateKey || env.deployerPrivateKey;
  const { account, publicClient, walletClient } = createArcClients(operatorKey);
  const latestBlock = await publicClient.getBlock();
  const feeConfig = resolveArcFeeParams(latestBlock.baseFeePerGas ?? undefined);
  const { fundingRouter } = compileArcContracts();

  const hash = await walletClient.sendTransaction({
    to: params.fundingRouterAddress,
    data: encodeFunctionData({
      abi: fundingRouter.abi,
      functionName: 'executeCampaignFunding',
      args: [[
        toFundingIntentId(params.intentId),
        params.campaignId,
        params.ownerIdentityId,
        params.spaceId,
        params.token,
        params.budgetAmount,
        params.platformFeeAmount,
        Number(params.startAt),
        Number(params.endAt),
      ]],
    }),
    account,
    chain: arcTestnet,
    ...feeConfig,
  });

  await publicClient.waitForTransactionReceipt({ hash });
  return hash;
}
