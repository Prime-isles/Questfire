import { scriptEnv } from '../lib/env.js';
import { writeArcDeployment } from '../lib/deployments.js';
import { deployArcProtocol } from '../lib/arc.js';

async function main() {
  const deployment = await deployArcProtocol();
  writeArcDeployment({
    chainId: scriptEnv.arc.chainId,
    registryAddress: deployment.registryAddress,
    escrowAddress: deployment.escrowAddress,
    claimRouterAddress: deployment.claimRouterAddress,
    fundingRouterAddress: deployment.fundingRouterAddress,
    usdcAddress: deployment.usdcAddress,
    eurcAddress: deployment.eurcAddress,
    supportedTokens: deployment.supportedTokens as Array<{
      symbol: 'USDC' | 'EURC';
      address: `0x${string}`;
      decimals: number;
    }>,
    operatorAddress: deployment.operatorAddress,
    treasuryAddress: deployment.treasuryAddress,
    payoutSignerAddress: deployment.operatorAddress,
    txHash: deployment.escrowTxHash,
    deployedAt: new Date().toISOString(),
  });

  console.log(JSON.stringify({
    network: 'arc-testnet',
    registryAddress: deployment.registryAddress,
    escrowAddress: deployment.escrowAddress,
    claimRouterAddress: deployment.claimRouterAddress,
    fundingRouterAddress: deployment.fundingRouterAddress,
    txHash: deployment.escrowTxHash,
    operatorAddress: deployment.operatorAddress,
  }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
