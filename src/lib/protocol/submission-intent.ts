import type { Address, Hex, TypedDataDomain } from 'viem';

export interface SubmissionIntent {
  submissionId: string;
  questId: string;
  participantAddress: Address;
  recipientAddress: Address;
  proofUri: string;
  proofText: string;
  submittedAt: string;
}

export const submissionIntentTypes = {
  SubmissionIntent: [
    { name: 'submissionId', type: 'string' },
    { name: 'questId', type: 'string' },
    { name: 'participantAddress', type: 'address' },
    { name: 'recipientAddress', type: 'address' },
    { name: 'proofUri', type: 'string' },
    { name: 'proofText', type: 'string' },
    { name: 'submittedAt', type: 'string' },
  ],
} as const;

export interface SignedSubmissionIntent {
  submission: SubmissionIntent;
  signature: Hex;
}

export function buildSubmissionIntentDomain(chainId: number): TypedDataDomain {
  return {
    name: 'Questfire Submission Intent',
    version: '1',
    chainId,
  };
}

export function buildSubmissionIntentTypedData(chainId: number, submission: SubmissionIntent) {
  return {
    domain: buildSubmissionIntentDomain(chainId),
    types: submissionIntentTypes,
    primaryType: 'SubmissionIntent' as const,
    message: submission,
  };
}
