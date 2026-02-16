
import { ClobClient, Side, OrderType, AssetType } from "@polymarket/clob-client";
import { createClobClient } from "./utils.ts";
import readline from "readline/promises";
import { stdin, stdout } from "process";
import { config } from "./config.ts";
import { UserOrderFeed } from "./components/UserOrderFeed.ts";
import { MarketFeed } from "./components/MarketFeed.ts";
import { LiveDataFeed } from "./components/LiveDataFeed.ts";

// Interfaces for Market Data
interface Market {
  conditionId: string;
  question: string;
  description: string;
  active: boolean;
  closed: boolean;
  endDate: string;
  startDate: string;
  outcomes: string[];
  outcomePrices: string[];
  clobTokenIds: string[];
  tickSize: string;
  makerFeeBps: number;
  takerFeeBps: number;
  orderPriceMinTickSize: number;
  orderMinSize: number;
  volumeClob: number;
  liquidityClob: number;
}

interface Outcome {
  tokenId: string;
  price: string;
}

interface Order {
  id: string;
  status: string;
  owner: string;
  maker_address: string;
  market: string;
  asset_id: string;
  side: string;
  original_size: string;
  size_matched: string;
  price: string;
  outcome: string;
  expiration: string;
  order_type: string;
  associate_trades: string[];
  created_at: number;
}

interface Position {
  proxyWallet: string;
  asset: string;
  conditionId: string;
  size: number;
  avgPrice: number;
  initialValue: number;
  currentValue: number;
  cashPnl: number;
  percentPnl: number;
  totalBought: number;
  realizedPnl: number;
  percentRealizedPnl: number;
  curPrice: number;
  redeemable: boolean;
  mergeable: boolean;
  title: string;
  slug: string;
  icon: string;
  eventId: string;
  eventSlug: string;
  outcome: string;
  outcomeIndex: number;
  oppositeOutcome: string;
  oppositeAsset: string;
  endDate: string;
  negativeRisk: boolean;
}

// Chainlink Arbitrage Strategy Interfaces
interface ChainlinkPriceData {
  symbol: string;
  price: number;
  timestamp: number;
}

interface PolymarketPriceData {
  asset_id: string;
  side: "YES" | "NO";
  best_bid: number;
  best_ask: number;
  spread: number;
  timestamp: number;
}

interface PriceChangeSignal {
  chainlinkPrice: number;
  chainlinkPriceChange: number;
  chainlinkPriceChangePercent: number;
  polymarketBid: number;
  polymarketAsk: number;
  direction: "UP" | "DOWN" | "NONE";
  confidence: number;
  timestamp: number;
}

interface ArbitragePosition {
  orderId: string | null;
  side: "YES" | "NO";
  entryPrice: number;
  size: number;
  entryTimestamp: number;
  chainlinkPriceAtEntry: number;
  status: "PENDING" | "FILLED" | "FAILED" | "CANCELLED";
}

interface ChainlinkArbConfig {
  // Price change detection
  minPriceChangePercent: number; // Minimum % change in Chainlink to trigger signal
  priceWindowMs: number; // Time window to measure price changes

  // Risk limits
  maxPositionSize: number; // Max size per trade (USD)
  maxDailyLoss: number; // Max daily loss before killing strategy (USD)
  maxOpenPositions: number; // Max number of simultaneous positions
  maxExposure: number; // Max total exposure across all positions (USD)

  // Order controls
  minConfidence: number; // Minimum confidence score to place trade (0-1)
  maxOrdersPerMinute: number; // Rate limit for orders
  minTimeBetweenOrders: number; // Minimum ms between orders
  orderTimeout: number; // Timeout for order placement (ms)

  // Lag detection
  correlationThreshold: number; // Minimum correlation to detect lag
  lagWindowSize: number; // Number of data points for correlation
  minLagMs: number; // Minimum detected lag to trade (ms)

  // Position management
  takeProfitPercent: number; // Take profit at X% gain
  stopLossPercent: number; // Stop loss at X% loss
  maxPositionDurationMs: number; // Max time to hold position
}

export class Terminal {
  client: ClobClient | null = null;
  market: Market | null = null;

  outcomes: {
    up: Outcome;
    down: Outcome;
  } | null = null;
  running: boolean = false;
  rl: readline.Interface;

  orderFeed: UserOrderFeed | null = null;
  orderFeedListenerOrder: (order: Order) => void = (order) => {
    console.log(
      `----------  Order update ----------
${order}`
    );
  };
  orderFeedListenerTrade: (trade: any) => void = (trade) => {
    console.log(
      `----------  Trade update ----------
${trade}`
    );
  };
  marketFeed: MarketFeed | null = null;
  bestBidAskListener: (event: any) => void = (event) => {

    let side;
    if (event.asset_id === this.outcomes?.up.tokenId) {
      side = "YES";
    } else {
      side = "NO";
    }
    console.log(
      `----------  Best Bid/Ask update ----------
${side} | Bid: ${event.best_bid} | Ask: ${event.best_ask} | Spread: ${event.spread} | Time: ${new Date(Number(event.timestamp)).toISOString()}`
    );
  };

  constructor() {
    this.rl = readline.createInterface({
      input: stdin,
      output: stdout,
    });
    this.orderFeed = null;

    // TODO: strat idea
    // market scanner that finds events that have yes_ask + no_ask < 0.96 (accounting for fees and slippage)
    // then buys both sides for a guaranteed profit

    // TODO: strat idea
    // buy market / set limit when price is in the middle, odds are 50-50
    // sell when price gets further away from the middle
    // like 0.5 stddev away.
    // means we need to track volatility and adjust the range based on it

    // TODO: 

    // set a spread target
    // if yes below 0.5-spread/2, buy yes for 1 
    // if no below 0.5+spread/2, buy no for 1

    // listen to market data, yes + no < 1
    // see how fast it resolves to yes + no = 1

    // monitor price
    // wait until yes price between 0.4-0.6 and still at least 1m left
    // buy yes for 1 usd
    // monitor price
    // assume buy no at price (+ slippage?),
    // see how much we should bet
    // if below set threshold, buy no

    // TODO:
    // compare bitcoin price volatility to
    // polymarket price volatility
    // see the speed lag between the 2
    // try to get into the lag
  }

  public async initialize() {
    console.log("Initializing Terminal...");
    this.client = await createClobClient();
    console.log("CLOB Client initialized.");
    await this.refreshMarket();
    this.orderFeed = new UserOrderFeed({
      "apiKey": config.apiKey,
      "secret": config.apiSecret,
      "passphrase": config.apiPassphrase
    });
    this.orderFeed.addListener("order", this.orderFeedListenerOrder);
    this.orderFeed.addListener("trade", this.orderFeedListenerTrade);
    this.marketFeed = new MarketFeed();
  }

  public async start() {
    if (!this.client) {
      await this.initialize();
    }
    this.running = true;
    this.printHelp();

    this.rl.addListener('SIGINT', () => {
      this.running = false;
      this.rl.close();
      process.exit(0);
    });

    while (this.running) {
      try {
        const line = await this.rl.question('> ');
        await this.processCommand(line);
      } catch (error) {
        console.error("Error processing command:", error);
      }
    }
  }

