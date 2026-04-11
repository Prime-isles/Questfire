import {
  createSubmissionId,
  createSubmissionRecord,
  validateSubmission,
  type Submission,
} from '@/lib/quest-arena';
import { appEnv } from '@/lib/env';
import type {
  GenLayerVerificationAdapter,
  VerificationDecision,
  VerificationRequest,
} from '@/lib/protocol/types';
import { applyHybridSnapshot, submitVerificationToOrchestrator, syncSubmissionSnapshots } from '@/lib/protocol/orchestrator';
import { buildSubmissionIntentTypedData } from '@/lib/protocol/submission-intent';
import { createWalletClient, custom } from 'viem';

interface BrowserEthereumProvider {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>;
}

function coerceHexAddress(address: string) {
  if (!address.startsWith('0x')) {
    throw new Error(`Expected hex address, received: ${address}`);
  }

  return address as `0x${string}`;
}

function buildLocalDecision(submission: Submission): VerificationDecision {
  return {
    status: submission.status,
    validationStage: submission.validationStage,
    rejectionReason: submission.rejectionReason,
    payoutStatus: submission.payoutStatus,
    payoutEta: submission.payoutEta,
    verificationSource:
      submission.validationStage === 'decision' || submission.validationStage === 'ai'
        ? 'genlayer'
        : 'deterministic',
    confidence: submission.status === 'approved' ? 0.9 : submission.status === 'pending' ? 0.6 : 0.95,
  };
}

function getEthereumProvider() {
  if (typeof window === 'undefined') {
    throw new Error('Questfire submission signing is only available in the browser.');
  }

  const provider = (window as Window & { ethereum?: BrowserEthereumProvider }).ethereum;
  if (!provider) {
    throw new Error('No injected wallet found. Connect a wallet before submitting.');
  }

  return provider;
}

async function signSubmissionIntent(intent: {
  submissionId: string;
  questId: string;
  participantAddress: `0x${string}`;
  recipientAddress: `0x${string}`;
  proofUri: string;
  proofText: string;
  submittedAt: string;
}) {
  const provider = getEthereumProvider();
  const walletClient = createWalletClient({
    transport: custom(provider),
  });
  const [account] = await walletClient.requestAddresses();

  if (!account) {
    throw new Error('Wallet is connected but no participant account is available.');
  }
  if (account.toLowerCase() !== intent.participantAddress.toLowerCase()) {
    throw new Error('Connected wallet does not match the participant address for this submission.');
  }

  return walletClient.signTypedData({
    account,
    ...buildSubmissionIntentTypedData(appEnv.arc.chainId, intent),
  });
}

export function createLocalGenLayerVerificationAdapter(): GenLayerVerificationAdapter {
  return {
    async verifySubmission(request: VerificationRequest) {
      const submission = createSubmissionRecord(
        request.quest,
        request.submissionInput,
        request.existingSubmissions,
        request.nowIso,
      );
      return buildLocalDecision(submission);
    },
    async syncSubmissions(_quests, submissions) {
      return submissions;
    },
  };
}

export function createHybridGenLayerVerificationAdapter(): GenLayerVerificationAdapter {
  return {
    async verifySubmission(request: VerificationRequest) {
      const initialAssessment = validateSubmission(
        request.quest,
        request.submissionInput,
        request.existingSubmissions,
        request.nowIso,
      );

      if (initialAssessment.status === 'rejected') {
      return {
        submissionId: undefined,
        status: 'rejected',
        validationStage: initialAssessment.validationStage,
        rejectionReason: initialAssessment.rejectionReason,
        payoutStatus: 'n/a',
        verificationSource: 'deterministic',
        reference: undefined,
        verificationTxHash: undefined,
        confidence: 1,
      };
      }

      const submissionId = createSubmissionId();
      const submittedAt = request.nowIso;
      const participantAddress = coerceHexAddress(request.submissionInput.participantAddress);
      const submissionIntent = {
        submissionId,
        questId: request.quest.id,
        participantAddress,
        recipientAddress: participantAddress,
        proofUri: request.submissionInput.proofUrl,
        proofText: request.submissionInput.proofText?.trim() || '',
        submittedAt,
      };
      const signature = await signSubmissionIntent(submissionIntent);
      const orchestratorResult = await submitVerificationToOrchestrator({
        submission: {
          submission: submissionIntent,
          signature,
        },
      });

      return {
        submissionId,
        status: 'pending',
        validationStage: request.quest.taskType === 'text' ? 'ai' : initialAssessment.validationStage,
        payoutStatus: 'pending',
        verificationSource: 'genlayer',
        reference: orchestratorResult.jobId,
        verificationTxHash: orchestratorResult.genlayerTxHash,
        confidence: 0.5,
      };
    },
    async syncSubmissions(_quests, submissions) {
      const trackable = submissions.filter((submission) => submission.verificationReference || submission.verificationTxHash);
      if (trackable.length === 0) {
        return submissions;
      }

      const snapshots = await syncSubmissionSnapshots(trackable.map((submission) => submission.id));
      const snapshotsBySubmissionId = new Map(snapshots.map((snapshot) => [snapshot.submissionId, snapshot]));

      return submissions.map((submission) => applyHybridSnapshot(submission, snapshotsBySubmissionId.get(submission.id)));
    },
  };
}
