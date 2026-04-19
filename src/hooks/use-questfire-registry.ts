import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAccount, usePublicClient, useWalletClient } from 'wagmi';
import { isAddress, parseUnits } from 'viem';
import { toast } from '@/components/ui/sonner';
import { appEnv } from '@/lib/env';
import { questRewardsEscrowAbi } from '@/lib/protocol/arc-escrow';
import {
  addSpaceMemberOnRegistry,
  createIdentityOnRegistry,
  createSpaceOnRegistry,
  encodeSpacePlan,
  readIdentityById,
  readIdentityByWallet,
  readSpaceById,
  readSpacesByIdentity,
  updateIdentityOnRegistry,
  updateSpaceOnRegistry,
} from '@/lib/protocol/arc-registry';
import { arcTestnet } from '@/lib/protocol/arc-network';
import { getStableToken } from '@/lib/protocol/stable-tokens';
import type {
  QuestTrack,
  SpacePlan,
  SpacePlanPayment,
  SpacePlanRefundAppeal,
  SpacePlanRefundAppealStatus,
} from '@/lib/types/platform';

const erc20ApproveAbi = [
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

const PRO_PLAN_FEE = '100';

function getErrorMessage(error: unknown) {
  if (error instanceof Error && error.message) {
    return error.message;
  }

  return 'Something went wrong while talking to the Arc registry.';
}

function toIsoDate(timestamp: bigint) {
  return new Date(Number(timestamp) * 1000).toISOString();
}

function decodeAppealStatus(status: number | bigint): SpacePlanRefundAppealStatus {
  if (Number(status) === 2) {
    return 'rejected';
  }
  if (Number(status) === 3) {
    return 'refunded';
  }
  return 'pending';
}

async function readSpacePlanPayment(publicClient: NonNullable<ReturnType<typeof usePublicClient>>, spaceId: bigint) {
  if (!appEnv.arc.escrowAddress) {
    throw new Error('VITE_ARC_ESCROW_ADDRESS is not configured.');
  }

  const payment = await publicClient.readContract({
    address: appEnv.arc.escrowAddress,
    abi: questRewardsEscrowAbi,
    functionName: 'spacePlanPaymentsBySpace',
    args: [spaceId],
  });

  const [payer, token, amount, paidAt, refundedAt, exists] = payment as readonly [
    `0x${string}`,
    `0x${string}`,
    bigint,
    bigint,
    bigint,
    boolean,
  ];

  if (!exists) {
    return null;
  }

  return {
    payer,
    token,
    amount: amount.toString(),
    paidAt: toIsoDate(paidAt),
    refundedAt: refundedAt === 0n ? null : toIsoDate(refundedAt),
    exists,
  } satisfies SpacePlanPayment;
}

async function readSpacePlanRefundAppeals(publicClient: NonNullable<ReturnType<typeof usePublicClient>>) {
  if (!appEnv.arc.escrowAddress) {
    throw new Error('VITE_ARC_ESCROW_ADDRESS is not configured.');
  }

  const appealIds = await publicClient.readContract({
    address: appEnv.arc.escrowAddress,
    abi: questRewardsEscrowAbi,
    functionName: 'getSpacePlanRefundAppealIds',
  });

  const appeals = await Promise.all(
    (appealIds as bigint[]).map(async (appealId) => {
      const appeal = await publicClient.readContract({
        address: appEnv.arc.escrowAddress,
        abi: questRewardsEscrowAbi,
        functionName: 'spacePlanRefundAppeals',
        args: [appealId],
      });

      const [
        id,
        spaceId,
        requesterIdentityId,
        requesterWallet,
        refundRecipient,
        reason,
        status,
        createdAt,
        resolvedAt,
      ] = appeal as readonly [
        bigint,
        bigint,
        bigint,
        `0x${string}`,
        `0x${string}`,
        string,
        number,
        bigint,
        bigint,
      ];

      return {
        appealId: id.toString(),
        spaceId: spaceId.toString(),
        requesterIdentityId: requesterIdentityId.toString(),
        requesterWallet,
        refundRecipient,
        reason,
        status: decodeAppealStatus(status),
        createdAt: toIsoDate(createdAt),
        resolvedAt: resolvedAt === 0n ? null : toIsoDate(resolvedAt),
      } satisfies SpacePlanRefundAppeal;
    }),
  );

  return appeals.sort((left, right) => Number(right.appealId) - Number(left.appealId));
}

export function useQuestFireIdentity() {
  const { address, isConnected } = useAccount();
  const publicClient = usePublicClient({ chainId: arcTestnet.id });
  const { data: walletClient } = useWalletClient({ chainId: arcTestnet.id });
  const queryClient = useQueryClient();

  const identityQuery = useQuery({
    queryKey: ['questfire-registry', 'identity', address],
    enabled: Boolean(isConnected && address && publicClient),
    queryFn: async () => readIdentityByWallet(publicClient!, address!),
  });

  const createIdentityMutation = useMutation({
    mutationFn: async (input: { name: string; bio: string; imageUrl: string }) => {
      if (!address || !walletClient || !publicClient) {
        throw new Error('Connect an Arc wallet before creating an identity.');
      }

      return createIdentityOnRegistry(walletClient, publicClient, address, input);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['questfire-registry', 'identity', address] });
      toast.success('Identity created on Arc.');
    },
    onError: (error) => {
      toast.error(getErrorMessage(error));
    },
  });

  const updateIdentityMutation = useMutation({
    mutationFn: async (input: { name: string; bio: string; imageUrl: string }) => {
      if (!address || !walletClient || !publicClient || !identityQuery.data) {
        throw new Error('No registry identity is available for this wallet.');
      }

      return updateIdentityOnRegistry(walletClient, publicClient, address, {
        identityId: BigInt(identityQuery.data.id),
        ...input,
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['questfire-registry', 'identity', address] });
      toast.success('Identity updated on Arc.');
    },
    onError: (error) => {
      toast.error(getErrorMessage(error));
    },
  });

  return {
    ...identityQuery,
    identity: identityQuery.data ?? null,
    createIdentity: createIdentityMutation.mutateAsync,
    updateIdentity: updateIdentityMutation.mutateAsync,
    isCreatingIdentity: createIdentityMutation.isPending,
    isUpdatingIdentity: updateIdentityMutation.isPending,
  };
}

