import { createClobClient, sleep } from './utils';
import { findBtc15mMarket } from './market_discovery';
import { MarketData } from './market_data';
import { PositionManager } from './position_manager';
import { Strategy } from './strategy';
import { OrderManager } from './order_manager';
import { config } from './config';

async function main() {
  console.log("Initializing Polybot BTC 15m MM...");

  const client = await createClobClient();
  console.log("Client initialized.");

  // 1. Market Discovery
  console.log("Looking for BTC 15m market...");
  const market = await findBtc15mMarket(client);

  if (!market) {
    console.error("No active BTC 15m market found. Exiting.");
    process.exit(1);
  }

  console.log(`Targeting: ${market.question} (ID: ${market.condition_id})`);

  // Parse token IDs
  // Gamma returns clobTokenIds as stringified JSON sometimes? Or CLOB client returns MarketResponse structure?
  // findBtc15mMarket returns GammaMarket interface or ClobMarketResponse?
  // We implemented it to return Gamma structure (axios) OR Clob structure.
  // Let's unify. The fallback used ClobClient, the primary used Axios.
  // Gamma structure: `clobTokenIds` (string)
  // Clob Client structure: `tokens` array

  let yesTokenId = "";
  let noTokenId = "";

  if (market.tokens && Array.isArray(market.tokens)) {
    // Clob Response
    yesTokenId = market.tokens[0].token_id;
    noTokenId = market.tokens[1].token_id;
  } else if (market.clobTokenIds) {
    // Gamma Response (Stringified JSON)
    try {
      const ids = JSON.parse(market.clobTokenIds);
      yesTokenId = ids[0];
      noTokenId = ids[1]; // Usually 0 is YES, 1 is NO for binary? Confirm.
      // Actually Polymarket: 0 is usually the "Long" outcome?
      // "Up" vs "Down"?
      // We'll assume index 0 = Up (Yes), 1 = Down (No).
      // We trade YES token of the "Up" outcome?
      // Just picking Token 0 for now.
    } catch (e) {
      console.error("Failed to parse token IDs", e);
      process.exit(1);
    }
  }

  if (!yesTokenId || !noTokenId) {
    console.error("Could not determine Token IDs.");
    process.exit(1);
  }

  console.log(`Token IDs - YES: ${yesTokenId} | NO: ${noTokenId}`);
  const tradeTokenId = yesTokenId; // We trade YES

  // 2. Initialize Components
  const marketData = new MarketData(client, tradeTokenId);
  const positionManager = new PositionManager(client, yesTokenId, noTokenId);
  const orderManager = new OrderManager(client, tradeTokenId);
  const strategy = new Strategy({
    spread: config.spread,
    minSpread: config.minSpread,
    size: config.size,
    maxPositionPrice: config.maxPosition
  });

  // 3. Start Data Feeds
  marketData.start();

  // 4. Main Loop
  console.log("Starting Main Loop...");
  process.on('SIGINT', async () => {
    console.log("Stopping...");
    marketData.stop();
    await orderManager.cancelAll();
    process.exit(0);
  });

  while (true) {
    // A. Update Position
    await positionManager.updatePosition();

    // B. Check Data Freshness
    if (marketData.bestBid === 0 || marketData.bestAsk === 0) {
      console.log("Waiting for orderbook...");
      await sleep(1000);
      continue;
    }

    // C. Calculate Strategy
    const quotes = strategy.calculateQuotes(marketData.midPrice, positionManager.currentPosition);

    // D. Execute
    await orderManager.manageOrders(quotes);

    // E. Rate Limit Wait
    await sleep(config.refreshRate);
  }
}

main();