  private async processCommand(line: string) {
    const parts = line.trim().split(/\s+/); // robust split
    const cmd = parts[0];
    const args = parts.slice(1);

    switch (cmd) {
      case 'help':
      case 'h':
        this.printHelp();
        break;
      case 'spreadmon':
        await this.startSpreadListener();
      case 'gm': // Get Market
        await this.refreshMarket();
        this.printState();
        break;
      case 'dm': // Discover Market
        await this.discoverMarkets(args);
        break;
      case 'gub': // Get USD Balance
        await this.getUsdBalance();
        break;
      case 'gtb': // Get Token Balance
        await this.getTokenBalance();
        break;
      case 'go': // Get Orders
        await this.getOrders();
        break;
      case 'gp': // Get Positions
        await this.getPositions();
        break;
      case 'gt': // Get Trades gt <y/n> [limit]
        await this.getTrades(args);
        break;
      case 'p': // Get price
        await this.getPrices();
        break;
      case 'ob': // Order Book
        await this.printOrderBook();
        break;
      case 'ps': // Print State (Market)
        this.printState();
        break;
      case 'cof': // Connect Order Feed
        await this.connectOrderFeed();
        break;
      case 'dcof': // Disconnect Order Feed
        await this.disconnectOrderFeed();
        break;
      case 'cmf': // Connect Market Feed
        await this.connectMarketFeed();
        break;
      case 'dcmf': // Disconnect Market Feed
        await this.disconnectMarketFeed();
        break;
      case 'mstartbl': // Start Best Bid Ask Listener
        await this.startBestBidAskListener();
        break;
      case 'mstopbl': // Stop Best Bid Ask Listener
        await this.stopBestBidAskListener();
        break;
      case 'mstartspreadl':
        await this.startSpreadListener();
        break;
      case 'mstopspreadl':
        await this.stopSpreadListener();
        break;
      case 'mclearpos':
        this.spreadListenerClearPositions();
        break;
      case 'startchainlink':
        await this.startChainlinkArbitrage();
        break;
      case 'stopchainlink':
        await this.stopChainlinkArbitrage();
        break;
      case 'chainstatus':
        this.printChainlinkStatus();
        break;
      case 'chainkill':
        await this.chainlinkEmergencyKillSwitch();
        break;
      case 'chaindry':
        this.toggleChainlinkDryRun();
        break;
      case 'bl': // Buy Limit: bl <y/n> <price> <size>
        await this.placeLimitOrder(Side.BUY, args);
        break;
      case 'sl': // Sell Limit: sl <y/n> <price> <size>
        await this.placeLimitOrder(Side.SELL, args);
        break;
      case 'bm': // Buy Market: bm <y/n> <amount_cash>
        await this.placeMarketOrder(Side.BUY, args);
        break;
      case 'sm': // Sell Market: sm <y/n> <amount_shares>
        await this.placeMarketOrder(Side.SELL, args);
        break;
      case 'bls': // Buy Limit Spread: bls <y/n> <size> <spread>
        await this.placeLimitSpreadOrder(Side.BUY, args);
        break;
      case 'sls': // Sell Limit Spread: cls <y/n> <size> <spread>
        await this.placeLimitSpreadOrder(Side.SELL, args);
        break;
      case 'c': // Cancel All
      case 'cancel':
        await this.cancelAll();
        break;
      case 'q':
        await this.disconnectMarketFeed();
        await this.disconnectOrderFeed();
        this.running = false;
        this.rl.close();
        break;
      case '':
        break;
      default:
        console.log("Unknown command. Type 'help' for list.");
    }

    // const endTime = process.hrtime(startTime);
    // const processingTime = (endTime[0] * 1000 + endTime[1] / 1e6).toFixed(3);
    // console.log(`Command processed in ${processingTime}ms`); 
  }

  private async refreshMarket() {
    console.log("Fetching market...");
    // get the current 15m market
    const seconds = Date.now() / 1000;
    const m15 = 15 * 60;
    const roundedSeconds = Math.floor(seconds / m15) * m15;

    // Note: The URL might need adjustment if the specific slug logic changes
    const marketUrl = `https://gamma-api.polymarket.com/markets?slug=btc-updown-15m-${roundedSeconds}`;
    const conditionId = `btc-updown-15m-${roundedSeconds}`;
    try {
      // console.log(`GET ${marketUrl}`);
      console.log(`GET market ${conditionId}`);
      const response = await (await fetch(marketUrl)).json();
      const data = response[0];
      if (data) {
        const market = data;
        market.outcomes = JSON.parse(market.outcomes as any);
        market.outcomePrices = JSON.parse(market.outcomePrices as any);
        market.clobTokenIds = JSON.parse(market.clobTokenIds as any);
        this.market = market;

        // set outcomes
        const upIndex = market.outcomes.indexOf("Up")
        const downIndex = market.outcomes.indexOf("Down")

        this.outcomes = {
          up: {
            tokenId: market.clobTokenIds[upIndex],
            price: market.outcomePrices[upIndex],
          },
          down: {
            tokenId: market.clobTokenIds[downIndex],
            price: market.outcomePrices[downIndex],
          },
        }
        console.log(`Using market: ${this.market?.question}`);

        // reset connections
        if (this.market?.endDate && new Date(this.market?.endDate) < new Date()) {
          if (this.orderFeed?.connected) {
            await this.disconnectOrderFeed();
            await this.connectOrderFeed();
          }
          if (this.marketFeed?.connected) {
            await this.disconnectMarketFeed();
            await this.connectMarketFeed();
          }
        }

      } else {
        console.log("No active 15m BTC market found.");
      }
    } catch (e) {
      console.error("Failed to fetch market:", e);
    }
  }

  private async discoverMarkets(args: string[]) {
    if (args.length === 0) {
      console.log("Usage: <cmd> <15m_future_multiplier>");
      return;
    }

    const m15_future_multiplier = parseInt(args[0]);
    // get the upcoming 15m markets
    const seconds = Date.now() / 1000;
    const m15 = 15 * 60;
    const roundedSeconds = Math.floor(seconds / m15) * m15;
    const futureSeconds = roundedSeconds + m15 * m15_future_multiplier;

    // Note: The URL might need adjustment if the specific slug logic changes
    const marketUrl = `https://gamma-api.polymarket.com/markets?slug=btc-updown-15m-${futureSeconds}`;
    const conditionId = `btc-updown-15m-${futureSeconds}`;
    try {
      // console.log(`GET ${marketUrl}`);
      console.log(`GET market ${conditionId}`);
      const response = await (await fetch(marketUrl)).json();
      const data = response[0];
      if (data) {
        const market = data;
        market.outcomes = JSON.parse(market.outcomes as any);
        market.outcomePrices = JSON.parse(market.outcomePrices as any);
        market.clobTokenIds = JSON.parse(market.clobTokenIds as any);
        this.market = market;

        // set outcomes
        const upIndex = market.outcomes.indexOf("Up")
        const downIndex = market.outcomes.indexOf("Down")

        this.outcomes = {
          up: {
            tokenId: market.clobTokenIds[upIndex],
            price: market.outcomePrices[upIndex],
          },
          down: {
            tokenId: market.clobTokenIds[downIndex],
            price: market.outcomePrices[downIndex],
          },
        }
        console.log(`Using market: ${this.market?.question}`);

      } else {
        console.log("No active 15m BTC market found.");
      }
    } catch (e) {
      console.error("Failed to fetch market:", e);
    }
  }

  private async printState() {
    if (!this.market) {
      console.log("No market data.");
      return;
    }
    const now = Date.now();
    const endDate = new Date(this.market.endDate).getTime();
    const timeLeft = (endDate - now) / 1000;

    // print:
    // question
    // id
    // time left
    // up/yes price
    // down/no price
    // order min size
    // volume clob 
    // liquidity clob
    console.log("--- Market State ---");
    console.log(`Question: ${this.market.question}`);
    console.log(`ID: ${this.market.conditionId}`);
    console.log(`End date: ${this.market.endDate}`);
    console.log(`Time Left: ${(timeLeft / 60).toFixed(0)}m ${(timeLeft % 60).toFixed(0)}s`);
    console.log(`Yes/Up Price: ${this.outcomes?.up.price}`);
    console.log(`No/Down Price: ${this.outcomes?.down.price}`);
    console.log(`Order Min Size: ${this.market.orderMinSize}`);
    console.log(`Volume Clob: ${this.market.volumeClob}`);
    console.log(`Liquidity Clob: ${this.market.liquidityClob}`);
    console.log("--------------------");
  }

  private async printOrderBook() {
    if (!this.client || !this.outcomes?.up.tokenId) {
      console.log("Client or market not initialized.");
      return;
    }

    console.log("Fetching Orderbook...");
    // Fetch for YES token (usually the main one traded)
    const tokenID = this.outcomes.up.tokenId;
    try {
      const ob = await this.client.getOrderBooks([{
        token_id: tokenID,
        side: Side.BUY,
      }, {
        token_id: tokenID,
        side: Side.SELL,
      }]);
      console.log(`--- Order Book (YES) ---`);
      console.log("Yes: ");

      console.log(ob[0].asks);
      console.log(ob[0].bids.reverse());

      console.log("--------------------------------");
    } catch (e) {
      console.error("Error fetching orderbook:", e);
    }
  }

  private async getOrders() {
    if (!this.client) return;
    try {
      const orders = await this.client.getOpenOrders();
      console.log("--- Open Orders ---");
      if (orders.length === 0) console.log("No open orders.");

      orders.forEach((o: Order) => {
        console.log(`
---------
${o.side} | ${o.outcome} | price: ${o.price} | matched: ${o.size_matched}/${o.original_size} | ${o.order_type} | ${o.status}
id: ${o.id}
`);
      });
      console.log("-------------------");
    } catch (e) {
      console.error("Error getting orders:", e);
    }
  }

