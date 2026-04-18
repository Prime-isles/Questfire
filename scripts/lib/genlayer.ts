import fs from 'node:fs';
import path from 'node:path';
import { createAccount, createClient } from 'genlayer-js';
import { localnet, studionet, testnetAsimov, testnetBradbury } from 'genlayer-js/chains';
import { ExecutionResult, TransactionStatus, type DecodedDeployData, type GenLayerChain, type TransactionHash } from 'genlayer-js/types';
import type { Address } from 'viem';
import { scriptEnv } from './env.js';
import type { QuestVerificationSpec } from '../../src/lib/protocol/orchestrator.js';

const genlayerChains = {
  localnet,
  studionet,
  testnetAsimov,
  testnetBradbury,
} as const;

export function resolveGenLayerChain() {
  return genlayerChains[scriptEnv.genlayer.chain as keyof typeof genlayerChains] ?? testnetBradbury;
}

export function createGenLayerNodeClient(privateKey: `0x${string}`) {
  return createClient({
    chain: resolveGenLayerChain(),
    endpoint: scriptEnv.genlayer.rpcUrl || undefined,
    account: createAccount(privateKey),
  });
}

export async function deployGenLayerContract(contractRelativePath: string, privateKey: `0x${string}`) {
  const client = createGenLayerNodeClient(privateKey);
  const filePath = path.resolve(process.cwd(), contractRelativePath);
  const contractCode = new Uint8Array(fs.readFileSync(filePath));

  const txHash = await client.deployContract({
    code: contractCode,
    args: [],
  });

  const receipt = await client.waitForTransactionReceipt({
    hash: txHash as TransactionHash,
    status: TransactionStatus.FINALIZED,
    retries: 200,
    interval: 2_000,
  });

  if (receipt.txExecutionResultName === ExecutionResult.FINISHED_WITH_ERROR) {
    throw new Error(`GenLayer deployment executed with error for tx ${txHash}`);
  }

  const deployedContractAddress =
    (client.chain as GenLayerChain).id !== testnetBradbury.id
      ? (receipt.data?.contract_address as Address | undefined)
      : ((receipt.txDataDecoded as DecodedDeployData | undefined)?.contractAddress as Address | undefined);

  if (!deployedContractAddress) {
    throw new Error(`Could not determine deployed GenLayer contract address for tx ${txHash}`);
  }

  return {
    txHash,
    contractAddress: deployedContractAddress,
  };
}

export async function submitVerificationRequest(params: {
  privateKey: `0x${string}`;
  verifierAddress: Address;
  submissionId: string;
  questId: string;
  participantAddress: string;
  submissionPayloadJson: string;
}) {
  const client = createGenLayerNodeClient(params.privateKey);
  const txHash = await client.writeContract({
    address: params.verifierAddress,
    functionName: 'verify_submission',
    args: [
      params.submissionId,
      params.questId,
      params.participantAddress,
      params.submissionPayloadJson,
    ],
    value: 0n,
  });

  return {
    client,
    txHash,
  };
}

export async function registerQuestSpec(params: {
  privateKey: `0x${string}`;
  verifierAddress: Address;
  quest: QuestVerificationSpec;
}) {
  const client = createGenLayerNodeClient(params.privateKey);
  const txHash = await client.writeContract({
    address: params.verifierAddress,
    functionName: 'register_quest',
    args: [
      params.quest.questId,
      JSON.stringify({
        title: params.quest.title,
        objective: params.quest.objective,
        acceptance_criteria: params.quest.acceptanceCriteria,
        verification_guidance: params.quest.verificationGuidance,
        evidence_type: params.quest.evidenceType,
        accepted_evidence_inputs: params.quest.acceptedEvidenceInputs,
        url_required: params.quest.urlRequired,
        supports_image_evidence: params.quest.supportsImageEvidence,
        supports_transaction_evidence: params.quest.supportsTransactionEvidence,
        brand_context: params.quest.brandContext,
        reward_token_symbol: params.quest.rewardTokenSymbol,
        start_at: params.quest.startAt,
        end_at: params.quest.endAt,
        max_attempts_per_participant: params.quest.maxAttemptsPerParticipant,
        text_minimum_words: params.quest.textMinimumWords,
        text_maximum_words: params.quest.textMaximumWords,
      }),
    ],
    value: 0n,
  });

  await client.waitForTransactionReceipt({
    hash: txHash,
    status: TransactionStatus.ACCEPTED,
    retries: 30,
    interval: 2_000,
  });

  return txHash;
}

export async function readRegisteredQuest(params: {
  verifierAddress: Address;
  questId: string;
  privateKey: `0x${string}`;
}) {
  const client = createGenLayerNodeClient(params.privateKey);
  const result = await client.readContract({
    address: params.verifierAddress,
    functionName: 'get_quest',
    args: [params.questId],
  });

  if (typeof result !== 'string') {
    throw new Error('Unexpected GenLayer quest payload');
  }

  return result;
}

export async function readSubmissionResult(params: {
  verifierAddress: Address;
  submissionId: string;
  privateKey: `0x${string}`;
}) {
  const client = createGenLayerNodeClient(params.privateKey);
  const result = await client.readContract({
    address: params.verifierAddress,
    functionName: 'get_submission_result',
    args: [params.submissionId],
  });

  if (typeof result !== 'string') {
    throw new Error('Unexpected GenLayer submission result payload');
  }

  return JSON.parse(result) as {
    quest_id: string;
    participant_address: string;
    submission_payload_json: string;
    decision: {
      status: 'approved' | 'rejected';
      confidence: number;
      reason: string;
      summary: string;
    };
  };
}

export async function waitForGenLayerAccepted(params: {
  privateKey: `0x${string}`;
  txHash: `0x${string}`;
}) {
  const client = createGenLayerNodeClient(params.privateKey);
  return client.waitForTransactionReceipt({
    hash: params.txHash as TransactionHash,
    status: TransactionStatus.ACCEPTED,
    retries: 2,
    interval: 2_000,
  });
}

export async function getGenLayerTransaction(params: {
  privateKey: `0x${string}`;
  txHash: `0x${string}`;
}) {
  const client = createGenLayerNodeClient(params.privateKey);
  return client.getTransaction({
    hash: params.txHash as TransactionHash,
  });
}