export function useQuestFireSpaces(identityId?: string | null) {
  const publicClient = usePublicClient({ chainId: arcTestnet.id });

  const spacesQuery = useQuery({
    queryKey: ['questfire-registry', 'spaces', identityId],
    enabled: Boolean(identityId && publicClient),
    queryFn: async () => readSpacesByIdentity(publicClient!, BigInt(identityId!)),
  });

  return {
    ...spacesQuery,
    spaces: spacesQuery.data ?? [],
  };
}

export function useCreateQuestFireSpace() {
  const { address } = useAccount();
  const publicClient = usePublicClient({ chainId: arcTestnet.id });
  const { data: walletClient } = useWalletClient({ chainId: arcTestnet.id });
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: {
      creatorIdentityId: string;
      name: string;
      introduction: string;
      logoUrl: string;
      xAccountUrl: string;
      categories: readonly QuestTrack[];
      tokenInfo: string;
      plan: SpacePlan;
    }) => {
      if (!address || !walletClient || !publicClient) {
        throw new Error('Connect an Arc wallet before creating a space.');
      }

      return createSpaceOnRegistry(walletClient, publicClient, address, {
        creatorIdentityId: BigInt(input.creatorIdentityId),
        name: input.name,
        introduction: input.introduction,
        logoUrl: input.logoUrl,
        xAccountUrl: input.xAccountUrl,
        categories: input.categories,
        tokenInfo: input.tokenInfo,
        plan: input.plan,
      });
    },
    onSuccess: async (_, variables) => {
      await queryClient.invalidateQueries({ queryKey: ['questfire-registry', 'spaces', variables.creatorIdentityId] });
      toast.success('Space created on Arc.');
    },
    onError: (error) => {
      toast.error(getErrorMessage(error));
    },
  });
}

