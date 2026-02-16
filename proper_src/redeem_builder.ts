import axios from "axios";
import { ethers } from "ethers";
import { RelayClient } from "@polymarket/builder-relayer-client";
import { BuilderConfig } from "@polymarket/builder-signing-sdk";
import { encodeFunctionData } from "viem";
import { zeroHash } from "viem";
import { config } from "./config.ts";
import readline from "readline/promises";
import * as fs from "fs";
import * as path from "path";

const LOG_FILE = path.join(process.cwd(), "redeemed_positions.log");

function logRedemption(position: RedeemPosition, txHash: string) {
  const timestamp = new Date().toISOString();
  const logEntry = {
    timestamp,
    position,
    txHash
  };
  fs.appendFileSync(LOG_FILE, JSON.stringify(logEntry) + "\n");
  console.log(`Logged redemption to ${LOG_FILE}`);
}


export interface BuilderCredentials {
  apiKey: string;
  secret: string;
  passphrase: string;
}

export interface RedeemPosition {
  conditionId: string;
  indexSet: number;
  title: string;
  description: string;
  outcome: string;
  outcomeIndex: number;
  asset: string;
  size: string;
  currentValue: string;
  cashPnl: string;
}

// interface Position {
//   conditionId: string;
//   redeemable: boolean;
//   currentValue: string;
//   indexSet: number;
//   amount: string;
// }


async function fetchRedeemablePositions(
  ownerAddress: string,
  dataApiUrl = "https://data-api.polymarket.com"
): Promise<RedeemPosition[]> {
  const response = await axios.get(`${dataApiUrl}/positions`, {
    params: { user: ownerAddress.toLowerCase() },
    timeout: 30_000,
  });

  const seen = new Set<string>();
  const positions: RedeemPosition[] = [];

  for (const p of response.data) {
    if (!p?.redeemable) continue;


    console.log("---------------------------------------------------");
    console.log("Found Redeemable Position:");
    console.log(p);
    console.log("---------------------------------------------------");

    const conditionId: string = p.conditionId.startsWith("0x")
      ? p.conditionId.toLowerCase()
      : `0x${p.conditionId.toLowerCase()}`;

    // outcomeIndex is 0-based; indexSet is outcomeIndex + 1
    const indexSet: number =
      p.outcomeIndex != null ? Number(p.outcomeIndex) + 1 : 2;

    const key = `${conditionId}-${indexSet}`;
    if (seen.has(key)) continue;
    seen.add(key);

    positions.push({
      conditionId,
      indexSet,
      title: p.title,
      description: p.description,
      outcome: p.outcome,
      outcomeIndex: p.outcomeIndex,
      asset: p.asset,
      size: p.size,
      currentValue: p.currentValue,
      cashPnl: p.cashPnl
    });
  }

  return positions;
}

function createRelayClient(
  privateKey: string,
  chainId: number,
  rpcUrl: string,
  relayerUrl: string,
  creds: BuilderCredentials
): RelayClient {
  const provider = new ethers.providers.StaticJsonRpcProvider(rpcUrl, {
    name: "polygon",
    chainId,
  });
  const signer = new ethers.Wallet(privateKey, provider);

  const builderConfig = new BuilderConfig({
    localBuilderCreds: {
      key: creds.apiKey,
      secret: creds.secret,
      passphrase: creds.passphrase,
    },
  });

  return new RelayClient(relayerUrl, chainId, signer, builderConfig);
}

const REDEEM_ABI = [
  {
    name: "redeemPositions",
    type: "function",
    inputs: [
      { name: "collateralToken", type: "address" },
      { name: "parentCollectionId", type: "bytes32" },
      { name: "conditionId", type: "bytes32" },
      { name: "indexSets", type: "uint256[]" },
    ],
    outputs: [],
  },
] as const;

const USDC_POLYGON = "0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174";
const CTF_ADDRESS = "0x4D97DCd97eC945f40cF65F87097ACe5EA0476045";
const RELAYER_URL = "https://relayer-v2.polymarket.com";
const RPC_URL = "https://polygon-rpc.com";
const CHAIN_ID = 137;
const DELAY_MS = 2_000; // avoid rate limiting

async function redeemAll(
  safeAddress: string,
  privateKey: string,
  builderCreds: BuilderCredentials,
  positions: RedeemPosition[]
): Promise<void> {

  if (positions.length === 0) {
    console.log("Nothing to redeem.");
    return;
  }

  console.log(`Found ${positions.length} redeemable position(s).`);

  const client = createRelayClient(
    privateKey, CHAIN_ID, RPC_URL, RELAYER_URL, builderCreds
  );

  // Group by conditionId so we can batch multiple indexSets in one tx
  const grouped = new Map<string, number[]>();
  for (const { conditionId, indexSet } of positions) {
    if (!grouped.has(conditionId)) {
      grouped.set(conditionId, []);
    }
    grouped.get(conditionId)!.push(indexSet);
  }

  for (const [conditionId, indexSets] of grouped) {
    try {
      console.log(`Redeeming conditionId ${conditionId}, indexSets: ${indexSets}`);

      const data = encodeFunctionData({
        abi: REDEEM_ABI,
        functionName: "redeemPositions",
        args: [USDC_POLYGON, zeroHash, conditionId as `0x${string}`, indexSets.map(BigInt)],
      });

      const tx = { to: CTF_ADDRESS, data, value: "0" };
      const response = await client.execute([tx], "Redeem positions");
      await response.wait();

      console.log(`✓ Redeemed ${conditionId}`);

      // Log each position in this conditionId
      const redeemedPositions = positions.filter(p => p.conditionId === conditionId && indexSets.includes(p.indexSet));
      for (const p of redeemedPositions) {
        logRedemption(p, response.hash);
      }

    } catch (err) {
      console.error(`✗ Failed to redeem ${conditionId}:`, err);
    }

    // Small delay between transactions
    await new Promise((r) => setTimeout(r, DELAY_MS));
  }
}

async function main() {
  // const positions = await fetchRedeemablePositions(config.funderAddress);
  const wallet = new ethers.Wallet(config.privateKey, new ethers.providers.JsonRpcProvider("https://polygon-rpc.com"));

  // console.log("positions", positions);
  // console.log("====================");
  // const pos = positions[0];
  // console.log(pos);
  // console.log("try to redeem?");

  // const rl = readline.createInterface({
  //   input: process.stdin,
  //   output: process.stdout,
  // });

  // const answer = await rl.question("Redeem? (y/n): ");
  // rl.close();

  // if (answer.toLowerCase() !== "y") {
  //   console.log("Not redeeming.");
  //   return;
  // }



  const builderCreds = {
    apiKey: config.builderApiKey,
    secret: config.builderSecret,
    passphrase: config.builderPassphrase,
  }

  const redeemIntervalMs = 30 * 1000;

  const runRedemption = async () => {
    try {
      console.log(`Checking for redeemable positions at ${new Date().toISOString()}...`);
      const currentPositions = await fetchRedeemablePositions(config.funderAddress);
      if (currentPositions.length > 0) {
        await redeemAll(wallet.address, config.privateKey, builderCreds, currentPositions);
      } else {
        console.log("No redeemable positions found.");
      }
    } catch (e) {
      console.error("Error in redemption loop:", e);
    }
  };

  // Run immediately then clear interval
  await runRedemption();
  setInterval(runRedemption, redeemIntervalMs);

  // await redeemAll(wallet.address, config.privateKey, builderCreds, positions);
}

main();

// TODO: keep a small amount of MATIC for gas 
// and redeem yourself directly on chain,
// no need for builder relayer client
// might try this out