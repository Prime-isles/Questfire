import {
  decodeEventLog,
  type Abi,
  type Address,
  type PublicClient,
  type WalletClient,
} from 'viem';
import { appEnv } from '@/lib/env';
import type { Identity, QuestTrack, Space, SpaceMember, SpacePlan } from '@/lib/types/platform';
import { QUEST_TRACKS } from '@/lib/types/platform';

export const questFireRegistryAbi = [
  {
    type: 'function',
    name: 'identityOfWallet',
    stateMutability: 'view',
    inputs: [{ name: '', type: 'address', internalType: 'address' }],
    outputs: [{ name: '', type: 'uint256', internalType: 'uint256' }],
  },
  {
    type: 'function',
    name: 'identities',
    stateMutability: 'view',
    inputs: [{ name: '', type: 'uint256', internalType: 'uint256' }],
    outputs: [
      { name: 'id', type: 'uint256', internalType: 'uint256' },
      { name: 'owner', type: 'address', internalType: 'address' },
      { name: 'name', type: 'string', internalType: 'string' },
      { name: 'bio', type: 'string', internalType: 'string' },
      { name: 'imageUri', type: 'string', internalType: 'string' },
      { name: 'exists', type: 'bool', internalType: 'bool' },
      { name: 'deleted', type: 'bool', internalType: 'bool' },
      { name: 'blacklisted', type: 'bool', internalType: 'bool' },
      { name: 'createdAt', type: 'uint64', internalType: 'uint64' },
      { name: 'updatedAt', type: 'uint64', internalType: 'uint64' },
    ],
  },
  {
    type: 'function',
    name: 'createIdentity',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'name', type: 'string', internalType: 'string' },
      { name: 'bio', type: 'string', internalType: 'string' },
      { name: 'imageUri', type: 'string', internalType: 'string' },
    ],
    outputs: [{ name: '', type: 'uint256', internalType: 'uint256' }],
  },
  {
    type: 'function',
    name: 'updateIdentity',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'identityId', type: 'uint256', internalType: 'uint256' },
      { name: 'name', type: 'string', internalType: 'string' },
      { name: 'bio', type: 'string', internalType: 'string' },
      { name: 'imageUri', type: 'string', internalType: 'string' },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'getSpaceIdsByIdentity',
    stateMutability: 'view',
    inputs: [{ name: 'identityId', type: 'uint256', internalType: 'uint256' }],
    outputs: [{ name: '', type: 'uint256[]', internalType: 'uint256[]' }],
  },
  {
    type: 'function',
    name: 'getManagedSpaceIdsByIdentity',
    stateMutability: 'view',
    inputs: [{ name: 'identityId', type: 'uint256', internalType: 'uint256' }],
    outputs: [{ name: '', type: 'uint256[]', internalType: 'uint256[]' }],
  },
  {
    type: 'function',
    name: 'nextSpaceId',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'uint256', internalType: 'uint256' }],
  },
  {
    type: 'function',
    name: 'getSpaceMemberIds',
    stateMutability: 'view',
    inputs: [{ name: 'spaceId', type: 'uint256', internalType: 'uint256' }],
    outputs: [{ name: '', type: 'uint256[]', internalType: 'uint256[]' }],
  },
  {
    type: 'function',
    name: 'spaceMembership',
    stateMutability: 'view',
    inputs: [
      { name: '', type: 'uint256', internalType: 'uint256' },
      { name: '', type: 'uint256', internalType: 'uint256' },
    ],
    outputs: [
      { name: 'active', type: 'bool', internalType: 'bool' },
      { name: 'role', type: 'uint8', internalType: 'uint8' },
      { name: 'joinedAt', type: 'uint64', internalType: 'uint64' },
    ],
  },
  {
    type: 'function',
    name: 'spaces',
    stateMutability: 'view',
    inputs: [{ name: '', type: 'uint256', internalType: 'uint256' }],
    outputs: [
      { name: 'id', type: 'uint256', internalType: 'uint256' },
      { name: 'identityId', type: 'uint256', internalType: 'uint256' },
      { name: 'name', type: 'string', internalType: 'string' },
      { name: 'intro', type: 'string', internalType: 'string' },
      { name: 'logoUri', type: 'string', internalType: 'string' },
      { name: 'xUrl', type: 'string', internalType: 'string' },
      { name: 'categoryMask', type: 'uint256', internalType: 'uint256' },
      { name: 'tokenInfo', type: 'string', internalType: 'string' },
      { name: 'plan', type: 'uint8', internalType: 'uint8' },
      { name: 'exists', type: 'bool', internalType: 'bool' },
      { name: 'deleted', type: 'bool', internalType: 'bool' },
      { name: 'createdAt', type: 'uint64', internalType: 'uint64' },
      { name: 'updatedAt', type: 'uint64', internalType: 'uint64' },
    ],
  },
  {
    type: 'function',
    name: 'createSpace',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'creatorIdentityId', type: 'uint256', internalType: 'uint256' },
      { name: 'name', type: 'string', internalType: 'string' },
      { name: 'intro', type: 'string', internalType: 'string' },
      { name: 'logoUri', type: 'string', internalType: 'string' },
      { name: 'xUrl', type: 'string', internalType: 'string' },
      { name: 'categoryMask', type: 'uint256', internalType: 'uint256' },
      { name: 'tokenInfo', type: 'string', internalType: 'string' },
      { name: 'plan', type: 'uint8', internalType: 'uint8' },
    ],
    outputs: [{ name: '', type: 'uint256', internalType: 'uint256' }],
  },
  {
    type: 'function',
    name: 'updateSpace',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'spaceId', type: 'uint256', internalType: 'uint256' },
      { name: 'name', type: 'string', internalType: 'string' },
      { name: 'intro', type: 'string', internalType: 'string' },
      { name: 'logoUri', type: 'string', internalType: 'string' },
      { name: 'xUrl', type: 'string', internalType: 'string' },
      { name: 'categoryMask', type: 'uint256', internalType: 'uint256' },
      { name: 'tokenInfo', type: 'string', internalType: 'string' },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'addSpaceMember',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'spaceId', type: 'uint256', internalType: 'uint256' },
      { name: 'identityId', type: 'uint256', internalType: 'uint256' },
      { name: 'role', type: 'uint8', internalType: 'uint8' },
    ],
    outputs: [],
  },
  {
    type: 'event',
    name: 'IdentityCreated',
    anonymous: false,
    inputs: [
      { indexed: true, name: 'identityId', type: 'uint256', internalType: 'uint256' },
      { indexed: true, name: 'owner', type: 'address', internalType: 'address' },
    ],
  },
  {
    type: 'event',
    name: 'SpaceCreated',
    anonymous: false,
    inputs: [
      { indexed: true, name: 'spaceId', type: 'uint256', internalType: 'uint256' },
      { indexed: true, name: 'creatorIdentityId', type: 'uint256', internalType: 'uint256' },
    ],
  },
] as const satisfies Abi;

