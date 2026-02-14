import dotenv from 'dotenv';

dotenv.config();

export const config = {
  privateKey: process.env.PRIVATE_KEY || '',
  apiKey: process.env.POLYMARKET_API_KEY || '',
  apiSecret: process.env.POLYMARKET_API_SECRET || '',
  apiPassphrase: process.env.POLYMARKET_API_PASSPHRASE || '',
  funderAddress: process.env.FUNDER_ADDRESS || '',

  // Strategy Config
  spread: parseFloat(process.env.SPREAD || '0.01'),
  minSpread: parseFloat(process.env.MIN_SPREAD || '0.01'),
  size: parseFloat(process.env.SIZE || '0.04'),
  maxPositionPrice: parseFloat(process.env.MAX_POSITION_PRICE || '3'), // Max exposure in Tokens (approx USDC if price ~1)

  // Bot Config
  refreshRate: parseInt(process.env.REFRESH_RATE || '1000'),
};
