import fs from 'node:fs';
import path from 'node:path';
import solc from 'solc';
import {
  createPublicClient,
  createWalletClient,
  encodeFunctionData,
  http,
  type Address,
  type Abi,
  type Hex,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { arcTestnet, resolveArcFeeParams } from '../../src/lib/protocol/arc-network.js';
import { resolveRequiredArcDeploymentEnv } from './env.js';

const ARC_TESTNET_BRIDGE_CONTRACT = '0xC5567a5E3370d4DBfB0540025078e283e36A363d' as Address;
const ARC_TESTNET_ADAPTER_CONTRACT = '0xBBD70b01a1CAbc96d5b7b129Ae1AAabdf50dd40b' as Address;

function buildCompilerInput() {
  const contractsDir = path.join(process.cwd(), 'contracts', 'arc');
  const registryPath = path.join(contractsDir, 'QuestFireRegistry.sol');
  const escrowPath = path.join(contractsDir, 'QuestRewardsEscrow.sol');
  const claimRouterPath = path.join(contractsDir, 'QuestClaimRouter.sol');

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

  if (!registry || !escrow || !claimRouter) {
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
  };
}

export async function deployArcProtocol() {
  const env = resolveRequiredArcDeploymentEnv();
  const { registry, escrow, claimRouter } = compileArcContracts();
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
    registryTxHash: registryHash,
    escrowTxHash: escrowHash,
    claimRouterTxHash: claimRouterHash,
    linkTxHash: setEscrowHash,
    setClaimRouterTxHash: setClaimRouterHash,
    setOperatorTxHash: setOperatorHash,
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
