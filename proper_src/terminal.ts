
import { ClobClient, Side, OrderType, AssetType } from "@polymarket/clob-client";
import { createClobClient } from "./utils.ts";
import readline from "readline/promises";
import { stdin, stdout } from "process";
import { config } from "./config.ts";
import { UserOrderFeed } from "./components/UserOrderFeed.ts";
import { MarketFeed } from "./components/MarketFeed.ts";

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
    // buy market / set limit when price is in the middle, odds are 50-50
    // sell when price gets further away from the middle
    // like 0.5 stddev away.
    // means we need to track volatility and adjust the range based on it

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
    this.marketFeed.addListener("best_bid_ask", this.bestBidAskListener);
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
    const assetIds = [this.outcomes!.up.tokenId, this.outcomes!.down.tokenId];
    console.log("Connecting to market feed for assets:", assetIds);
    this.marketFeed.connect(assetIds);
  }

  private async disconnectMarketFeed() {
    if (!this.marketFeed) return;
    console.log("Disconnecting from market feed");
    this.marketFeed.disconnect();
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
  bl <y/n> <p> <s> - Buy Limit (outcome, price, size)
  sl <y/n> <p> <s> - Sell Limit (outcome, price, size)
  bm <y/n> <a>     - Buy Market (outcome, amount cash)
  sm <y/n> <a>     - Sell Market (outcome, amount shares)
  c, cancel   - Cancel All Orders
  h           - Show this help
  q           - Quit
        `);
  }
}

// Start the terminal directly
const terminal = new Terminal();
terminal.start().catch(console.error);
