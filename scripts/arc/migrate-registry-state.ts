import { type Abi } from 'viem';
import { createArcClients, compileArcContracts } from '../lib/arc.js';
import { readArcDeployment } from '../lib/deployments.js';
import { resolveArcFeeParams } from '../../src/lib/protocol/arc-network.js';
import { resolveRequiredArcDeploymentEnv, scriptEnv } from '../lib/env.js';

const sourceRegistryAbi = [
  {
    type: 'function',
    name: 'nextIdentityId',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'uint256', internalType: 'uint256' }],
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
] as const satisfies Abi;

const targetRegistryAbi = [
  {
    type: 'function',
    name: 'identityOfWallet',
    stateMutability: 'view',
    inputs: [{ name: '', type: 'address', internalType: 'address' }],
    outputs: [{ name: '', type: 'uint256', internalType: 'uint256' }],
  },
  {
    type: 'function',
    name: 'createIdentityFor',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'wallet', type: 'address', internalType: 'address' },
      { name: 'name', type: 'string', internalType: 'string' },
      { name: 'bio', type: 'string', internalType: 'string' },
      { name: 'imageUri', type: 'string', internalType: 'string' },
    ],
    outputs: [{ name: '', type: 'uint256', internalType: 'uint256' }],
  },
  {
    type: 'function',
    name: 'createSpaceFor',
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
    name: 'getSpaceIdsByIdentity',
    stateMutability: 'view',
    inputs: [{ name: 'identityId', type: 'uint256', internalType: 'uint256' }],
    outputs: [{ name: '', type: 'uint256[]', internalType: 'uint256[]' }],
  },
  {
    type: 'function',
    name: 'addSpaceMemberFor',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'spaceId', type: 'uint256', internalType: 'uint256' },
      { name: 'identityId', type: 'uint256', internalType: 'uint256' },
      { name: 'role', type: 'uint8', internalType: 'uint8' },
    ],
    outputs: [],
  },
] as const satisfies Abi;