type RegistryIdentityRecord = readonly [
  bigint,
  Address,
  string,
  string,
  string,
  boolean,
  boolean,
  boolean,
  bigint,
  bigint,
];

type RegistrySpaceRecord = readonly [
  bigint,
  bigint,
  string,
  string,
  string,
  string,
  bigint,
  string,
  number,
  boolean,
  boolean,
  bigint,
  bigint,
];

type RegistrySpaceMemberRecord = readonly [boolean, number, bigint];

export interface RegistrySpaceView extends Space {
  categoryMask?: string;
}

function toIsoDate(timestamp: bigint) {
  return new Date(Number(timestamp) * 1000).toISOString();
}

function decodeSpaceMemberRole(role: number | bigint): SpaceMember['role'] {
  return Number(role) === 0 ? 'creator' : 'moderator';
}

export function getQuestFireRegistryAddress() {
  if (!appEnv.arc.registryAddress) {
    throw new Error('VITE_ARC_REGISTRY_ADDRESS is not configured.');
  }

  return appEnv.arc.registryAddress;
}

export function encodeSpacePlan(plan: SpacePlan) {
  return plan === 'pro' ? 1 : 0;
}

export function decodeSpacePlan(plan: number | bigint): SpacePlan {
  return Number(plan) === 1 ? 'pro' : 'free';
}

