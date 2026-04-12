import { scriptEnv } from '../lib/env.js';
import { writeArcDeployment } from '../lib/deployments.js';
import { deployEscrowContract } from '../lib/arc.js';

async function main() {
  const deployment = await deployEscrowContract();
  writeArcDeployment({
    chainId: scriptEnv.arc.chainId,
    escrowAddress: deployment.contractAddress,
    usdcAddress: deployment.usdcAddress,
    eurcAddress: deployment.eurcAddress,
    supportedTokens: deployment.supportedTokens as Array<{
      symbol: 'USDC' | 'EURC';
      address: `0x${string}`;
      decimals: number;
    }>,
    operatorAddress: deployment.operatorAddress,
    payoutSignerAddress: deployment.payoutSignerAddress,
    treasuryAddress: deployment.treasuryAddress,
    txHash: deployment.hash,
    deployedAt: new Date().toISOString(),
  });

  console.log(JSON.stringify({
    network: 'arc-testnet',
    escrowAddress: deployment.contractAddress,
    txHash: deployment.hash,
    operatorAddress: deployment.operatorAddress,
    payoutSignerAddress: deployment.payoutSignerAddress,
  }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
