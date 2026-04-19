import {
  createSubmissionId,
  createSubmissionRecord,
  serializeSubmissionEvidence,
  validateSubmission,
  type Submission,
} from '../quest-arena.js';
import { appEnv } from '../env.js';
import type {
  GenLayerVerificationAdapter,
  VerificationDecision,
  VerificationRequest,
} from './types.js';
import { applyHybridSnapshot, submitVerificationToOrchestrator, syncSubmissionSnapshots } from './orchestrator.js';
import { buildSubmissionIntentTypedData } from './submission-intent.js';
import { createWalletClient, custom, type EIP1193Provider } from 'viem';

type BrowserEthereumProvider = EIP1193Provider;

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
        : submission.validationStage === 'manual'
          ? 'manual'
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
  submissionPayloadJson: string;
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
        submissionPayloadJson: serializeSubmissionEvidence(request.submissionInput.evidence),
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
        validationStage: initialAssessment.validationStage,
        payoutStatus: 'pending',
        verificationSource: request.quest.reviewMethod === 'manual' ? 'manual' : 'genlayer',
        reference: orchestratorResult.jobId,
        verificationTxHash: orchestratorResult.genlayerTxHash,
        confidence: request.quest.reviewMethod === 'manual' ? 1 : 0.5,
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