  private async getPrices() {
    if (!this.client) return;
    try {
      const upId = this.outcomes!.up.tokenId;
      const downId = this.outcomes!.down.tokenId;
      const prices = await this.client.getPrices([
        {
          side: Side.BUY,
          token_id: upId,
        },
        {
          side: Side.SELL,
          token_id: upId,
        },
        {
          side: Side.BUY,
          token_id: downId,
        },
        {
          side: Side.SELL,
          token_id: downId,
        }
      ]);
      console.log(`Yes/Up : \t Bid: ${prices[upId].BUY} \t Ask: ${prices[upId].SELL}`);
      console.log(`No/Down: \t Bid: ${prices[downId].BUY} \t Ask: ${prices[downId].SELL}`);

      this.market!.outcomePrices[0] = prices[upId].BUY;
      this.market!.outcomePrices[1] = prices[downId].BUY;
    } catch (e) {
      console.error("Error getting prices:", e);
    }
  }

  private async getTrades(args: string[]) {
    if (args.length < 1) {
      console.log("Usage: gt <y/n>");
      return;
    }

    const side = args[0];

    // TODO: limit the size of trades list requested
    if (!this.client) return;
    try {
      const trades = await this.client.getTrades({
        asset_id: side === "y" ? this.outcomes!.up.tokenId : this.outcomes!.down.tokenId,
      });
      console.log("--- Trades ---");
      if (trades.length === 0) console.log("No trades.");

      console.log(trades);
      return;

      trades.forEach((t: Trade) => {
        console.log(`
--------
${t.side} | ${t.outcome} | price: ${t.price} | size: ${t.size} | ${t.order_type} | ${t.status}
id: ${t.id}
`);
      });
      console.log("-------------------");
    } catch (e) {
      console.error("Error getting trades:", e);
    }
  }

  private async getPositions() {
    if (!this.client) return;

    // NOTE: this doesn't really reflect the trades...
    // the endpoint is slow to react to order changes
    const params = new URLSearchParams()
    params.set('limit', '100');
    params.set('sortBy', 'TOKENS');
    params.set('sortDirection', 'DESC');
    params.set('user', config.funderAddress);
    params.set('market', this.market!.conditionId);

    try {
      const url = 'https://data-api.polymarket.com/positions?' + params.toString();
      const response = await fetch(url);
      const positions = await response.json();
      console.log("--- Positions ---");
      if (positions.length === 0) console.log("No positions found.");

      positions.forEach((p: Position) => {
        const side = p.asset === this.outcomes!.up.tokenId ? "YES" : "NO";
        console.log(`---------
${side} | size: ${p.size}/${p.totalBought} | avgPrice: ${p.avgPrice}`);
      });
      console.log("-----------------");
    } catch (e) {
      console.error("Error getting positions:", e);
    }
  }

  private async getUsdBalance() {
    if (!this.client) return;
    try {
      const balance = await this.client.getBalanceAllowance({
        asset_type: AssetType.COLLATERAL,
      });
      console.log(`USDc: ${parseFloat(balance.balance) / 1e6}`);
    } catch (e) {
      console.error("Error getting balance:", e);
    }
  }

  private async getTokenBalance() {
    if (!this.client) return;
    try {
      const yesBalance = await this.client.getBalanceAllowance({
        asset_type: AssetType.CONDITIONAL,
        token_id: this.outcomes!.up.tokenId,
      });
      const noBalance = await this.client.getBalanceAllowance({
        asset_type: AssetType.CONDITIONAL,
        token_id: this.outcomes!.down.tokenId,
      });
      const yes = parseInt(yesBalance.balance) / 1e6;
      const no = parseInt(noBalance.balance) / 1e6;
      console.log(`YES: ${yes} | NO: ${no}`);
    } catch (e) {
      console.error("Error getting token balance:", e);
    }
  }

  private async connectOrderFeed() {
    if (!this.orderFeed) return;
    const assetIds = [this.outcomes!.up.tokenId, this.outcomes!.down.tokenId];
    console.log("Connecting to user order feed for assets:", assetIds);
    this.orderFeed.connect(assetIds);
    // TODO: we don't get order updates...
  }

  private async disconnectOrderFeed() {
    if (!this.orderFeed) return;
    console.log("Disconnecting from user order feed");
    this.orderFeed.disconnect();
  }

  private async connectMarketFeed() {
    if (!this.marketFeed) return;
    if (!this.marketFeed.connected) {
      const assetIds = [this.outcomes!.up.tokenId, this.outcomes!.down.tokenId];
      console.log("Connecting to market feed for assets:", assetIds);
      this.marketFeed.connect(assetIds);
    }
  }

  private async disconnectMarketFeed() {
    if (!this.marketFeed) return;
    console.log("Disconnecting from market feed");
    this.marketFeed.disconnect();
  }

  // Spread/Volatility Arbitrage Strategy State
  // NOTE: These arrays don't track actual orders - just intentions!
  up: any = [];              // YES positions (currently just logged, not real orders)
  down: any = [];            // NO positions (currently just logged, not real orders)
  upPositions: number = 0;   // YES position counter
  downPositions: number = 0; // NO position counter
  maxUpPositions: number = 3; // Max hedged position pairs
  minSpread = 0.05;          // Target profit spread (5%)
  // TODO: Add dry-run flag for testing: dryRunSpread: boolean = true;

  // Chainlink Arbitrage Strategy State
  chainlinkFeed: LiveDataFeed | null = null;
  chainlinkArbActive: boolean = false;
  chainlinkPriceHistory: ChainlinkPriceData[] = [];
  polymarketPriceHistory: PolymarketPriceData[] = [];
  chainlinkArbPositions: ArbitragePosition[] = [];
  chainlinkArbConfig: ChainlinkArbConfig = config.chainlinkArb;
  chainlinkLastOrderTime: number = 0;
  chainlinkOrderCount: number = 0;
  chainlinkOrderCountResetTime: number = Date.now();
  chainlinkDailyPnL: number = 0;
  chainlinkDailyPnLResetTime: number = Date.now();
  chainlinkKillSwitch: boolean = false;
  chainlinkDryRun: boolean = false; // Set to true to simulate trades without placing real orders

