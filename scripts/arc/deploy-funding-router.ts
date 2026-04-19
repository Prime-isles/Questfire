import fs from 'node:fs';
import { deployArcFundingRouter } from '../lib/arc.js';
import { readArcDeployment, writeArcDeployment } from '../lib/deployments.js';

async function main() {
  const existingDeployment = readArcDeployment();
  if (!existingDeployment) {
    throw new Error('Arc deployment not found. Run pnpm arc:deploy:escrow first.');
  }

  const deployment = await deployArcFundingRouter();

  writeArcDeployment({
    ...existingDeployment,
    fundingRouterAddress: deployment.fundingRouterAddress,
  });

  const envPath = `${process.cwd()}\\.env`;
  if (fs.existsSync(envPath)) {
    const current = fs.readFileSync(envPath, 'utf8');
    const line = `VITE_ARC_FUNDING_ROUTER_ADDRESS=${deployment.fundingRouterAddress}`;
    const next = current.match(/^VITE_ARC_FUNDING_ROUTER_ADDRESS=.*$/m)
      ? current.replace(/^VITE_ARC_FUNDING_ROUTER_ADDRESS=.*$/m, line)
      : `${current.trimEnd()}\n${line}\n`;
    fs.writeFileSync(envPath, next);
  }

  console.log(JSON.stringify({
    network: 'arc-testnet',
    escrowAddress: deployment.escrowAddress,
    fundingRouterAddress: deployment.fundingRouterAddress,
    fundingRouterTxHash: deployment.fundingRouterTxHash,
    setFundingRouterOperatorTxHash: deployment.setFundingRouterOperatorTxHash,
    operatorAddress: deployment.operatorAddress,
    bridgeExecutorAddress: deployment.bridgeExecutorAddress,
  }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
