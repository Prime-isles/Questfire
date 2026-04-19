import fs from 'node:fs';
import { migrateArcEscrowSuite } from '../lib/arc.js';
import { readArcDeployment, writeArcDeployment } from '../lib/deployments.js';
import { scriptEnv } from '../lib/env.js';

function upsertEnvLine(source: string, key: string, value: string) {
  const line = `${key}=${value}`;
  return source.match(new RegExp(`^${key}=.*$`, 'm'))
    ? source.replace(new RegExp(`^${key}=.*$`, 'm'), line)
    : `${source.trimEnd()}\n${line}\n`;
}

async function main() {
  const existingDeployment = readArcDeployment();
  if (!existingDeployment) {
    throw new Error('Arc deployment not found. Run pnpm arc:deploy:escrow first.');
  }

  const migration = await migrateArcEscrowSuite();

  writeArcDeployment({
    ...existingDeployment,
    chainId: scriptEnv.arc.chainId,
    registryAddress: migration.registryAddress,
    escrowAddress: migration.escrowAddress,
    claimRouterAddress: migration.claimRouterAddress,
    fundingRouterAddress: migration.fundingRouterAddress,
    usdcAddress: migration.usdcAddress,
    eurcAddress: migration.eurcAddress,
    supportedTokens: migration.supportedTokens,
    operatorAddress: migration.operatorAddress,
    treasuryAddress: migration.treasuryAddress,
    payoutSignerAddress: migration.operatorAddress,
    txHash: migration.escrowTxHash,
    deployedAt: new Date().toISOString(),
  });

  const envPath = `${process.cwd()}\\.env`;
  if (fs.existsSync(envPath)) {
    const current = fs.readFileSync(envPath, 'utf8');
    let next = upsertEnvLine(current, 'VITE_ARC_REGISTRY_ADDRESS', migration.registryAddress);
    next = upsertEnvLine(next, 'VITE_ARC_ESCROW_ADDRESS', migration.escrowAddress);
    next = upsertEnvLine(next, 'VITE_ARC_CLAIM_ROUTER_ADDRESS', migration.claimRouterAddress);
    next = upsertEnvLine(next, 'VITE_ARC_FUNDING_ROUTER_ADDRESS', migration.fundingRouterAddress);
    fs.writeFileSync(envPath, next);
  }

  console.log(JSON.stringify({
    network: 'arc-testnet',
    registryAddress: migration.registryAddress,
    escrowAddress: migration.escrowAddress,
    claimRouterAddress: migration.claimRouterAddress,
    fundingRouterAddress: migration.fundingRouterAddress,
    escrowTxHash: migration.escrowTxHash,
    claimRouterTxHash: migration.claimRouterTxHash,
    setRegistryEscrowTxHash: migration.setRegistryEscrowTxHash,
    setClaimRouterTxHash: migration.setClaimRouterTxHash,
    setOperatorTxHash: migration.setOperatorTxHash,
    setFundingRouterOperatorTxHash: migration.setFundingRouterOperatorTxHash,
    setTreasuryTxHash: migration.setTreasuryTxHash,
    setFundingRouterEscrowTxHash: migration.setFundingRouterEscrowTxHash,
    operatorAddress: migration.operatorAddress,
    treasuryAddress: migration.treasuryAddress,
  }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