export function useUpdateQuestFireSpace() {
  const { address } = useAccount();
  const publicClient = usePublicClient({ chainId: arcTestnet.id });
  const { data: walletClient } = useWalletClient({ chainId: arcTestnet.id });
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: {
      spaceId: string;
      creatorIdentityId: string;
      name: string;
      introduction: string;
      logoUrl: string;
      xAccountUrl: string;
      categories: readonly QuestTrack[];
      tokenInfo: string;
    }) => {
      if (!address || !walletClient || !publicClient) {
        throw new Error('Connect an Arc wallet before editing a space.');
      }

      return updateSpaceOnRegistry(walletClient, publicClient, address, {
        spaceId: BigInt(input.spaceId),
        name: input.name,
        introduction: input.introduction,
        logoUrl: input.logoUrl,
        xAccountUrl: input.xAccountUrl,
        categories: input.categories,
        tokenInfo: input.tokenInfo,
      });
    },
    onSuccess: async (_, variables) => {
      await queryClient.invalidateQueries({ queryKey: ['questfire-registry', 'space', variables.spaceId] });
      await queryClient.invalidateQueries({ queryKey: ['questfire-registry', 'spaces', variables.creatorIdentityId] });
      toast.success('Space updated on Arc.');
    },
    onError: (error) => {
      toast.error(getErrorMessage(error));
    },
  });
}

export function useInviteQuestFireSpaceMember() {
  const { address } = useAccount();
  const publicClient = usePublicClient({ chainId: arcTestnet.id });
  const { data: walletClient } = useWalletClient({ chainId: arcTestnet.id });
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: { spaceId: string; creatorIdentityId: string; walletAddress: string }) => {
      if (!address || !walletClient || !publicClient) {
        throw new Error('Connect an Arc wallet before inviting a member.');
      }

      const normalizedWallet = input.walletAddress.trim();
      if (!isAddress(normalizedWallet)) {
        throw new Error('Enter a valid wallet address.');
      }

      const identity = await readIdentityByWallet(publicClient, normalizedWallet);
      if (!identity) {
        throw new Error('That wallet does not have an Arc identity yet.');
      }

      return addSpaceMemberOnRegistry(walletClient, publicClient, address, {
        spaceId: BigInt(input.spaceId),
        identityId: BigInt(identity.id),
        role: 1,
      });
    },
    onSuccess: async (_, variables) => {
      await queryClient.invalidateQueries({ queryKey: ['questfire-registry', 'space', variables.spaceId] });
      await queryClient.invalidateQueries({ queryKey: ['questfire-registry', 'spaces', variables.creatorIdentityId] });
      toast.success('Member invited on Arc.');
    },
    onError: (error) => {
      toast.error(getErrorMessage(error));
    },
  });
}

export function useFundQuestFireSpacePlan() {
  const { address } = useAccount();
  const publicClient = usePublicClient({ chainId: arcTestnet.id });
  const { data: walletClient } = useWalletClient({ chainId: arcTestnet.id });
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: { spaceId: string; plan: SpacePlan }) => {
      if (!address || !walletClient || !publicClient) {
        throw new Error('Connect an Arc wallet before funding a space plan.');
      }

      if (!appEnv.arc.escrowAddress) {
        throw new Error('VITE_ARC_ESCROW_ADDRESS is not configured.');
      }

      const usdc = getStableToken('USDC');
      const amount = parseUnits(PRO_PLAN_FEE, usdc.decimals);
      const approvalHash = await walletClient.writeContract({
        account: address,
        chain: walletClient.chain,
        address: usdc.address,
        abi: erc20ApproveAbi,
        functionName: 'approve',
        args: [appEnv.arc.escrowAddress, amount],
      });

      await publicClient.waitForTransactionReceipt({ hash: approvalHash });

      const fundingHash = await walletClient.writeContract({
        account: address,
        chain: walletClient.chain,
        address: appEnv.arc.escrowAddress,
        abi: questRewardsEscrowAbi,
        functionName: 'fundSpacePlanUpgrade',
        args: [BigInt(input.spaceId), usdc.address, amount, encodeSpacePlan(input.plan)],
      });

      await publicClient.waitForTransactionReceipt({ hash: fundingHash });
      return { approvalHash, fundingHash };
    },
    onSuccess: async (_, variables) => {
      await queryClient.invalidateQueries({ queryKey: ['questfire-registry', 'space', variables.spaceId] });
      await queryClient.invalidateQueries({ queryKey: ['questfire-registry', 'spaces'] });
      await queryClient.invalidateQueries({ queryKey: ['questfire-registry', 'space-plan-payment', variables.spaceId] });
      toast.success('Pro plan fee funded into escrow.');
    },
    onError: (error) => {
      toast.error(getErrorMessage(error));
    },
  });
}