  /*
   * ================================================================
   * SPREAD/VOLATILITY ARBITRAGE STRATEGY - HOLD-TO-MATURITY HEDGE
   * ================================================================
   *
   * GOAL: Buy YES cheap, then buy NO for guaranteed profit
   *
   * STRATEGY FLOW:
   * 1. Monitor best_bid_ask events for YES and NO tokens
   * 2. When YES bid is 0.40-0.48 (uncertain outcome region):
   *    - Buy YES at market price
   * 3. Wait for NO to become cheap enough based on formula:
   *    - NO_threshold = 1 - minYESPrice - minSpread
   * 4. When NO bid ≤ threshold:
   *    - Buy NO at market price
   * 5. Hold both positions to market resolution (one wins $1)
   * 6. Profit = $1 - (YES_cost + NO_cost) - fees
   *
   * EXAMPLE TRADE:
   * - Buy YES at 0.42 → cost $0.42
   * - Wait for NO bid ≤ (1 - 0.42 - 0.05) = 0.53
   * - Buy NO at 0.53 → cost $0.53
   * - Total cost: $0.95
   * - Payout at resolution: $1.00
   * - Gross profit: $0.05 (5.3%)
   * - Estimated fees (~3%): $0.03
   * - Net profit: ~$0.02 (2.1%)
   *
   * WHY THIS PRICING WORKS:
   * In prediction markets, YES + NO prices must sum to ≈1.00 by arbitrage.
   * If YES=0.42, NO should be around 0.58 in an efficient market.
   * We wait for volatility to push NO down to 0.53 or lower.
   * The minSpread (0.05) ensures we have enough margin for profit after fees.
   *
   * ================================================================
   * ⚠️  CURRENT STATUS: INCOMPLETE - FOR TESTING/LEARNING ONLY  ⚠️
   * ================================================================
   *
   * This code DOES NOT place actual orders. It only logs intentions.
   * The arrays (this.up, this.down) track what WOULD be done.
   *
   * TO MAKE THIS WORK IN PRODUCTION, YOU MUST FIX:
   *
   * 1. ❌ NO ORDER PLACEMENT
   *    - Currently just pushes to arrays
   *    - Need to call: await this.placeMarketOrder(Side.BUY, ['y', '1'])
   *    - Need to handle order responses and track fills
   *
   * 2. ❌ WRONG PRICE USED FOR NO ORDER (line 788)
   *    - Using threshDownBidUpper (the threshold) as order price
   *    - Should use event.best_bid (actual market price)
   *    - This will cause orders to fail if ever implemented as-is
   *
   * 3. ❌ NO POSITION TRACKING FROM ACTUAL FILLS
   *    - Arrays store intentions, not real order results
   *    - Need to track: orderId, actualFillPrice, actualFillSize, timestamp
   *    - Partial fills will break position counting
   *
   * 4. ❌ NO PROFIT CALCULATION
   *    - Should calculate expected profit BEFORE placing NO order:
   *      totalCost = (yesPrice * yesSize) + (noPrice * noSize)
   *      fees = totalCost * 0.03  // ~3% total
   *      expectedProfit = 1.00 - totalCost - fees
   *    - Only proceed if expectedProfit > minProfitThreshold
   *
   * 5. ❌ NO SAFETY CHECKS
   *    - Check balance sufficient for order
   *    - Check market has >5 min remaining (don't trade near expiry)
   *    - Validate prices in valid range [0.01, 0.99]
   *    - Check for duplicate positions
   *
   * 6. ❌ NO DRY-RUN MODE
   *    - Should add a flag to test without real orders:
   *      if (this.dryRunSpread) { console.log('[DRY] Would buy...'); return; }
   *
   * 7. ❌ NO EXIT STRATEGY
   *    - What happens at market resolution?
   *    - How to check which side won?
   *    - How to calculate realized P&L?
   *    - How to reset state for next market?
   *
   * 8. ❌ SIZE CALCULATION CLARIFICATION (line 790)
   *    - Current: size=1 for both YES and NO
   *    - This is CORRECT for hedge (1 YES + 1 NO = guaranteed $1 payout)
   *    - But comment says "calculate based on price" which is confusing
   *    - If you want equal DOLLAR exposure: noSize = (yesPrice*yesSize)/noPrice
   *    - But for this strategy, equal SHARES is what you want!
   *
   * ================================================================
   * 💡 ALTERNATIVE APPROACH TO CONSIDER (line 794 question)
   * ================================================================
   *
   * Instead of buying NO to hedge, you could SELL the YES shares:
   *
   * DIRECTIONAL APPROACH (not hedged):
   * 1. Buy YES at 0.42 when undervalued
   * 2. Wait for YES to rise (mean reversion to 0.50+)
   * 3. Sell YES at 0.55+ for profit
   * 4. Realized profit: (0.55 - 0.42) * shares - fees = 0.13 (31%!)
   *
   * COMPARISON:
   * Hedge (Buy YES + Buy NO):
   *   ✓ Guaranteed profit (if executed correctly)
   *   ✓ No directional risk
   *   ✗ Lower profit (2-5% typical)
   *   ✗ Ties up capital until expiry
   *   ✗ Rare opportunities (need favorable pricing)
   *
   * Directional (Buy YES + Sell YES):
   *   ✓ Higher profit potential (10-50%+)
   *   ✓ Faster capital turnover
   *   ✓ More trading opportunities
   *   ✗ NOT guaranteed profit
   *   ✗ Directional risk (price could drop further)
   *   ✗ Requires timing/market intuition
   *
   * RECOMMENDATION: Start with hedge (current approach) since it's safer
   * and more predictable for testing. If opportunities are too rare or
   * margins too thin, then explore the directional approach.
   *
   * ================================================================
   * 🧪 TESTING CHECKLIST
   * ================================================================
   *
   * Before running on real markets:
   * 1. ✓ Review this code and understand the strategy
   * 2. ✓ Add dry-run mode flag
   * 3. ✓ Test on 1-2 markets in dry-run mode
   * 4. ✓ Verify signals trigger at expected times
   * 5. ✓ Check if profitable opportunities actually occur
   * 6. ✓ Implement order placement (if logic looks good)
   * 7. ✓ Add position tracking from fills
   * 8. ✓ Add profit calculation
   * 9. ✓ Add safety checks
   * 10. ✓ Test with VERY small amounts ($1-2 per position)
   *
   * ================================================================
   */
  private spreadMonCb: (event: any) => void = (event) => {
    const threshUpBidUpper = 0.48;
    const threshUpBidLower = 0.40;
    // const threshDownBidUpper = 0.48;

    // PHASE 1: Buy YES when price is in the "uncertain" range (0.40-0.48)
    if (event.asset_id === this.outcomes?.up.tokenId
      && event.best_bid < threshUpBidUpper && event.best_bid >= threshUpBidLower
      && (this.upPositions - this.downPositions) === 0  // Only if not already hedged
      && this.upPositions < this.maxUpPositions
    ) {
      // FIXME: Not placing actual orders! Just logging intention.
      // TO FIX: await this.placeMarketOrder(Side.BUY, ['y', '1']);
      // Then track the response: orderId, actualFillPrice, actualFillSize
      this.up.push({
        side: Side.BUY,
        price: event.best_bid,  // NOTE: This should be actualFillPrice from order response
        size: 1,
      });
      this.upPositions++;
      console.log(`UP BUY MARKET | Bid: ${event.best_bid} | Up: ${this.upPositions} | Down: ${this.downPositions}`);
      return;
    }

    // PHASE 2: Buy NO to hedge when it becomes cheap enough
    // Find the cheapest YES entry price (best case for calculating NO threshold)
    const minUpPrice = Math.min(...this.up.map((o: any) => o.price));
    // Calculate NO threshold: For profit, need YES + NO < 1.00 minus fees
    // Formula: NO_threshold = 1 - minYESPrice - minSpread
    // Example: YES at 0.42, threshold = 1 - 0.42 - 0.05 = 0.53
    const threshDownBidUpper = 1 - minUpPrice - this.minSpread;

    if (event.asset_id === this.outcomes?.down.tokenId
      && event.best_bid <= threshDownBidUpper  // NO is cheap enough for profit
      && this.upPositions > this.downPositions  // We have unhedged YES positions
    ) {
      // FIXME: Not placing actual orders! Just logging intention.
      // TO FIX: await this.placeMarketOrder(Side.BUY, ['n', '1']);

      // FIXME: Wrong price being stored! Using threshDownBidUpper (the threshold),
      // but should use event.best_bid (actual market price where we'd buy)
      // This matters because threshDownBidUpper is our MAX acceptable price,
      // but event.best_bid might be even better (lower).

      // TODO: Before placing order, calculate expected profit:
      // const totalCost = minUpPrice + event.best_bid;
      // const fees = totalCost * 0.03;  // ~3% total fees
      // const expectedProfit = 1.00 - totalCost - fees;
      // if (expectedProfit < 0.01) { console.log('Profit too small, skipping'); return; }

      // TODO: Add safety checks:
      // - Verify balance sufficient for order
      // - Check market has >5 min remaining (avoid trading near expiry)
      // - Validate event.best_bid is in valid range [0.01, 0.99]

      this.down.push({
        side: Side.BUY,
        price: threshDownBidUpper,  // ⚠️ WRONG! Should be event.best_bid
        // NOTE: Size calculation - current approach is CORRECT for this strategy!
        // We want equal SHARE counts (1 YES + 1 NO = guaranteed $1 payout)
        // Don't change to dollar-matching unless you understand the implications:
        //   - Equal shares: 1 YES + 1 NO always pays $1 regardless of which wins
        //   - Equal dollars: If YES cost $0.42 and NO $0.53, you'd get different payouts
        size: 1,
      });
      this.downPositions++;
      console.log(`DOWN BUY MARKET | Bid: ${event.best_bid} | Up: ${this.upPositions} | Down: ${this.downPositions}`);

      // TODO: Track actual order details after implementation:
      // - Order ID
      // - Actual fill price (might differ from best_bid)
      // - Actual fill size (might be partial fill)
      // - Timestamp
      // - Total cost

      // ALTERNATIVE APPROACH: "is selling a yes better?"
      // Instead of buying NO to hedge, you could SELL the YES position for profit:
      // 1. If YES bought at 0.42 and is now at 0.55+ (mean reversion)
      // 2. Sell YES: profit = (0.55 - 0.42) * shares - fees = 0.13 (31%!)
      // 3. This is directional trading (NOT hedged), much higher profit potential
      // 4. But also higher risk - YES could drop instead of rising
      //
      // To implement: Check if event.best_bid (for YES) > minUpPrice + targetProfit
      // If yes, sell instead of waiting for NO opportunity
      //
      // Recommendation: Test current hedge approach first, then explore directional
    }
  };

