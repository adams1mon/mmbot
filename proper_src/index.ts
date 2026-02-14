import { createClobClient } from "./utils.ts";
import { config } from "./config.ts";
import { UserOrderFeed } from "./components/UserOrderFeed.ts";
import { MarketFeed } from "./components/MarketFeed.ts";
import { PositionTracker } from "./components/PositionTracker.ts";
import { PricingEngine } from "./components/PricingEngine.ts";
import { RiskManager } from "./components/RiskManager.ts";
import { QuoteManager } from "./components/QuoteManager.ts";

const OrderSide = {
  BUY: 1,
  SELL: -1,
} as const;

// only these states for now, matched & failed based on user order events, 
// sent set when sending the order to the CLOB
const OrderStatus = {
  SENT: 0,
  MATCHED: 1,
  FAILED: 2,
} as const;

const Outcome = {
  YES: "YES",
  NO: "NO"
} as const;

interface Order {
  trade_id: string,
  asset_id: string,
  market_id: string,
  side: typeof OrderSide[keyof typeof OrderSide],
  outcome: typeof Outcome[keyof typeof Outcome],
  size: number,
  status: typeof OrderStatus[keyof typeof OrderStatus],
  send_time: number,
  match_time: number,
}

// holds the user's positions and orders


async function main() {

  // create a client
  const client = await createClobClient();

  // discover market
  // market obj as seen in example json
  const market = await get15mBtcMarket();

  const userOrderFeed = new UserOrderFeed({
    "apiKey": config.apiKey,
    "secret": config.apiSecret,
    "passphrase": config.apiPassphrase
  });
  const marketFeed = new MarketFeed();
  const positionTracker = new PositionTracker();

  const spread = 0.02;
  if (market.orderMinSize > 5) {
    console.log("market.orderMinSize is greater than 5, exiting");
    process.exit();
  }
  // const quoteSize = market.orderMinSize;
  const quoteSize = 1;
  console.log(`using order size: ${quoteSize}`)
  const tickSize = market.orderPriceMinTickSize;
  const pricingEngine = new PricingEngine(spread, quoteSize, tickSize);
  const riskManager = new RiskManager(positionTracker);
  const dryRun = true;
  // const dryRun = false;
  const marketOrders = true;
  const quoteManager = new QuoteManager(positionTracker, client, riskManager, tickSize, dryRun, marketOrders);

  // wire up the system
  positionTracker.subscribeToUserOrders(userOrderFeed);
  pricingEngine.subscribeToBestBidAsk(marketFeed);
  quoteManager.subscribeToTargetQuote(pricingEngine);

  // turn on the tap
  // only 'yes' token
  console.log(market.clobTokenIds);

  const assetIds = [market.clobTokenIds[0]];
  userOrderFeed.connect(assetIds);
  // marketFeed.connect(assetIds);


  // const h1 = new MarketFeedHandler();
  // const func = (msg: any) => {
  //   console.log(msg);
  // };

  // h1.addListener("book", func);
  // h1.addListener("best_bid_ask", func);

  // console.log(market);
  // console.log(h1.callbacks);

  // setTimeout(() => {
  //   h1.removeListener("book", func);
  //   console.log("unsubscribed");
  //   // h1.disconnect();
  // }, 3000);

  // h1.connect([market.clobTokenIds[0]]);
}

async function get15mBtcMarket() {

  // get the current 15m market
  const seconds = Date.now() / 1000;
  const m15 = 15 * 60;
  const roundedSeconds = Math.floor(seconds / m15) * m15;

  const marketUrl = `https://gamma-api.polymarket.com/markets?slug=btc-updown-15m-${roundedSeconds}`;
  const response = await fetch(marketUrl);
  const data = await response.json();
  const market = data[0];

  // parse the token ids array
  market.clobTokenIds = await JSON.parse(market.clobTokenIds)

  return market;

  // const liq = market.liquidityNum;
  // const volume = market.volumeNum;
}

main();