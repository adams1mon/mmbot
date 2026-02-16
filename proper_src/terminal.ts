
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
    await this.refreshMarket([]);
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
      case 'gm': // Get Market gm <15m|5m> [future_multiplier]
        await this.refreshMarket(args);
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
      case 'grp': // Get Redeemable Positions
        await this.getRedeemablePositions();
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
      case 'lbstart':
        await this.startLimitBot(args);
        break;
      case 'lbstop':
        await this.stopLimitBot();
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

  private async refreshMarket(args: string[]) {
    const interval = args[0] || "15m";
    const futureMultiplier = parseInt(args[1]) || 0;
    console.log(`Fetching ${interval} * ${futureMultiplier} market`);
    let minutes = 0;
    if (interval === "15m") {
      minutes = 15;
    } else if (interval === "5m") {
      minutes = 5;
    } else {
      console.log("Invalid interval. Use '15m' or '5m'.");
      return;
    }

    // get the current market
    minutes = minutes * 60;
    const seconds = Date.now() / 1000;
    const roundedSeconds = Math.floor(seconds / minutes) * minutes + minutes * futureMultiplier;

    // Note: The URL might need adjustment if the specific slug logic changes
    const marketUrl = `https://gamma-api.polymarket.com/markets?slug=btc-updown-${interval}-${roundedSeconds}`;
    const conditionId = `btc-updown-${interval}-${roundedSeconds}`;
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
      console.log("Usage: <cmd> <15m|5m> [future_multiplier]");
      return;
    }

    const interval = args[0];
    const futureMultiplier = parseInt(args[1]) || 0;
    console.log(`Fetching ${interval} * ${futureMultiplier} market`);
    let minutes = 0;
    if (interval === "15m") {
      minutes = 15;
    } else if (interval === "5m") {
      minutes = 5;
    } else {
      console.log("Invalid interval. Use '15m' or '5m'.");
      return;
    }
    minutes = minutes * 60;
    const seconds = Date.now() / 1000;
    const roundedSeconds = Math.floor(seconds / minutes) * minutes + minutes * futureMultiplier;

    // Note: The URL might need adjustment if the specific slug logic changes
    const marketUrl = `https://gamma-api.polymarket.com/markets?slug=btc-updown-${interval}-${roundedSeconds}`;
    const conditionId = `btc-updown-${interval}-${roundedSeconds}`;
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

  private getSecondsLeft() {
    if (!this.market) {
      return 0;
    }
    const now = Date.now();
    const endDate = new Date(this.market.endDate).getTime();
    const timeLeft = (endDate - now) / 1000;
    return timeLeft;
  }

  private async printOrderBook() {
    if (!this.client || !this.outcomes?.up.tokenId) {
      console.log("Client or market not initialized.");
      return;
    }

    console.log("Fetching Orderbook...");
    const tokenID = this.outcomes.up.tokenId;
    try {
      const ob = await this.client.getOrderBooks([{
        token_id: tokenID,
        side: Side.BUY,
      }, {
        token_id: tokenID,
        side: Side.SELL,
      }, {
        token_id: this.outcomes.down.tokenId,
        side: Side.BUY,
      }, {
        token_id: this.outcomes.down.tokenId,
        side: Side.SELL,
      }]);
      console.log(`--- Order Book (YES) ---`);
      console.log("Yes: ");

      console.log(ob[0].asks);
      console.log(ob[0].bids.reverse());

      console.log("--- Order Book (NO) ---");
      console.log("No: ");

      console.log(ob[1].asks);
      console.log(ob[1].bids.reverse());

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

  private async getRedeemablePositions() {
    if (!this.client) return;

    // NOTE: this doesn't really reflect the trades in real time...
    // the endpoint is slow to react to order changes
    const params = new URLSearchParams()
    params.set('user', config.funderAddress);

    try {
      const url = 'https://data-api.polymarket.com/positions?' + params.toString();
      const response = await fetch(url);
      const positions = await response.json();
      const redeemablePositions = positions.filter(
        (p: any) => p.redeemable && parseFloat(p.currentValue) > 0
      );

      console.log("--- Redeemable Positions ---");
      if (redeemablePositions.length === 0) console.log("No positions found.");

      redeemablePositions.forEach((p: any) => {
        const side = p.asset === this.outcomes!.up.tokenId ? "YES" : "NO";
        console.log(`---------
${side} | size: ${p.size} | pnl: ${p.cashPnl} | %: ${p.percentRealizedPnl} | avgPrice: ${p.avgPrice}`);
      });
      console.log("-----------------");
      return redeemablePositions;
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

  // Limit Buy Bot State
  limitBotRunning: boolean = false;
  limitBotProcessedTimes: Set<number> = new Set();
  limitBotIntervalId: NodeJS.Timeout | null = null;
  limitBotConfig = {
    yesPrice: 0.50,
    noPrice: 0.49,
    size: 5
  };

  private async startLimitBot(args: string[] = []) {
    if (this.limitBotRunning) {
      console.log("Limit Buy Bot is already running. Stop it first to change config.");
      return;
    }

    if (args.length > 0) {
      this.limitBotConfig.yesPrice = parseFloat(args[0]);
    }
    if (args.length > 1) {
      this.limitBotConfig.noPrice = parseFloat(args[1]);
    }
    if (args.length > 2) {
      this.limitBotConfig.size = parseFloat(args[2]);
    }

    console.log(`Limit Buy Bot Configuration: YES @ ${this.limitBotConfig.yesPrice}, NO @ ${this.limitBotConfig.noPrice}, Size: ${this.limitBotConfig.size}`);

    this.limitBotRunning = true;
    console.log("Limit Buy Bot started. Will place orders for next 5m market every 5 minutes.");

    // Run immediately
    this.runLimitBotLoop();

    // Then run every 1 minute to check for new markets (logic inside handles timing)
    this.limitBotIntervalId = setInterval(() => this.runLimitBotLoop(), 60 * 1000);
  }

  private async stopLimitBot() {
    if (!this.limitBotRunning) {
      console.log("Limit Buy Bot is not running.");
      return;
    }
    this.limitBotRunning = false;
    if (this.limitBotIntervalId) {
      clearInterval(this.limitBotIntervalId);
      this.limitBotIntervalId = null;
    }
    console.log("Limit Buy Bot stopped.");
  }

  private async runLimitBotLoop() {
    if (!this.limitBotRunning || !this.client) return;

    // 1. Calculate next 5m market time (futureMultiplier = 1)
    const m5 = 5 * 60;
    const nowSeconds = Date.now() / 1000;
    // Current 5m bucket start
    const currentBucket = Math.floor(nowSeconds / m5) * m5;
    // Next 5m bucket start (market start time)
    const nextMarketTime = currentBucket + m5;

    // 2. Check if already processed
    if (this.limitBotProcessedTimes.has(nextMarketTime)) {
      // Already placed orders for this market
      return;
    }

    console.log(`[LimitBot] Target next market start: ${new Date(nextMarketTime * 1000).toISOString()} (${nextMarketTime})`);

    // 3. Fetch market details
    const conditionId = `btc-updown-5m-${nextMarketTime}`;
    const marketUrl = `https://gamma-api.polymarket.com/markets?slug=${conditionId}`;

    let marketData: Market | null = null;
    let upTokenId = "";
    let downTokenId = "";

    try {
      const response = await (await fetch(marketUrl)).json();
      const data = response[0];
      if (data) {
        marketData = data;
        const clobTokenIds = JSON.parse(marketData!.clobTokenIds as any);
        const outcomes = JSON.parse(marketData!.outcomes as any);
        upTokenId = clobTokenIds[outcomes.indexOf("Up")];
        downTokenId = clobTokenIds[outcomes.indexOf("Down")];
      } else {
        console.log(`[LimitBot] Market ${conditionId} not found yet.`);
        return;
      }
    } catch (e) {
      console.error(`[LimitBot] Error fetching market ${conditionId}:`, e);
      return;
    }

    // 4. Place Orders Logic
    console.log(`[LimitBot] placing orders for ${conditionId}...`);

    const size = this.limitBotConfig.size;
    const yesPrice = this.limitBotConfig.yesPrice;
    const noPrice = this.limitBotConfig.noPrice;

    // Helper to place order with retry
    const placeOrderWithRetry = async (tokenId: string, price: number, side: Side, outcome: string): Promise<string | null> => {
      let attempts = 0;
      while (attempts < 3) {
        try {
          const order = await this.sendLimitOrder(tokenId, outcome, side, price, size);
          console.log(`[LimitBot] Placed ${outcome} order: ${order.orderID}`);
          return order.orderID as string;
        } catch (e) {
          attempts++;
          console.error(`[LimitBot] Failed to place ${outcome} order (attempt ${attempts}):`, e);
          await new Promise(r => setTimeout(r, 1000));
        }
      }
      return null;
    };

    // const yesOrder = placeOrderWithRetry(upTokenId, yesPrice, Side.BUY, "YES");
    // const noOrder = placeOrderWithRetry(downTokenId, noPrice, Side.BUY, "NO");
    // const orders = await Promise.all([yesOrder, noOrder]);
    // const yesOrderId = orders[0];
    // const noOrderId = orders[1];

    const yesOrderId = await placeOrderWithRetry(upTokenId, yesPrice, Side.BUY, "YES");
    const noOrderId = await placeOrderWithRetry(downTokenId, noPrice, Side.BUY, "NO");

    // 5. Validation and Cleanup
    if (yesOrderId && noOrderId) {
      console.log(`[LimitBot] SUCCESS: Both orders placed for ${conditionId}`);
      this.limitBotProcessedTimes.add(nextMarketTime);
    } else {
      console.error(`[LimitBot] FAILURE: One or both orders failed.`);
      // Cancel partials if necessary
      if (yesOrderId) await this.client.cancelOrder({ orderID: yesOrderId });
      if (noOrderId) await this.client.cancelOrder({ orderID: noOrderId });
      console.log(`[LimitBot] Cancelled partial orders.`);
      // Do NOT add to processed times, so it retries on next loop if time permits
    }
  }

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

  // Spread/Volatility Arbitrage Strategy State
  // NOTE: These arrays don't track actual orders - just intentions!
  up: any = [];              // YES positions (currently just logged, not real orders)
  down: any = [];            // NO positions (currently just logged, not real orders)
  upPositions: number = 0;   // YES position counter
  downPositions: number = 0; // NO position counter
  maxUpPositions: number = 3; // Max hedged position pairs
  minSpread = 0.05;          // Target profit spread (5%)
  // TODO: Add dry-run flag for testing: dryRunSpread: boolean = true;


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
      const timeLeft = this.getSecondsLeft();
      if (timeLeft < 80) {
        console.log(`UP BUY signal but time left is ${timeLeft}s`);
        return;
      }
      // FIXME: Not placing actual orders! Just logging intention.
      // TO FIX: await this.placeMarketOrder(Side.BUY, ['y', '1']);
      // Then track the response: orderId, actualFillPrice, actualFillSize
      this.up.push({
        side: Side.BUY,
        price: event.best_bid,  // NOTE: This should be actualFillPrice from order response
        amount: 1,
      });
      this.upPositions++;
      console.log(`UP BUY MARKET | Bid: ${event.best_bid} | Amount: ${1} | Shares ${1 / event.best_bid} | Up: ${this.upPositions} | Down: ${this.downPositions}`);
      return;
    }

    // PHASE 2: Buy NO to hedge when it becomes cheap enough
    // Find the cheapest YES entry price (best case for calculating NO threshold)
    // const minUpPrice = Math.min(...this.up.map((o: any) => o.price));
    let minUpPrice = 9;
    let minUpPriceIndex = 0;
    this.up.forEach((o: any, i: number) => {
      if (o.price < minUpPrice) {
        minUpPrice = o.price;
        minUpPriceIndex = i;
      }
    })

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

      // TODO: Add safety checks:
      // - Verify balance sufficient for order

      // when we want need to hedge the time left doesn't matter
      const upPos = this.up[minUpPriceIndex];
      // derive from a_n / p_n = a_y / p_y
      const noAmount = upPos.amount / upPos.price * event.best_bid;

      this.down.push({
        side: Side.BUY,
        price: event.best_bid,
        amount: noAmount,
      });
      this.downPositions++;
      console.log(`DOWN BUY MARKET | Bid: ${event.best_bid} | Amount: ${noAmount} | Shares ${noAmount / event.best_bid} | Up: ${this.upPositions} | Down: ${this.downPositions}`);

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
    const resp = await this.client!.createAndPostOrder({
      tokenID: tokenID,
      price: price,
      side: side,
      size: size,
      feeRateBps: this.market!.takerFeeBps,
      nonce: 0,
    }, undefined, OrderType.GTC);
    console.log("Order placed:", resp);
    return resp;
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

  private printHelp() {
    console.log(`
Commands:
  gm [15m|5m] [future_multiplier] - Get/Refresh Market
  dm <15m|5m> [future_multiplier] - Discover Markets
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
  ============ LIMIT BOT ============
  lbstart [p_y] [p_n] [s] - Start Limit Bot (default: YES@0.5, NO@0.49, Size 5)
  lbstop      - Stop Limit Bot
  h           - Show this help
  q           - Quit
        `);
  }
}

// Start the terminal directly
const terminal = new Terminal();
terminal.start().catch(console.error);
