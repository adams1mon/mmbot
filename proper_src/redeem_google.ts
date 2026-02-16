import { ethers } from 'ethers';
import { config } from './config';

const CTF_ADDRESS = '0x4D97DCd97EC945f40cF65F87097ACe5EA0476045';
const USDC_ADDRESS = '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174';

const CTF_ABI = [
  'function redeemPositions(address collateralToken, bytes32 parentCollectionId, bytes32 conditionId, uint[] indexSets)'
];

async function main() {
  const args = process.argv.slice(2);
  if (args.length < 1) {
    console.log("Usage: npx ts-node proper_src/redeem.ts <conditionId>");
    process.exit(1);
  }

  const conditionId = args[0];
  console.log(`Redeeming positions for conditionId: ${conditionId}`);

  if (!config.privateKey) {
    console.error("Private key not found in config.");
    process.exit(1);
  }

  const provider = new ethers.providers.JsonRpcProvider('https://polygon-rpc.com');
  const wallet = new ethers.Wallet(config.privateKey, provider);
  const ctf = new ethers.Contract(CTF_ADDRESS, CTF_ABI, wallet);

  // Standard index sets for binary markets (Outcome A and Outcome B)
  // 1 = 0b01 (Outcome A)
  // 2 = 0b10 (Outcome B)
  const indexSets = [1, 2];
  const parentCollectionId = ethers.constants.HashZero;

  try {
    console.log(`Sending redemption tx to ${CTF_ADDRESS}...`);
    const tx = await ctf.redeemPositions(
      USDC_ADDRESS,
      parentCollectionId,
      conditionId,
      indexSets
    );
    console.log(`Tx sent: ${tx.hash}`);
    await tx.wait();
    console.log("Redemption confirmed!");
  } catch (error) {
    console.error("Error redeeming positions:", error);
  }
}

main();