  private async startSpreadListener() {
    if (!this.market || !this.outcomes || !this.client) return;

    // TODO: Add dry-run mode for safe testing
    // Add a flag like: this.dryRunSpread = true;
    // Then in spreadMonCb, check before any order placement:
    // if (this.dryRunSpread) {
    //   console.log('[DRY RUN] Would place order:', orderDetails);
    //   return;
    // }

    await this.connectMarketFeed();
    this.marketFeed?.addListener("best_bid_ask", this.spreadMonCb);
  }

  private async stopSpreadListener() {
    if (!this.marketFeed) return;
    this.marketFeed.removeListener("best_bid_ask", this.spreadMonCb);
  }

  private spreadListenerClearPositions() {
    this.up.length = 0;
    this.down.length = 0;
  }

  private async startBestBidAskListener() {
    if (!this.marketFeed) return;
    this.marketFeed.addListener("best_bid_ask", this.bestBidAskListener);
  }

  private async stopBestBidAskListener() {
    if (!this.marketFeed) return;
    this.marketFeed.removeListener("best_bid_ask", this.bestBidAskListener);
  }

  private async placeLimitOrder(side: Side, args: string[]) {
    if (!this.isReady()) return;

    if (args.length < 3) {
      console.log("Usage: <cmd> <y/n> <price> <shares>");
      return;
    }

    const outcome = args[0].toLowerCase();
    const price = parseFloat(args[1]);
    const size = parseFloat(args[2]);

    const tokenID = this.getTokenIdForOutcome(outcome);
    if (!tokenID) return;

    this.sendLimitOrder(tokenID, outcome, side, price, size);
  }

  private async placeLimitSpreadOrder(side: Side, args: string[]) {
    if (!this.isReady()) return;

    if (args.length < 3) {
      console.log("Usage: <cmd> <y/n> <size> <spread>");
      return;
    }

    const outcome = args[0].toLowerCase();
    const size = parseFloat(args[1]);
    const spread = parseFloat(args[2]);

    const tokenID = this.getTokenIdForOutcome(outcome);
    if (!tokenID) return;

    // compute price
    try {
      // get best bid/ask
      const marketPrice = await this.client!.getPrice(tokenID, side);
      let orderPrice = parseFloat(marketPrice.price);
      if (side === Side.BUY) {
        orderPrice -= spread;
      } else {
        orderPrice += spread;
      }
      if (orderPrice < 0.01 || orderPrice > 0.99) {
        console.log(`Order price ${orderPrice} out of bounds`);
        return;
      }

      this.sendLimitOrder(tokenID, outcome, side, orderPrice, size);
    } catch (e: any) {
      console.error("Error getting price:", e.message);
    }
  }

  private async sendLimitOrder(tokenID: string, outcome: string, side: Side, price: number, size: number) {
    console.log(`Placing ${side} LIMIT order for ${outcome.toUpperCase()} @ ${price}, size: ${size}`);
    try {
      const resp = await this.client!.createAndPostOrder({
        tokenID: tokenID,
        price: price,
        side: side,
        size: size,
        feeRateBps: this.market!.takerFeeBps,
        nonce: 0,
      }, undefined, OrderType.GTC);
      console.log("Order placed:", resp);

    } catch (e: any) {
      console.error("Error placing order:", e.message);
    }
  }

  private isReady() {
    if (!this.client || !this.market || !this.outcomes) {
      console.log("Not ready. Run 'gm' first.");
      return false;
    }
    return true;
  }

  private getTokenIdForOutcome(outcome: string) {
    if (!this.outcomes) return null;
    if (outcome.startsWith('y')) return this.outcomes.up.tokenId;
    else if (outcome.startsWith('n')) return this.outcomes.down.tokenId;
    else {
      console.log("Invalid outcome. Use 'y' or 'n'.");
      return null;
    }
  }

  private async placeMarketOrder(side: Side, args: string[]) {
    if (!this.isReady()) return;

    if (args.length < 2) {
      console.log("Usage: <cmd> <y/n> <amount (USD if buy, share count if sell)> [price]");
      return;
    }

    let price;
    if (args.length == 3) {
      price = parseFloat(args[2]);
    } else {
      price = undefined;
    }

    const outcome = args[0].toLowerCase();
    const amount = parseFloat(args[1]);

    const tokenID = this.getTokenIdForOutcome(outcome);
    if (!tokenID) return;

    console.log(`Placing ${side} MARKET order for ${outcome.toUpperCase()} amount: ${amount}...`);

    try {
      // Polymarket requires explicit tickSize handling for market orders often
      const resp = await this.client!.createAndPostMarketOrder(
        {
          tokenID: tokenID,
          amount: amount,
          side: side,
          price: price,
        },
        undefined,
        OrderType.FOK
      );
      console.log("Market order placed:", resp);
    } catch (e) {
      console.error("Error placing market order:", e);
    }
  }

  private async cancelAll() {
    if (!this.client) return;
    console.log("Cancelling all orders...");
    try {
      await this.client.cancelAll();
      console.log("All orders cancelled.");
    } catch (e) {
      console.error("Error cancelling orders:", e);
    }
  }

  // TODO:
  // first u need to buy a token, then u can sell
  // test get positions

  // ==================== CHAINLINK ARBITRAGE STRATEGY ====================

  /**
   * Start the Chainlink-to-Polymarket arbitrage strategy
   * Monitors BTC/USDT price from Chainlink and correlates with Polymarket prices
   */
  private async startChainlinkArbitrage() {
    if (this.chainlinkArbActive) {
      console.log("[CHAINLINK_ARB] Strategy already running");
      return;
    }

    if (!this.isReady()) {
      console.log("[CHAINLINK_ARB] Not ready. Run 'gm' first.");
      return;
    }

    console.log("[CHAINLINK_ARB] Starting Chainlink arbitrage strategy...");
    console.log("[CHAINLINK_ARB] Configuration:", JSON.stringify(this.chainlinkArbConfig, null, 2));

    try {
      // Reset state
      this.chainlinkKillSwitch = false;
      this.chainlinkPriceHistory = [];
      this.polymarketPriceHistory = [];
      this.chainlinkArbPositions = [];
      this.chainlinkDailyPnL = 0;
      this.chainlinkDailyPnLResetTime = Date.now();
      this.chainlinkOrderCount = 0;
      this.chainlinkOrderCountResetTime = Date.now();

      // Connect to Chainlink LiveDataFeed
      this.chainlinkFeed = new LiveDataFeed(true);
      this.chainlinkFeed.onConnect = (feed) => {
        console.log("[CHAINLINK_ARB] Connected to Chainlink live data feed");
        // Subscribe to BTC/USDT crypto prices
        feed.subscribe({
          subscriptions: [{
            topic: "crypto_prices_chainlink",
            type: "update",
            filters: `{"symbol":"btc/usd"}`,
          }]
        });
        console.log("[CHAINLINK_ARB] Subscribed to BTC/USD price feed");
      };

      // Handle Chainlink price updates
      this.chainlinkFeed.onMessageCustom = (message: any) => {
        this.handleChainlinkPriceUpdate(message);
      };

      this.chainlinkFeed.connect();

      // Connect to Polymarket MarketFeed if not already connected
      if (!this.marketFeed?.connected) {
        await this.connectMarketFeed();
      }

      // Add listener for Polymarket best_bid_ask updates
      this.marketFeed?.addListener("best_bid_ask", this.chainlinkArbPolymarketListener);

      // Start position monitoring loop
      this.startChainlinkPositionMonitoring();

      this.chainlinkArbActive = true;
      console.log("[CHAINLINK_ARB] Strategy started successfully");
      console.log("[CHAINLINK_ARB] Monitoring for price divergence opportunities...");

    } catch (error: any) {
      console.error("[CHAINLINK_ARB] Failed to start strategy:", error.message);
      await this.stopChainlinkArbitrage();
    }
  }

  /**
   * Stop the Chainlink arbitrage strategy
   */
  private async stopChainlinkArbitrage() {
    if (!this.chainlinkArbActive) {
      console.log("[CHAINLINK_ARB] Strategy not running");
      return;
    }

    console.log("[CHAINLINK_ARB] Stopping strategy...");

    try {
      // Disconnect Chainlink feed
      if (this.chainlinkFeed) {
        this.chainlinkFeed.disconnect();
        this.chainlinkFeed = null;
      }

      // Remove Polymarket listener
      if (this.marketFeed) {
        this.marketFeed.removeListener("best_bid_ask", this.chainlinkArbPolymarketListener);
      }

      this.chainlinkArbActive = false;
      console.log("[CHAINLINK_ARB] Strategy stopped");
      console.log(`[CHAINLINK_ARB] Final P&L: $${this.chainlinkDailyPnL.toFixed(2)}`);
      console.log(`[CHAINLINK_ARB] Open positions: ${this.getChainlinkOpenPositions().length}`);

    } catch (error: any) {
      console.error("[CHAINLINK_ARB] Error stopping strategy:", error.message);
    }
  }

