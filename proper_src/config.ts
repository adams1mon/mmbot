import dotenv from 'dotenv';

dotenv.config();

export const config = {
  privateKey: process.env.PRIVATE_KEY || '',
  apiKey: process.env.POLYMARKET_API_KEY || '',
  apiSecret: process.env.POLYMARKET_API_SECRET || '',
  apiPassphrase: process.env.POLYMARKET_API_PASSPHRASE || '',
  funderAddress: process.env.FUNDER_ADDRESS || '',
  builderApiKey: process.env.BUILDER_API_KEY || '',
  builderSecret: process.env.BUILDER_SECRET || '',
  builderPassphrase: process.env.BUILDER_PASSPHRASE || '',


  // Strategy Config
  spread: parseFloat(process.env.SPREAD || '0.01'),
  minSpread: parseFloat(process.env.MIN_SPREAD || '0.01'),
  size: parseFloat(process.env.SIZE || '0.04'),
  maxPositionPrice: parseFloat(process.env.MAX_POSITION_PRICE || '3'), // Max exposure in Tokens (approx USDC if price ~1)

  // Bot Config
  refreshRate: parseInt(process.env.REFRESH_RATE || '1000'),

  // Chainlink Arbitrage Strategy Config
  // chainlinkArb: {
  //   minPriceChangePercent: parseFloat(process.env.CHAINLINK_MIN_PRICE_CHANGE_PERCENT || '0.3'),
  //   priceWindowMs: parseInt(process.env.CHAINLINK_PRICE_WINDOW_MS || '30000'),
  //   maxPositionSize: parseFloat(process.env.CHAINLINK_MAX_POSITION_SIZE || '10.0'),
  //   maxDailyLoss: parseFloat(process.env.CHAINLINK_MAX_DAILY_LOSS || '50.0'),
  //   maxOpenPositions: parseInt(process.env.CHAINLINK_MAX_OPEN_POSITIONS || '3'),
  //   maxExposure: parseFloat(process.env.CHAINLINK_MAX_EXPOSURE || '30.0'),
  //   minConfidence: parseFloat(process.env.CHAINLINK_MIN_CONFIDENCE || '0.6'),
  //   maxOrdersPerMinute: parseInt(process.env.CHAINLINK_MAX_ORDERS_PER_MINUTE || '10'),
  //   minTimeBetweenOrders: parseInt(process.env.CHAINLINK_MIN_TIME_BETWEEN_ORDERS || '2000'),
  //   orderTimeout: parseInt(process.env.CHAINLINK_ORDER_TIMEOUT || '5000'),
  //   correlationThreshold: parseFloat(process.env.CHAINLINK_CORRELATION_THRESHOLD || '0.7'),
  //   lagWindowSize: parseInt(process.env.CHAINLINK_LAG_WINDOW_SIZE || '20'),
  //   minLagMs: parseInt(process.env.CHAINLINK_MIN_LAG_MS || '500'),
  //   takeProfitPercent: parseFloat(process.env.CHAINLINK_TAKE_PROFIT_PERCENT || '2.0'),
  //   stopLossPercent: parseFloat(process.env.CHAINLINK_STOP_LOSS_PERCENT || '1.0'),
  //   maxPositionDurationMs: parseInt(process.env.CHAINLINK_MAX_POSITION_DURATION_MS || '300000'),
  // },
};
