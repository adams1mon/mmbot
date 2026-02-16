import { config } from "./config.ts";
import { ethers } from "ethers";
import readline from "readline/promises";

interface Position {
  conditionId: string;
  redeemable: boolean;
  currentValue: string;
  indexSets: number[];
  amount: string;
}

async function getRedeemablePositions(address: string): Promise<Position[]> {
  const response = await fetch("https://data-api.polymarket.com/positions?user=" + address);
  const data = await response.json();

  console.log(data);

  return data.filter(
    (p: Position) => p.redeemable && parseFloat(p.currentValue) > 0
  );
}


const CTF_EXCHANGE = "0x4bFb41d5B3570DeFd03C39a9A4D8dE6Bd8B8982E";

const EIP712_DOMAIN = {
  name: "Polymarket CTF Exchange",
  version: "1",
  chainId: 137,
  verifyingContract: CTF_EXCHANGE,
};

const REDEMPTION_TYPES = {
  Redemption: [
    { name: "conditionId", type: "bytes32" },
    { name: "indexSets", type: "uint256[]" },
    { name: "amount", type: "uint256" },
    { name: "nonce", type: "uint256" },
  ],
};

async function getNonce(address: string): Promise<string> {
  const response = await fetch(`https://clob.polymarket.com/nonce?address=${address}`);
  console.log("nonce response");
  console.log(response);


  const data = await response.json();
  return data.nonce;
}

async function redeemPosition(
  wallet: ethers.Wallet,
  position: Position
): Promise<void> {
  console.log("getting nonce");
  const nonce = await getNonce(wallet.address);
  console.log("got nonce", nonce);

  const message = {
    conditionId: position.conditionId,
    indexSets: position.indexSets,
    amount: position.amount,
    nonce,
  };

  const signature = await wallet._signTypedData(
    EIP712_DOMAIN,
    REDEMPTION_TYPES,
    message
  );

  console.log("got signature", signature);

  const response = await fetch("https://clob.polymarket.com/redeem", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      address: wallet.address,
      conditionId: position.conditionId,
      indexSets: position.indexSets,
      amount: position.amount,
      nonce,
      signature,
    }),
  });

  console.log(response);

  const data = await response.json();
  console.log(`Redeemed condition ${position.conditionId}:`, data);
}


async function main() {
  const positions = await getRedeemablePositions(config.funderAddress);
  const wallet = new ethers.Wallet(config.privateKey, new ethers.providers.JsonRpcProvider("https://polygon-rpc.com"));

  console.log("====================");
  const pos = positions[0];
  console.log(pos);
  console.log("try to redeem?");

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  const answer = await rl.question("Redeem? (y/n): ");
  rl.close();

  if (answer.toLowerCase() !== "y") {
    console.log("Not redeeming.");
    return;
  }

  await redeemPosition(wallet, pos);

}


main();