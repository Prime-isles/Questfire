import { scriptEnv } from '../lib/env';
import { writeGenLayerDeployment } from '../lib/deployments';
import { deployGenLayerContract } from '../lib/genlayer';

async function main() {
  if (!scriptEnv.genlayer.privateKey) {
    throw new Error('GENLAYER_PRIVATE_KEY is required to deploy the verifier');
  }

  const deployment = await deployGenLayerContract('contracts/genlayer/QuestArenaVerifier.py', scriptEnv.genlayer.privateKey);
  writeGenLayerDeployment({
    chain: scriptEnv.genlayer.chain,
    verifierAddress: deployment.contractAddress,
    txHash: deployment.txHash,
    deployedAt: new Date().toISOString(),
  });

  console.log(JSON.stringify({
    network: scriptEnv.genlayer.chain,
    verifierAddress: deployment.contractAddress,
    txHash: deployment.txHash,
  }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
