import fs from 'node:fs';
import path from 'node:path';
import solc from 'solc';
import {
  createPublicClient,
  createWalletClient,
  http,
  type Address,
  type Abi,
  type Hex,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { arcTestnet, resolveArcFeeParams } from '../../src/lib/protocol/arc-network.js';
import { buildRewardClaimTypedData } from '../../src/lib/protocol/claim-approval.js';
import { resolveRequiredArcDeploymentEnv } from './env.js';

export function createArcClients(privateKey: `0x${string}`) {
  const account = privateKeyToAccount(privateKey);
  const transport = http(resolveRequiredArcDeploymentEnv().rpcUrl);

  const publicClient = createPublicClient({
    chain: arcTestnet,
    transport,
  });

  const walletClient = createWalletClient({
    account,
    chain: arcTestnet,
    transport,
  });

  return { account, publicClient, walletClient };
}

export function compileEscrowContract() {
  const contractPath = path.join(process.cwd(), 'contracts', 'arc', 'QuestRewardsEscrow.sol');
  const source = fs.readFileSync(contractPath, 'utf8');
  const input = {
    language: 'Solidity',
    sources: {
      'QuestRewardsEscrow.sol': {
        content: source,
      },
    },
    settings: {
      outputSelection: {
        '*': {
          '*': ['abi', 'evm.bytecode'],
        },
      },
    },
  };

  const output = JSON.parse(solc.compile(JSON.stringify(input))) as {
    contracts?: Record<string, Record<string, { abi: unknown; evm: { bytecode: { object: string } } }>>;
    errors?: Array<{ severity: string; formattedMessage: string }>;
  };

  const errors = output.errors?.filter((error) => error.severity === 'error') ?? [];
  if (errors.length > 0) {
    throw new Error(errors.map((error) => error.formattedMessage).join('\n'));
  }

  const contract = output.contracts?.['QuestRewardsEscrow.sol']?.QuestRewardsEscrow;
  if (!contract) {
    throw new Error('Failed to compile QuestRewardsEscrow.sol');
  }

  return {
    abi: contract.abi as Abi,
    bytecode: `0x${contract.evm.bytecode.object}` as Hex,
  };
}

export async function deployEscrowContract() {
  const env = resolveRequiredArcDeploymentEnv();
  const { abi, bytecode } = compileEscrowContract();
  const { account, publicClient, walletClient } = createArcClients(env.deployerPrivateKey);
  const latestBlock = await publicClient.getBlock();
  const feeConfig = resolveArcFeeParams(latestBlock.baseFeePerGas ?? undefined);
  const whitelistedTokens = [env.usdcAddress, env.eurcAddress].filter(Boolean) as Address[];
  const payoutSignerAddress = env.payoutSignerAddress
    || (env.payoutSignerPrivateKey ? privateKeyToAccount(env.payoutSignerPrivateKey).address : undefined)
    || (env.operatorPrivateKey ? privateKeyToAccount(env.operatorPrivateKey).address : undefined)
    || account.address;

  const hash = await walletClient.deployContract({
    abi,
    bytecode,
    args: [account.address, env.treasuryAddress, payoutSignerAddress, whitelistedTokens],
    ...feeConfig,
  });

  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (!receipt.contractAddress) {
    throw new Error(`Arc escrow deployment failed: ${hash}`);
  }

  return {
    hash,
    contractAddress: receipt.contractAddress,
    operatorAddress: account.address,
    payoutSignerAddress,
    treasuryAddress: env.treasuryAddress,
    usdcAddress: env.usdcAddress,
    eurcAddress: env.eurcAddress,
    supportedTokens: [
      {
        symbol: 'USDC',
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

export async function signRewardClaimApproval(params: {
  escrowAddress: Address;
  chainId: number;
  signerPrivateKey: `0x${string}`;
  campaignId: string;
  submissionId: string;
  recipient: Address;
  amount: bigint;
  deadline: bigint;
}) {
  const account = privateKeyToAccount(params.signerPrivateKey);
  const typedData = buildRewardClaimTypedData(params.chainId, params.escrowAddress, {
    campaignId: params.campaignId,
    submissionId: params.submissionId,
    recipient: params.recipient,
    amount: params.amount,
    deadline: params.deadline,
  });

  return account.signTypedData(typedData);
}