export function encodeSpaceCategoryMask(categories: readonly QuestTrack[]) {
  return categories.reduce((mask, category) => {
    const index = QUEST_TRACKS.indexOf(category);
    return index >= 0 ? mask | (1n << BigInt(index)) : mask;
  }, 0n);
}

export function decodeSpaceCategoryMask(categoryMask: bigint) {
  return QUEST_TRACKS.filter((_, index) => ((categoryMask >> BigInt(index)) & 1n) === 1n);
}

export function mapRegistryIdentity(identity: RegistryIdentityRecord): Identity | null {
  const [id, owner, name, bio, imageUri, exists, deleted, blacklisted, createdAt] = identity;

  if (!exists || deleted || blacklisted) {
    return null;
  }

  return {
    id: id.toString(),
    walletAddress: owner,
    name,
    bio,
    imageUrl: imageUri,
    createdAt: toIsoDate(createdAt),
  };
}

export function mapRegistrySpace(space: RegistrySpaceRecord, members: SpaceMember[]): RegistrySpaceView | null {
  const [id, creatorIdentityId, name, intro, logoUri, xUrl, categoryMask, tokenInfo, plan, exists, deleted, createdAt] = space;

  if (!exists || deleted) {
    return null;
  }

  return {
    id: id.toString(),
    name,
    introduction: intro,
    logoUrl: logoUri,
    xAccountUrl: xUrl,
    categories: decodeSpaceCategoryMask(categoryMask),
    categoryMask: categoryMask.toString(),
    tokenInfo,
    plan: decodeSpacePlan(plan),
    creatorIdentityId: creatorIdentityId.toString(),
    members,
    createdAt: toIsoDate(createdAt),
  };
}

async function readSpaceMembers(publicClient: PublicClient, spaceId: bigint) {
  const registryAddress = getQuestFireRegistryAddress();
  const memberIds = await publicClient.readContract({
    address: registryAddress,
    abi: questFireRegistryAbi,
    functionName: 'getSpaceMemberIds',
    args: [spaceId],
  });

  const memberships = await Promise.all(
    (memberIds as bigint[]).map(async (identityId) => {
      const member = await publicClient.readContract({
        address: registryAddress,
        abi: questFireRegistryAbi,
        functionName: 'spaceMembership',
        args: [spaceId, identityId],
      });

      const [active, role, joinedAt] = member as RegistrySpaceMemberRecord;
      if (!active) {
        return null;
      }

      return {
        identityId: identityId.toString(),
        role: decodeSpaceMemberRole(role),
        joinedAt: toIsoDate(joinedAt),
      } satisfies SpaceMember;
    }),
  );

  return memberships.filter((member): member is SpaceMember => Boolean(member));
}

async function readRegistrySpace(publicClient: PublicClient, spaceId: bigint) {
  const registryAddress = getQuestFireRegistryAddress();
  const [space, members] = await Promise.all([
    publicClient.readContract({
      address: registryAddress,
      abi: questFireRegistryAbi,
      functionName: 'spaces',
      args: [spaceId],
    }),
    readSpaceMembers(publicClient, spaceId),
  ]);

  return mapRegistrySpace(space as RegistrySpaceRecord, members);
}