export function useSubmitQuestFireSpacePlanRefundAppeal() {
  const { address } = useAccount();
  const publicClient = usePublicClient({ chainId: arcTestnet.id });
  const { data: walletClient } = useWalletClient({ chainId: arcTestnet.id });
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: { spaceId: string; reason: string }) => {
      if (!address || !walletClient || !publicClient) {
        throw new Error('Connect an Arc wallet before submitting a refund appeal.');
      }

      if (!appEnv.arc.escrowAddress) {
        throw new Error('VITE_ARC_ESCROW_ADDRESS is not configured.');
      }

      const hash = await walletClient.writeContract({
        account: address,
        chain: walletClient.chain,
        address: appEnv.arc.escrowAddress,
        abi: questRewardsEscrowAbi,
        functionName: 'submitSpacePlanRefundAppeal',
        args: [BigInt(input.spaceId), input.reason.trim()],
      });

      await publicClient.waitForTransactionReceipt({ hash });
      return { hash };
    },
    onSuccess: async (_, variables) => {
      await queryClient.invalidateQueries({ queryKey: ['questfire-registry', 'refund-appeals'] });
      await queryClient.invalidateQueries({ queryKey: ['questfire-registry', 'space', variables.spaceId] });
      toast.success('Refund appeal submitted on Arc.');
    },
    onError: (error) => {
      toast.error(getErrorMessage(error));
    },
  });
}

export function useQuestFireSpacePlanPayment(spaceId?: string) {
  const publicClient = usePublicClient({ chainId: arcTestnet.id });

  const paymentQuery = useQuery({
    queryKey: ['questfire-registry', 'space-plan-payment', spaceId],
    enabled: Boolean(spaceId && publicClient && appEnv.arc.escrowAddress),
    queryFn: async () => readSpacePlanPayment(publicClient!, BigInt(spaceId!)),
  });

  return {
    ...paymentQuery,
    payment: paymentQuery.data ?? null,
  };
}

export function useQuestFireRefundAppeals() {
  const publicClient = usePublicClient({ chainId: arcTestnet.id });

  const appealsQuery = useQuery({
    queryKey: ['questfire-registry', 'refund-appeals'],
    enabled: Boolean(publicClient && appEnv.arc.escrowAddress),
    queryFn: async () => readSpacePlanRefundAppeals(publicClient!),
  });

  return {
    ...appealsQuery,
    appeals: appealsQuery.data ?? [],
  };
}

export function useResolveQuestFireRefundAppeal() {
  const { address } = useAccount();
  const publicClient = usePublicClient({ chainId: arcTestnet.id });
  const { data: walletClient } = useWalletClient({ chainId: arcTestnet.id });
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: { appealId: string; action: 'approve' | 'reject' }) => {
      if (!address || !walletClient || !publicClient) {
        throw new Error('Connect an Arc admin wallet before resolving a refund appeal.');
      }

      if (!appEnv.arc.escrowAddress) {
        throw new Error('VITE_ARC_ESCROW_ADDRESS is not configured.');
      }

      const hash = await walletClient.writeContract({
        account: address,
        chain: walletClient.chain,
        address: appEnv.arc.escrowAddress,
        abi: questRewardsEscrowAbi,
        functionName: input.action === 'approve' ? 'approveSpacePlanRefundAppeal' : 'rejectSpacePlanRefundAppeal',
        args: [BigInt(input.appealId)],
      });

      await publicClient.waitForTransactionReceipt({ hash });
      return { hash };
    },
    onSuccess: async (_, variables) => {
      await queryClient.invalidateQueries({ queryKey: ['questfire-registry', 'refund-appeals'] });
      await queryClient.invalidateQueries({ queryKey: ['questfire-registry', 'space'] });
      await queryClient.invalidateQueries({ queryKey: ['questfire-registry', 'spaces'] });
      await queryClient.invalidateQueries({ queryKey: ['questfire-registry', 'space-plan-payment'] });
      toast.success(variables.action === 'approve' ? 'Refund approved and executed.' : 'Refund appeal rejected.');
    },
    onError: (error) => {
      toast.error(getErrorMessage(error));
    },
  });
}