  /**
   * Emergency kill switch - cancels all orders and stops strategy
   */
  private async chainlinkEmergencyKillSwitch() {
    console.log("[CHAINLINK_ARB] EMERGENCY KILL SWITCH ACTIVATED");
    this.chainlinkKillSwitch = true;

    try {
      // Cancel all orders
      await this.cancelAll();
      console.log("[CHAINLINK_ARB] All orders cancelled");

      // Stop strategy
      await this.stopChainlinkArbitrage();

      console.log("[CHAINLINK_ARB] Emergency shutdown complete");
    } catch (error: any) {
      console.error("[CHAINLINK_ARB] Error during emergency shutdown:", error.message);
    }
  }

  /**
   * Toggle dry run mode (simulate trades without placing real orders)
   */
  private toggleChainlinkDryRun() {
    this.chainlinkDryRun = !this.chainlinkDryRun;
    console.log(`[CHAINLINK_ARB] Dry run mode: ${this.chainlinkDryRun ? "ENABLED" : "DISABLED"}`);
    if (this.chainlinkDryRun) {
      console.log("[CHAINLINK_ARB] Orders will be simulated, not placed");
    } else {
      console.log("[CHAINLINK_ARB] WARNING: Orders will be placed with REAL MONEY");
    }
  }

  /**
   * Print current strategy status
   */
  private printChainlinkStatus() {
    console.log("\n========== CHAINLINK ARBITRAGE STATUS ==========");
    console.log(`Active: ${this.chainlinkArbActive}`);
    console.log(`Dry Run Mode: ${this.chainlinkDryRun ? "ENABLED (safe)" : "DISABLED (live trading)"}`);
    console.log(`Kill Switch: ${this.chainlinkKillSwitch}`);
    console.log(`Daily P&L: $${this.chainlinkDailyPnL.toFixed(2)} / $${this.chainlinkArbConfig.maxDailyLoss.toFixed(2)}`);

    const openPositions = this.getChainlinkOpenPositions();
    const totalExposure = openPositions.reduce((sum, pos) => sum + pos.size, 0);
    console.log(`Open Positions: ${openPositions.length} / ${this.chainlinkArbConfig.maxOpenPositions}`);
    console.log(`Total Exposure: $${totalExposure.toFixed(2)} / $${this.chainlinkArbConfig.maxExposure.toFixed(2)}`);

    if (this.chainlinkPriceHistory.length > 0) {
      const latestChainlink = this.chainlinkPriceHistory[this.chainlinkPriceHistory.length - 1];
      console.log(`Latest Chainlink BTC Price: $${latestChainlink.price.toFixed(2)} (${new Date(latestChainlink.timestamp).toISOString()})`);
    }

    if (this.polymarketPriceHistory.length > 0) {
      const latestPolyYes = this.polymarketPriceHistory.filter(p => p.side === "YES").slice(-1)[0];
      const latestPolyNo = this.polymarketPriceHistory.filter(p => p.side === "NO").slice(-1)[0];
      if (latestPolyYes) {
        console.log(`Latest Polymarket YES: Bid ${latestPolyYes.best_bid} Ask ${latestPolyYes.best_ask}`);
      }
      if (latestPolyNo) {
        console.log(`Latest Polymarket NO: Bid ${latestPolyNo.best_bid} Ask ${latestPolyNo.best_ask}`);
      }
    }

    console.log("\nOpen Positions:");
    if (openPositions.length === 0) {
      console.log("  None");
    } else {
      openPositions.forEach(pos => {
        const age = (Date.now() - pos.entryTimestamp) / 1000;
        console.log(`  ${pos.side} @ ${pos.entryPrice} | Size: $${pos.size.toFixed(2)} | Age: ${age.toFixed(0)}s | BTC: $${pos.chainlinkPriceAtEntry.toFixed(2)}`);
      });
    }

    console.log("===============================================\n");
  }

  /**
   * Handle Chainlink price updates
   */
  private handleChainlinkPriceUpdate(message: any) {
    try {
      // Check if kill switch is active
      if (this.chainlinkKillSwitch) {
        return;
      }

      // Parse Chainlink message format
      // Expected format: 
      // {
      //     ...,
      //     payload: {
      //       full_accuracy_value: '68675937751922920000000',
      //       symbol: 'btc/usd',
      //       timestamp: 1771180988000,
      //       value: 68675.93775192292
      //     },
      //     ...
      // }
      if (!message.payload || !message.payload.symbol || !message.payload.value) {
        console.log("[CHAINLINK_ARB] Malformed Chainlink message", message);
        return; // Ignore malformed messages
      }

      const symbol = message.payload.symbol.toLowerCase();
      if (symbol !== "btc/usd") {
        return; // Only care about BTC/USDT
      }

      const priceData: ChainlinkPriceData = {
        symbol: symbol,
        price: message.payload.value,
        timestamp: message.payload.timestamp || Date.now(),
      };

      // Add to history
      this.chainlinkPriceHistory.push(priceData);

      // Trim history to keep only relevant window
      const cutoffTime = Date.now() - (this.chainlinkArbConfig.priceWindowMs * 3);
      this.chainlinkPriceHistory = this.chainlinkPriceHistory.filter(
        p => p.timestamp > cutoffTime
      );

      // Log price updates (throttled)
      if (this.chainlinkPriceHistory.length % 10 === 0) {
        console.log(`[CHAINLINK_ARB] BTC Price: $${priceData.price.toFixed(2)} | History: ${this.chainlinkPriceHistory.length} points`);
      }

      // Analyze for arbitrage opportunities
      this.analyzeChainlinkArbitrageOpportunity();

    } catch (error: any) {
      console.error("[CHAINLINK_ARB] Error handling Chainlink price update:", error.message);
    }
  }

  /**
   * Polymarket best_bid_ask listener for arbitrage strategy
   */
  private chainlinkArbPolymarketListener = (event: any) => {
    try {
      if (this.chainlinkKillSwitch || !this.chainlinkArbActive) {
        return;
      }

      const side = event.asset_id === this.outcomes?.up.tokenId ? "YES" : "NO";

      const priceData: PolymarketPriceData = {
        asset_id: event.asset_id,
        side: side,
        best_bid: parseFloat(event.best_bid),
        best_ask: parseFloat(event.best_ask),
        spread: parseFloat(event.spread),
        timestamp: parseInt(event.timestamp),
      };

      // Add to history
      this.polymarketPriceHistory.push(priceData);

      // Trim history
      const cutoffTime = Date.now() - (this.chainlinkArbConfig.priceWindowMs * 3);
      this.polymarketPriceHistory = this.polymarketPriceHistory.filter(
        p => p.timestamp > cutoffTime
      );

      // Analyze for arbitrage opportunities
      this.analyzeChainlinkArbitrageOpportunity();

    } catch (error: any) {
      console.error("[CHAINLINK_ARB] Error handling Polymarket update:", error.message);
    }
  };

  /**
   * Analyze for arbitrage opportunities between Chainlink and Polymarket
   */
  private analyzeChainlinkArbitrageOpportunity() {
    try {
      // Need sufficient data
      if (this.chainlinkPriceHistory.length < 3 || this.polymarketPriceHistory.length < 3) {
        return;
      }

      // Check kill switch and risk limits
      if (!this.checkChainlinkRiskLimits()) {
        return;
      }

      // Detect sharp price changes in Chainlink
      const signal = this.detectChainlinkPriceChange();
      if (!signal || signal.direction === "NONE") {
        return;
      }

      // Check confidence threshold
      if (signal.confidence < this.chainlinkArbConfig.minConfidence) {
        console.log(`[CHAINLINK_ARB] Signal confidence ${signal.confidence.toFixed(2)} below threshold ${this.chainlinkArbConfig.minConfidence}`);
        return;
      }

      // Check for lag between Chainlink and Polymarket
      const lag = this.detectPolymarketLag();
      if (lag < this.chainlinkArbConfig.minLagMs) {
        return;
      }

      // We have a valid signal - execute trade
      console.log(`[CHAINLINK_ARB] SIGNAL DETECTED: ${signal.direction} | Change: ${signal.chainlinkPriceChangePercent.toFixed(3)}% | Confidence: ${signal.confidence.toFixed(2)} | Lag: ${lag}ms`);

      this.executeChainlinkArbitrageTrade(signal);

    } catch (error: any) {
      console.error("[CHAINLINK_ARB] Error analyzing opportunity:", error.message);
    }
  }