export async function readIdentityByWallet(publicClient: PublicClient, wallet: Address) {
  const registryAddress = getQuestFireRegistryAddress();
  const identityId = await publicClient.readContract({
    address: registryAddress,
    abi: questFireRegistryAbi,
    functionName: 'identityOfWallet',
    args: [wallet],
  });

  if (identityId === 0n) {
    return null;
  }

  const identity = await publicClient.readContract({
    address: registryAddress,
    abi: questFireRegistryAbi,
    functionName: 'identities',
    args: [identityId],
  });

  return mapRegistryIdentity(identity as RegistryIdentityRecord);
}

export async function readIdentityById(publicClient: PublicClient, identityId: bigint) {
  const identity = await publicClient.readContract({
    address: getQuestFireRegistryAddress(),
    abi: questFireRegistryAbi,
    functionName: 'identities',
    args: [identityId],
  });

  return mapRegistryIdentity(identity as RegistryIdentityRecord);
}

export async function readSpacesByIdentity(publicClient: PublicClient, identityId: bigint) {
  const registryAddress = getQuestFireRegistryAddress();
  let allSpaceIds: bigint[];

  try {
    const managedSpaceIds = await publicClient.readContract({
      address: registryAddress,
      abi: questFireRegistryAbi,
      functionName: 'getManagedSpaceIdsByIdentity',
      args: [identityId],
    });

    allSpaceIds = managedSpaceIds as bigint[];
  } catch {
    const [createdSpaceIds, nextSpaceId] = await Promise.all([
      publicClient.readContract({
        address: registryAddress,
        abi: questFireRegistryAbi,
        functionName: 'getSpaceIdsByIdentity',
        args: [identityId],
      }),
      publicClient.readContract({
        address: registryAddress,
        abi: questFireRegistryAbi,
        functionName: 'nextSpaceId',
      }),
    ]);

    const createdIdStrings = new Set((createdSpaceIds as bigint[]).map((spaceId) => spaceId.toString()));
    const membershipCandidateIds = Array.from({ length: Number(nextSpaceId) - 1 }, (_, index) => BigInt(index + 1)).filter(
      (spaceId) => !createdIdStrings.has(spaceId.toString()),
    );

    const joinedSpaceIds = await Promise.all(
      membershipCandidateIds.map(async (spaceId) => {
        const membership = await publicClient.readContract({
          address: registryAddress,
          abi: questFireRegistryAbi,
          functionName: 'spaceMembership',
          args: [spaceId, identityId],
        });

        const [active] = membership as RegistrySpaceMemberRecord;
        return active ? spaceId : null;
      }),
    );

    allSpaceIds = [
      ...(createdSpaceIds as bigint[]),
      ...joinedSpaceIds.filter((spaceId): spaceId is bigint => spaceId !== null),
    ];
  }

  const spaces = await Promise.all(
    allSpaceIds.map(async (spaceId) => readRegistrySpace(publicClient, spaceId)),
  );

  return spaces.filter((space): space is RegistrySpaceView => Boolean(space));
}

export async function readSpaceById(publicClient: PublicClient, spaceId: bigint) {
  return readRegistrySpace(publicClient, spaceId);
}

export async function createIdentityOnRegistry(
  walletClient: WalletClient,
  publicClient: PublicClient,
  account: Address,
  input: { name: string; bio: string; imageUrl: string },
) {
  const hash = await walletClient.writeContract({
    account,
    chain: walletClient.chain,
    address: getQuestFireRegistryAddress(),
    abi: questFireRegistryAbi,
    functionName: 'createIdentity',
    args: [input.name, input.bio, input.imageUrl],
  });

  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  const createdLog = receipt.logs.find((log) => {
    try {
      const decoded = decodeEventLog({
        abi: questFireRegistryAbi,
        data: log.data,
        topics: log.topics,
      });

      return decoded.eventName === 'IdentityCreated';
    } catch {
      return false;
    }
  });

  if (!createdLog) {
    return { hash, identityId: null };
  }

  const decoded = decodeEventLog({
    abi: questFireRegistryAbi,
    data: createdLog.data,
    topics: createdLog.topics,
  });

  return {
    hash,
    identityId: decoded.eventName === 'IdentityCreated' ? decoded.args.identityId?.toString() ?? null : null,
  };
}