async function main() {
  const deployment = readArcDeployment();
  if (!deployment) {
    throw new Error('No target Arc deployment found. Deploy the new protocol first.');
  }

  const sourceRegistryAddress =
    (process.env.ARC_SOURCE_REGISTRY_ADDRESS as `0x${string}` | undefined) ||
    (scriptEnv.arc.registryAddress as `0x${string}` | '');

  if (!sourceRegistryAddress) {
    throw new Error('Set ARC_SOURCE_REGISTRY_ADDRESS to the current registry you want to migrate from.');
  }

  if (sourceRegistryAddress.toLowerCase() === deployment.registryAddress.toLowerCase()) {
    throw new Error('Source and target registry addresses are the same. Refusing to migrate.');
  }

  const env = resolveRequiredArcDeploymentEnv();
  const { account, publicClient, walletClient } = createArcClients(env.deployerPrivateKey);
  const { registry } = compileArcContracts();
  const latestBlock = await publicClient.getBlock();
  const feeConfig = resolveArcFeeParams(latestBlock.baseFeePerGas ?? undefined);

  const sourceNextIdentityId = await publicClient.readContract({
    address: sourceRegistryAddress,
    abi: sourceRegistryAbi,
    functionName: 'nextIdentityId',
  });
  const sourceNextSpaceId = await publicClient.readContract({
    address: sourceRegistryAddress,
    abi: sourceRegistryAbi,
    functionName: 'nextSpaceId',
  });

  const identityIdMap = new Map<string, bigint>();
  const migratedIdentities: Array<{ sourceIdentityId: string; targetIdentityId: string; owner: string }> = [];
  const migratedSpaces: Array<{ sourceSpaceId: string; targetSpaceId: string | null; plan: number; membersMigrated: number }> = [];

  for (let identityId = 1n; identityId < sourceNextIdentityId; identityId += 1n) {
    const identity = await publicClient.readContract({
      address: sourceRegistryAddress,
      abi: sourceRegistryAbi,
      functionName: 'identities',
      args: [identityId],
    });

    const [id, owner, name, bio, imageUri, exists, deleted, blacklisted] = identity;
    if (!exists || deleted || blacklisted) {
      continue;
    }

    let targetIdentityId = await publicClient.readContract({
      address: deployment.registryAddress,
      abi: targetRegistryAbi,
      functionName: 'identityOfWallet',
      args: [owner],
    });

    if (targetIdentityId === 0n) {
      const hash = await walletClient.writeContract({
        address: deployment.registryAddress,
        abi: registry.abi,
        functionName: 'createIdentityFor',
        args: [owner, name, bio, imageUri],
        account,
        chain: walletClient.chain,
        ...feeConfig,
      });

      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== 'success') {
        throw new Error(`Failed to migrate identity ${id.toString()}: target transaction reverted.`);
      }
      targetIdentityId = await publicClient.readContract({
        address: deployment.registryAddress,
        abi: targetRegistryAbi,
        functionName: 'identityOfWallet',
        args: [owner],
      });
    }

    identityIdMap.set(id.toString(), targetIdentityId);
    migratedIdentities.push({
      sourceIdentityId: id.toString(),
      targetIdentityId: targetIdentityId.toString(),
      owner,
    });
  }

  for (let spaceId = 1n; spaceId < sourceNextSpaceId; spaceId += 1n) {
    const space = await publicClient.readContract({
      address: sourceRegistryAddress,
      abi: sourceRegistryAbi,
      functionName: 'spaces',
      args: [spaceId],
    });

    const [id, sourceIdentityId, name, intro, logoUri, xUrl, categoryMask, tokenInfo, plan, exists, deleted] = space;
    if (!exists || deleted) {
      continue;
    }

    const targetIdentityId = identityIdMap.get(sourceIdentityId.toString());
    if (!targetIdentityId) {
      continue;
    }

    const targetPlan = 0;

    const hash = await walletClient.writeContract({
      address: deployment.registryAddress,
      abi: registry.abi,
      functionName: 'createSpaceFor',
      args: [targetIdentityId, name, intro, logoUri, xUrl, categoryMask, tokenInfo, targetPlan],
      account,
      chain: walletClient.chain,
      ...feeConfig,
    });

    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    const targetSpaceIds = await publicClient.readContract({
      address: deployment.registryAddress,
      abi: targetRegistryAbi,
      functionName: 'getSpaceIdsByIdentity',
      args: [targetIdentityId],
    });
    const targetSpaceId = receipt.status === 'success' && (targetSpaceIds as bigint[]).length > 0
      ? (targetSpaceIds as bigint[])[(targetSpaceIds as bigint[]).length - 1].toString()
      : null;

    let migratedMemberCount = 0;
    if (targetSpaceId) {
      const memberIds = await publicClient.readContract({
        address: sourceRegistryAddress,
        abi: sourceRegistryAbi,
        functionName: 'getSpaceMemberIds',
        args: [spaceId],
      });

      for (const sourceMemberIdentityId of memberIds as bigint[]) {
        if (sourceMemberIdentityId === sourceIdentityId) {
          continue;
        }

        const membership = await publicClient.readContract({
          address: sourceRegistryAddress,
          abi: sourceRegistryAbi,
          functionName: 'spaceMembership',
          args: [spaceId, sourceMemberIdentityId],
        });

        const [active, role] = membership as readonly [boolean, number, bigint];
        if (!active) {
          continue;
        }

        const targetMemberIdentityId = identityIdMap.get(sourceMemberIdentityId.toString());
        if (!targetMemberIdentityId) {
          continue;
        }

        const memberHash = await walletClient.writeContract({
          address: deployment.registryAddress,
          abi: registry.abi,
          functionName: 'addSpaceMemberFor',
          args: [BigInt(targetSpaceId), targetMemberIdentityId, role],
          account,
          chain: walletClient.chain,
          ...feeConfig,
        });

        const memberReceipt = await publicClient.waitForTransactionReceipt({ hash: memberHash });
        if (memberReceipt.status !== 'success') {
          throw new Error(`Failed to migrate member ${sourceMemberIdentityId.toString()} for space ${id.toString()}.`);
        }

        migratedMemberCount += 1;
      }
    }

    migratedSpaces.push({
      sourceSpaceId: id.toString(),
      targetSpaceId,
      plan: targetPlan,
      membersMigrated: migratedMemberCount,
    });
  }

  console.log(JSON.stringify({
    sourceRegistryAddress,
    targetRegistryAddress: deployment.registryAddress,
    migratedIdentities,
    migratedSpaces,
    notes: [
      'Categories are preserved when the source registry already stores categoryMask.',
      'Space memberships are preserved when source member identities exist in the target registry.',
      'Migrated spaces are recreated on the Free plan. Pro status must be re-earned through the new explicit payment path.',
    ],
  }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