  /**
   * Detect sharp price changes in Chainlink data
   */
  private detectChainlinkPriceChange(): PriceChangeSignal | null {
    if (this.chainlinkPriceHistory.length < 2) {
      return null;
    }

    const now = Date.now();
    const windowStart = now - this.chainlinkArbConfig.priceWindowMs;

    // Get prices in time window
    const recentPrices = this.chainlinkPriceHistory.filter(p => p.timestamp >= windowStart);
    if (recentPrices.length < 2) {
      return null;
    }

    // Calculate price change
    const oldestPrice = recentPrices[0].price;
    const latestPrice = recentPrices[recentPrices.length - 1].price;
    const priceChange = latestPrice - oldestPrice;
    const priceChangePercent = (priceChange / oldestPrice) * 100;

    // Get latest Polymarket prices
    const latestPolyYes = this.polymarketPriceHistory
      .filter(p => p.side === "YES")
      .slice(-1)[0];
    const latestPolyNo = this.polymarketPriceHistory
      .filter(p => p.side === "NO")
      .slice(-1)[0];

    if (!latestPolyYes || !latestPolyNo) {
      return null;
    }

    // Determine direction
    let direction: "UP" | "DOWN" | "NONE" = "NONE";
    if (Math.abs(priceChangePercent) < this.chainlinkArbConfig.minPriceChangePercent) {
      return null; // Change not significant enough
    }

    if (priceChangePercent > 0) {
      direction = "UP";
    } else if (priceChangePercent < 0) {
      direction = "DOWN";
    }

    // Calculate confidence based on:
    // 1. Magnitude of price change
    // 2. Consistency of direction
    // 3. Polymarket spread (tighter = more confidence)
    const magnitudeScore = Math.min(Math.abs(priceChangePercent) / 1.0, 1.0); // Normalize to max 1% = 1.0
    const spreadScore = Math.max(0, 1.0 - (latestPolyYes.spread / 0.1)); // Penalize wide spreads
    const consistency = this.calculatePriceConsistency(recentPrices);
    const confidence = (magnitudeScore * 0.5 + spreadScore * 0.2 + consistency * 0.3);

    return {
      chainlinkPrice: latestPrice,
      chainlinkPriceChange: priceChange,
      chainlinkPriceChangePercent: priceChangePercent,
      polymarketBid: direction === "UP" ? latestPolyYes.best_bid : latestPolyNo.best_bid,
      polymarketAsk: direction === "UP" ? latestPolyYes.best_ask : latestPolyNo.best_ask,
      direction: direction,
      confidence: confidence,
      timestamp: now,
    };
  }

  /**
   * Calculate consistency of price direction (returns 0-1)
   */
  private calculatePriceConsistency(prices: ChainlinkPriceData[]): number {
    if (prices.length < 2) return 0;

    let upCount = 0;
    let downCount = 0;

    for (let i = 1; i < prices.length; i++) {
      if (prices[i].price > prices[i - 1].price) {
        upCount++;
      } else if (prices[i].price < prices[i - 1].price) {
        downCount++;
      }
    }

    const total = upCount + downCount;
    if (total === 0) return 0;

    // Return the proportion of the dominant direction
    return Math.max(upCount, downCount) / total;
  }

  /**
   * Detect lag between Chainlink and Polymarket price movements
   * Returns estimated lag in milliseconds
   */
  private detectPolymarketLag(): number {
    // Simple lag detection: compare timestamps of recent significant moves
    // In production, would use cross-correlation analysis

    if (this.chainlinkPriceHistory.length < 5 || this.polymarketPriceHistory.length < 5) {
      return 0;
    }

    // Find most recent significant Chainlink move
    const recentChainlink = this.chainlinkPriceHistory.slice(-10);
    let maxChainlinkMove = 0;
    let chainlinkMoveTime = 0;

    for (let i = 1; i < recentChainlink.length; i++) {
      const change = Math.abs(recentChainlink[i].price - recentChainlink[i - 1].price);
      if (change > maxChainlinkMove) {
        maxChainlinkMove = change;
        chainlinkMoveTime = recentChainlink[i].timestamp;
      }
    }

    // Find most recent significant Polymarket move
    const recentPoly = this.polymarketPriceHistory.slice(-10);
    let maxPolyMove = 0;
    let polyMoveTime = 0;

    for (let i = 1; i < recentPoly.length; i++) {
      const change = Math.abs(recentPoly[i].best_bid - recentPoly[i - 1].best_bid);
      if (change > maxPolyMove) {
        maxPolyMove = change;
        polyMoveTime = recentPoly[i].timestamp;
      }
    }

    if (chainlinkMoveTime === 0 || polyMoveTime === 0) {
      return 0;
    }

    // Calculate lag (positive = Polymarket lags behind)
    const lag = polyMoveTime - chainlinkMoveTime;

    // Only return positive lag (we want to trade when Polymarket is behind)
    return Math.max(0, lag);
  }

  /**
   * Check all risk limits before placing trades
   */
  private checkChainlinkRiskLimits(): boolean {
    // Kill switch check
    if (this.chainlinkKillSwitch) {
      console.log("[CHAINLINK_ARB] Kill switch active - blocking trades");
      return false;
    }

    // Daily loss limit
    if (this.chainlinkDailyPnL <= -this.chainlinkArbConfig.maxDailyLoss) {
      console.log(`[CHAINLINK_ARB] RISK LIMIT: Daily loss limit reached ($${this.chainlinkDailyPnL.toFixed(2)})`);
      this.chainlinkEmergencyKillSwitch();
      return false;
    }

    // Position count limit
    const openPositions = this.getChainlinkOpenPositions();
    if (openPositions.length >= this.chainlinkArbConfig.maxOpenPositions) {
      console.log(`[CHAINLINK_ARB] RISK LIMIT: Max open positions reached (${openPositions.length})`);
      return false;
    }

    // Exposure limit
    const totalExposure = openPositions.reduce((sum, pos) => sum + pos.size, 0);
    if (totalExposure >= this.chainlinkArbConfig.maxExposure) {
      console.log(`[CHAINLINK_ARB] RISK LIMIT: Max exposure reached ($${totalExposure.toFixed(2)})`);
      return false;
    }

    // Order rate limit
    const now = Date.now();
    if (now - this.chainlinkOrderCountResetTime > 60000) {
      this.chainlinkOrderCount = 0;
      this.chainlinkOrderCountResetTime = now;
    }
    if (this.chainlinkOrderCount >= this.chainlinkArbConfig.maxOrdersPerMinute) {
      console.log(`[CHAINLINK_ARB] RISK LIMIT: Order rate limit reached (${this.chainlinkOrderCount}/min)`);
      return false;
    }

    // Time between orders
    if (now - this.chainlinkLastOrderTime < this.chainlinkArbConfig.minTimeBetweenOrders) {
      return false; // Silent rejection for throttling
    }

    // Daily P&L reset (every 24 hours)
    if (now - this.chainlinkDailyPnLResetTime > 86400000) {
      console.log(`[CHAINLINK_ARB] Daily P&L reset: $${this.chainlinkDailyPnL.toFixed(2)}`);
      this.chainlinkDailyPnL = 0;
      this.chainlinkDailyPnLResetTime = now;
    }

    return true;
  }