export async function updateIdentityOnRegistry(
  walletClient: WalletClient,
  publicClient: PublicClient,
  account: Address,
  input: { identityId: bigint; name: string; bio: string; imageUrl: string },
) {
  const hash = await walletClient.writeContract({
    account,
    chain: walletClient.chain,
    address: getQuestFireRegistryAddress(),
    abi: questFireRegistryAbi,
    functionName: 'updateIdentity',
    args: [input.identityId, input.name, input.bio, input.imageUrl],
  });

  await publicClient.waitForTransactionReceipt({ hash });
  return hash;
}

export async function createSpaceOnRegistry(
  walletClient: WalletClient,
  publicClient: PublicClient,
  account: Address,
  input: {
    creatorIdentityId: bigint;
    name: string;
    introduction: string;
    logoUrl: string;
    xAccountUrl: string;
    categories: readonly QuestTrack[];
    tokenInfo: string;
    plan: SpacePlan;
  },
) {
  const hash = await walletClient.writeContract({
    account,
    chain: walletClient.chain,
    address: getQuestFireRegistryAddress(),
    abi: questFireRegistryAbi,
    functionName: 'createSpace',
    args: [
      input.creatorIdentityId,
      input.name,
      input.introduction,
      input.logoUrl,
      input.xAccountUrl,
      encodeSpaceCategoryMask(input.categories),
      input.tokenInfo,
      encodeSpacePlan(input.plan),
    ],
  });

  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  const createdLog = receipt.logs.find((log) => {
    try {
      const decoded = decodeEventLog({
        abi: questFireRegistryAbi,
        data: log.data,
        topics: log.topics,
      });

      return decoded.eventName === 'SpaceCreated';
    } catch {
      return false;
    }
  });

  if (!createdLog) {
    return { hash, spaceId: null };
  }

  const decoded = decodeEventLog({
    abi: questFireRegistryAbi,
    data: createdLog.data,
    topics: createdLog.topics,
  });

  return {
    hash,
    spaceId: decoded.eventName === 'SpaceCreated' ? decoded.args.spaceId?.toString() ?? null : null,
  };
}

export async function updateSpaceOnRegistry(
  walletClient: WalletClient,
  publicClient: PublicClient,
  account: Address,
  input: {
    spaceId: bigint;
    name: string;
    introduction: string;
    logoUrl: string;
    xAccountUrl: string;
    categories: readonly QuestTrack[];
    tokenInfo: string;
  },
) {
  const hash = await walletClient.writeContract({
    account,
    chain: walletClient.chain,
    address: getQuestFireRegistryAddress(),
    abi: questFireRegistryAbi,
    functionName: 'updateSpace',
    args: [
      input.spaceId,
      input.name,
      input.introduction,
      input.logoUrl,
      input.xAccountUrl,
      encodeSpaceCategoryMask(input.categories),
      input.tokenInfo,
    ],
  });

  await publicClient.waitForTransactionReceipt({ hash });
  return hash;
}

export async function addSpaceMemberOnRegistry(
  walletClient: WalletClient,
  publicClient: PublicClient,
  account: Address,
  input: {
    spaceId: bigint;
    identityId: bigint;
    role: number;
  },
) {
  const hash = await walletClient.writeContract({
    account,
    chain: walletClient.chain,
    address: getQuestFireRegistryAddress(),
    abi: questFireRegistryAbi,
    functionName: 'addSpaceMember',
    args: [input.spaceId, input.identityId, input.role],
  });

  await publicClient.waitForTransactionReceipt({ hash });
  return hash;
}