export function useAdminDowngradeQuestFireSpacePlan() {
  const { address } = useAccount();
  const publicClient = usePublicClient({ chainId: arcTestnet.id });
  const { data: walletClient } = useWalletClient({ chainId: arcTestnet.id });
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (spaceId: string) => {
      if (!address || !walletClient || !publicClient) {
        throw new Error('Connect an Arc admin wallet before downgrading a space.');
      }

      if (!appEnv.arc.escrowAddress) {
        throw new Error('VITE_ARC_ESCROW_ADDRESS is not configured.');
      }

      const hash = await walletClient.writeContract({
        account: address,
        chain: walletClient.chain,
        address: appEnv.arc.escrowAddress,
        abi: questRewardsEscrowAbi,
        functionName: 'adminDowngradeSpacePlan',
        args: [BigInt(spaceId)],
      });

      await publicClient.waitForTransactionReceipt({ hash });
      return { hash };
    },
    onSuccess: async (_, spaceId) => {
      await queryClient.invalidateQueries({ queryKey: ['questfire-registry', 'space', spaceId] });
      await queryClient.invalidateQueries({ queryKey: ['questfire-registry', 'spaces'] });
      toast.success('Space downgraded to Free.');
    },
    onError: (error) => {
      toast.error(getErrorMessage(error));
    },
  });
}

export function useQuestFireSpace(spaceId?: string) {
  const publicClient = usePublicClient({ chainId: arcTestnet.id });

  const spaceQuery = useQuery({
    queryKey: ['questfire-registry', 'space', spaceId],
    enabled: Boolean(spaceId && publicClient),
    queryFn: async () => {
      const resolvedSpace = await readSpaceById(publicClient!, BigInt(spaceId!));
      if (!resolvedSpace) {
        return null;
      }

      const creatorIdentity = await readIdentityById(publicClient!, BigInt(resolvedSpace.creatorIdentityId));
      const memberIdentityEntries = await Promise.all(
        resolvedSpace.members.map(async (member) => {
          const identity = await readIdentityById(publicClient!, BigInt(member.identityId));
          return [member.identityId, identity] as const;
        }),
      );

      return {
        space: resolvedSpace,
        creatorIdentity,
        memberIdentities: Object.fromEntries(memberIdentityEntries),
      };
    },
  });

  return {
    ...spaceQuery,
    space: spaceQuery.data?.space ?? null,
    creatorIdentity: spaceQuery.data?.creatorIdentity ?? null,
    memberIdentities: spaceQuery.data?.memberIdentities ?? {},
  };
}

export function useQuestFireSpacesByIds(spaceIds?: string[]) {
  const publicClient = usePublicClient({ chainId: arcTestnet.id });
  const normalizedSpaceIds = Array.from(new Set((spaceIds ?? []).filter(Boolean))).sort();

  const spacesQuery = useQuery({
    queryKey: ['questfire-registry', 'spaces-by-id', normalizedSpaceIds],
    enabled: normalizedSpaceIds.length > 0 && Boolean(publicClient),
    queryFn: async () => {
      const spaces = await Promise.all(
        normalizedSpaceIds.map(async (spaceId) => readSpaceById(publicClient!, BigInt(spaceId))),
      );

      return spaces.filter((space): space is NonNullable<typeof space> => Boolean(space));
    },
  });

  return {
    ...spacesQuery,
    spaces: spacesQuery.data ?? [],
  };
}