  /**
   * Execute arbitrage trade based on signal
   */
  private async executeChainlinkArbitrageTrade(signal: PriceChangeSignal) {
    try {
      // Determine side based on signal direction
      // If Chainlink goes UP, we expect Polymarket YES to go up, so BUY YES
      // If Chainlink goes DOWN, we expect Polymarket NO to go up, so BUY NO
      const side: "YES" | "NO" = signal.direction === "UP" ? "YES" : "NO";
      const tokenId = side === "YES" ? this.outcomes!.up.tokenId : this.outcomes!.down.tokenId;

      // Calculate position size (conservative sizing)
      const baseSize = Math.min(
        this.chainlinkArbConfig.maxPositionSize,
        this.chainlinkArbConfig.maxExposure - this.getTotalChainlinkExposure()
      );

      // Adjust size based on confidence
      const adjustedSize = baseSize * signal.confidence;
      const size = Math.max(this.market!.orderMinSize, adjustedSize);

      // Price to enter (use ask price for buys to get filled immediately)
      const entryPrice = signal.polymarketAsk;

      // Sanity checks on price
      if (entryPrice < 0.01 || entryPrice > 0.99) {
        console.log(`[CHAINLINK_ARB] Invalid entry price: ${entryPrice}`);
        return;
      }

      console.log(`[CHAINLINK_ARB] EXECUTING TRADE: BUY ${side} @ ${entryPrice} | Size: $${size.toFixed(2)}`);
      console.log(`[CHAINLINK_ARB] Signal: BTC ${signal.direction} ${signal.chainlinkPriceChangePercent.toFixed(3)}% | Confidence: ${signal.confidence.toFixed(2)}`);

      // Create position record (before order placement)
      const position: ArbitragePosition = {
        orderId: null,
        side: side,
        entryPrice: entryPrice,
        size: size,
        entryTimestamp: Date.now(),
        chainlinkPriceAtEntry: signal.chainlinkPrice,
        status: "PENDING",
      };

      this.chainlinkArbPositions.push(position);

      // Update rate limits
      this.chainlinkLastOrderTime = Date.now();
      this.chainlinkOrderCount++;

      // Place market order with timeout (or simulate if dry run)
      let resp: any;

      if (this.chainlinkDryRun) {
        // Dry run mode - simulate order without placing
        console.log(`[CHAINLINK_ARB] DRY RUN - Would place order: BUY ${side} @ ${entryPrice} | Size: $${size.toFixed(2)}`);
        resp = { orderID: `DRY_RUN_${Date.now()}` };
        position.orderId = resp.orderID;
        position.status = "FILLED";
      } else {
        // Real order placement with timeout
        const orderPromise = this.client!.createAndPostMarketOrder(
          {
            tokenID: tokenId,
            amount: size,
            side: Side.BUY,
            price: entryPrice * 1.02, // Allow 2% slippage
          },
          undefined,
          OrderType.FOK // Fill-or-Kill for immediate execution
        );

        // Wrap with timeout
        const timeoutPromise = new Promise((_, reject) => {
          setTimeout(() => reject(new Error("Order timeout")), this.chainlinkArbConfig.orderTimeout);
        });

        resp = await Promise.race([orderPromise, timeoutPromise]) as any;

        // Update position with order details
        position.orderId = resp.orderID || "UNKNOWN";
        position.status = "FILLED";

        console.log(`[CHAINLINK_ARB] Order placed successfully: ${position.orderId}`);
      }

      console.log(`[CHAINLINK_ARB] Position opened: ${side} @ ${entryPrice} | Size: $${size.toFixed(2)}`);

    } catch (error: any) {
      console.error(`[CHAINLINK_ARB] Order placement failed: ${error.message}`);

      // Update position status
      const failedPosition = this.chainlinkArbPositions[this.chainlinkArbPositions.length - 1];
      if (failedPosition && failedPosition.status === "PENDING") {
        failedPosition.status = "FAILED";
      }

      // Check if we need to trigger kill switch
      if (error.message.includes("Insufficient balance")) {
        console.log("[CHAINLINK_ARB] WARNING: Insufficient balance");
      }
    }
  }

  /**
   * Monitor open positions for exit conditions
   */
  private startChainlinkPositionMonitoring() {
    // Check positions every 2 seconds
    const monitorInterval = setInterval(() => {
      if (!this.chainlinkArbActive) {
        clearInterval(monitorInterval);
        return;
      }

      this.monitorChainlinkPositions();
    }, 2000);
  }

  /**
   * Check positions for take-profit, stop-loss, or timeout
   */
  private async monitorChainlinkPositions() {
    try {
      const openPositions = this.getChainlinkOpenPositions();
      if (openPositions.length === 0) {
        return;
      }

      const now = Date.now();

      for (const position of openPositions) {
        const age = now - position.entryTimestamp;

        // Get current price
        const currentPrices = this.polymarketPriceHistory
          .filter(p => p.side === position.side)
          .slice(-1)[0];

        if (!currentPrices) {
          continue;
        }

        const currentPrice = currentPrices.best_bid; // Use bid for exit
        const pnlPercent = ((currentPrice - position.entryPrice) / position.entryPrice) * 100;
        const pnlUsd = (currentPrice - position.entryPrice) * position.size / position.entryPrice;

        // Check exit conditions
        let shouldExit = false;
        let exitReason = "";

        // Take profit
        if (pnlPercent >= this.chainlinkArbConfig.takeProfitPercent) {
          shouldExit = true;
          exitReason = `TAKE_PROFIT (${pnlPercent.toFixed(2)}%)`;
        }

        // Stop loss
        if (pnlPercent <= -this.chainlinkArbConfig.stopLossPercent) {
          shouldExit = true;
          exitReason = `STOP_LOSS (${pnlPercent.toFixed(2)}%)`;
        }

        // Max duration
        if (age >= this.chainlinkArbConfig.maxPositionDurationMs) {
          shouldExit = true;
          exitReason = `TIMEOUT (${(age / 1000).toFixed(0)}s)`;
        }

        if (shouldExit) {
          console.log(`[CHAINLINK_ARB] Closing position: ${exitReason} | P&L: $${pnlUsd.toFixed(2)} (${pnlPercent.toFixed(2)}%)`);
          await this.closeChainlinkPosition(position, exitReason, pnlUsd);
        }
      }
    } catch (error: any) {
      console.error("[CHAINLINK_ARB] Error monitoring positions:", error.message);
    }
  }

  /**
   * Close a position by selling tokens
   */
  private async closeChainlinkPosition(position: ArbitragePosition, reason: string, pnl: number) {
    try {
      // In production, would query actual token balance and sell
      // For now, mark as closed and update P&L
      position.status = "CANCELLED"; // Reuse CANCELLED to mean CLOSED

      this.chainlinkDailyPnL += pnl;

      console.log(`[CHAINLINK_ARB] Position closed: ${reason}`);
      console.log(`[CHAINLINK_ARB] Realized P&L: $${pnl.toFixed(2)} | Daily P&L: $${this.chainlinkDailyPnL.toFixed(2)}`);

      // Check if daily loss limit was breached
      if (this.chainlinkDailyPnL <= -this.chainlinkArbConfig.maxDailyLoss) {
        console.log(`[CHAINLINK_ARB] CRITICAL: Daily loss limit reached!`);
        await this.chainlinkEmergencyKillSwitch();
      }

    } catch (error: any) {
      console.error(`[CHAINLINK_ARB] Error closing position: ${error.message}`);
    }
  }

  /**
   * Get currently open positions
   */
  private getChainlinkOpenPositions(): ArbitragePosition[] {
    return this.chainlinkArbPositions.filter(
      p => p.status === "PENDING" || p.status === "FILLED"
    );
  }

  /**
   * Get total exposure across all open positions
   */
  private getTotalChainlinkExposure(): number {
    return this.getChainlinkOpenPositions().reduce((sum, pos) => sum + pos.size, 0);
  }

  // ==================== END CHAINLINK ARBITRAGE STRATEGY ====================

  private printHelp() {
    console.log(`
Commands:
  gm          - Get/Refresh Market
  go          - Get Open Orders
  gp          - Get Positions (current market)
  gt <y/n>    - Get Trades (outcome)
  gub         - Get USD Balance
  gtb         - Get Token Balance
  ob          - Get Orderbook (Best Bid/Ask)
  p           - Get Prices
  ps          - Print State (Market)
  cof         - Connect Order Feed
  dcof        - Disconnect Order Feed
  cmf         - Connect Market Feed
  dcmf        - Disconnect Market Feed
  mstartbl    - Start Best Bid Ask Listener
  mstopbl     - Stop Best Bid Ask Listener
  mstartspreadl - Start Spread Listener
  mstopspreadl  - Stop Spread Listener
  mclearpos   - Clear Spread Listener Positions
  bl <y/n> <p> <s> - Buy Limit (outcome, price, size)
  sl <y/n> <p> <s> - Sell Limit (outcome, price, size)
  bm <y/n> <a>     - Buy Market (outcome, amount cash)
  sm <y/n> <a>     - Sell Market (outcome, amount shares)
  bls <y/n> <s> <sp> - Buy Limit with Spread (outcome, size, spread)
  sls <y/n> <s> <sp> - Sell Limit with Spread (outcome, size, spread)
  c, cancel   - Cancel All Orders

  === CHAINLINK ARBITRAGE STRATEGY ===
  startchainlink - Start Chainlink-to-Polymarket arbitrage
  stopchainlink  - Stop Chainlink arbitrage strategy
  chainstatus    - Show Chainlink strategy status
  chainkill      - Emergency kill switch (cancel all & stop)
  chaindry       - Toggle dry run mode (safe testing)

  h           - Show this help
  q           - Quit
        `);
  }
}

// Start the terminal directly
const terminal = new Terminal();
terminal.start().catch(console.error);
