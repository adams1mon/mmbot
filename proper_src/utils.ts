import { ClobClient } from '@polymarket/clob-client';
import { ethers } from 'ethers';
import { config } from './config.ts';

export async function createClobClient(): Promise<ClobClient> {
  const wallet = new ethers.Wallet(config.privateKey);

  const chainId = 137; // Polygon Mainnet

  const auth = {
    key: config.apiKey,
    secret: config.apiSecret,
    passphrase: config.apiPassphrase,
  }

  // 1 - POLY_PROXY, magic link email
  // 2 - GNOSIS_SAFE, polymarket account
  const signatureType = 2;

  return new ClobClient(
    'https://clob.polymarket.com',
    chainId,
    wallet,
    auth,
    signatureType,
    config.funderAddress,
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
