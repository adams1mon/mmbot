import { ClobClient } from '@polymarket/clob-client';
import { ethers } from 'ethers';
import { config } from './config';

export async function createClobClient(): Promise<ClobClient> {
  const wallet = new ethers.Wallet(config.privateKey);

  const chainId = 137; // Polygon Mainnet

  return new ClobClient(
    'https://clob.polymarket.com',
    chainId,
    wallet,
    {
      key: config.apiKey,
      secret: config.apiSecret,
      passphrase: config.apiPassphrase,
    }
  );
}

// used locally to create API key and secret the first time
export async function createOrDeriveApiKey() {

  const wallet = new ethers.Wallet(config.privateKey);
  const chainId = 137; // Polygon Mainnet

  const client = new ClobClient(
    'https://clob.polymarket.com',
    chainId,
    wallet,
  );
  const userApiCreds = await client.createOrDeriveApiKey();

  console.log("API Key:", userApiCreds.key);
  console.log("Secret:", userApiCreds.secret);
  console.log("Passphrase:", userApiCreds.passphrase);
}

export function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}
