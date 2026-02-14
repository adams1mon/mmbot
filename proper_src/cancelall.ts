import { ClobClient, OrderType, Side } from "@polymarket/clob-client";
import { createClobClient } from "./utils.ts";
import { config } from "./config.ts";
import { EventEmitter } from "events";
import readline from "readline/promises";
import { setInterval } from "timers/promises";

const ping_interval_ms = 9800;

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

const orders: any = {};

// filled orders
const positions = [];

type MarketEventType = "book"
  | "price_change"
  | "last_trade_price"
  | "best_bid_ask"
  | "tick_size"
  | "new_market"
  | "market_resolved";

export class MarketFeedHandler {

  callbacks: any = {};
  ws: WebSocket | null = null;
  asset_ids: string[] = [];
  pingIntervalId: ReturnType<typeof setInterval> | null = null;

  addListener(
    event: MarketEventType,
    cb: (msg: any) => void
  ) {
    if (this.callbacks[event] === undefined) {
      this.callbacks[event] = [];
    }
    this.callbacks[event].push(cb);
  }

  removeListener(event: MarketEventType, cb: (msg: any) => void) {
    if (this.callbacks[event] === undefined) {
      return;
    }
    this.callbacks[event] = this.callbacks[event].filter((func: any) => func !== cb);
  }

  connect(asset_ids: string[]) {

    this.asset_ids = asset_ids;
    let channel = "market";
    const marketEventsUrl = "wss://ws-subscriptions-clob.polymarket.com/ws/" + channel;
    const ws = new WebSocket(marketEventsUrl);
    this.ws = ws;

    ws.addEventListener('open', event => {
      // choose the market channel
      const open_message = {
        "assets_ids": this.asset_ids,
        "type": channel,
        "custom_feature_enabled": true, // get best_bid_ask, new_market, market_resolved events
      }
      ws.send(JSON.stringify(open_message));
      console.log(`connection established to ${channel} channel`);

      // send PING messages to maintain the connection,
      // gets destroyed at exit when memory gets unloaded
      this.pingIntervalId = setInterval(() => ws.send("PING"), ping_interval_ms);
    });

    // listen for market events on the asset ids

    // event types to handle
    // determine type: if array -> check event_type of items,
    // likely "book" events

    // book -> 
    //    array of order book events for all tracked asset ids
    // price_change -> 
    //    object of price changes for all assets, latest trades,
    //    contains price, best bid, best ask
    // tick_size -> 
    //    min tick size of the market changes, happens if 
    //    price > 0.96 or price < 0.04
    // last_trade_price -> 
    //    last matched price between a maker and taker, creating a trade

    // with custom_feature_enabled flag
    // best_bid_ask -> 
    //    best prices change; we could track these and modify our order
    // new_market -> 
    //    new market in a series
    // market_resolved -> 
    //    market is resolved

    ws.addEventListener('message', async event => {
      try {
        if (event.data === "PONG") return;

        const msg = JSON.parse(event.data);
        const type = msg["event_type"];

        if (type === undefined) {
          // book events are special, msg is an array
          if ("book" in this.callbacks && Array.isArray(msg)) {
            Promise.all(this.callbacks["book"].map((cb: any) => cb(msg)));
          }
          return;
        }

        // notify subscribers
        if (this.callbacks[type] !== undefined) {
          Promise.all(this.callbacks[type].map((cb: any) => cb(msg)));
        }
      } catch (error) {
        console.error('Error processing message:', error);
      }
    });

    ws.addEventListener('close', event => {
      console.log('connection closed:', event.code, event.reason);
    });

    ws.addEventListener('error', error => {
      console.error('WebSocket error:', error);
    });

    process.addListener('SIGINT', () => {
      this.disconnect();
    });
  }

  disconnect() {
    this.ws?.close();
    if (this.pingIntervalId !== null) {
      clearInterval(this.pingIntervalId);
    }
  }
}

type OrderEventType = "trade" | "order";

export class UserOrderFeed {

  auth;
  callbacks: any = {};
  ws: WebSocket | null = null;
  asset_ids: string[] = [];
  pingIntervalId: ReturnType<typeof setInterval> | null = null;

  constructor(auth: any) {
    this.auth = auth;
  }

  addListener(event: OrderEventType, cb: (msg: any) => void) {
    if (this.callbacks[event] === undefined) {
      this.callbacks[event] = [];
    }
    this.callbacks[event].push(cb);
  }

  removeListener(event: OrderEventType, cb: (msg: any) => void) {
    if (this.callbacks[event] === undefined) {
      return;
    }
    this.callbacks[event] = this.callbacks[event].filter((cb: any) => cb !== cb);
  }

  connect(asset_ids: string[]) {

    this.asset_ids = asset_ids;

    let channel = "user";
    const userEventsUrl = "wss://ws-subscriptions-clob.polymarket.com/ws/" + channel;
    const ws = new WebSocket(userEventsUrl);
    this.ws = ws;

    ws.addEventListener('open', event => {
      // choose the market channel
      const open_message = {
        "markets": this.asset_ids,
        "type": channel,
        "auth": this.auth,
      }
      ws.send(JSON.stringify(open_message));
      console.log(`connection established to ${channel} channel`);

      // send PING messages to maintain the connection,
      // gets destroyed at exit when memory gets unloaded
      this.pingIntervalId = setInterval(() => ws.send("PING"), ping_interval_ms);
    });

    // event types to handle
    // trade -> 
    //    market order is matched - MATCHED
    //    limit order is included in a trade - MATCHED
    //    other status changes - MINED, CONFIRMED, RETRYING, FAILED 

    // order ->
    //    placed - PLACEMENT
    //    updated (some of it is matched) - UPDATE
    //    cancelled - CANCELLATION

    ws.addEventListener('message', event => {
      try {
        if (event.data === "PONG") return;

        const msg = JSON.parse(event.data);

        const type = msg["event_type"];
        if (type === undefined) return;

        console.log("[UserOrderFeed] received message", msg);

        // notify subscribers
        if (this.callbacks[type] !== undefined) {
          this.callbacks[type].forEach((cb: any) => cb(msg));
        }
      } catch (error) {
        console.error('Error processing message:', error);
      }
    });

    // Executes when the connection is closed, providing the close code and reason.
    ws.addEventListener('close', event => {
      console.log('connection closed:', event.code, event.reason);
    });

    // Executes if an error occurs during the WebSocket communication.
    ws.addEventListener('error', error => {
      console.error('WebSocket error:', error);
    });

    process.addListener('SIGINT', () => {
      this.disconnect();
    });
  }

  disconnect() {
    if (this.pingIntervalId !== null) {
      clearInterval(this.pingIntervalId);
      this.pingIntervalId = null;
    }
    this.ws?.close();
  }
}



// holds the user's positions and orders
export class PositionTracker extends EventEmitter {

  // TODO: track orders/filled orders separately as positions

  longPositions = 0;
  shortPositions = 0;
  totalFills = 0;

  orders: any = {};

  sentUnconfirmedLongs = 0;
  sentUnconfirmedShorts = 0;

  constructor() {
    super();
  }

  subscribeToUserOrders(userFeed: UserOrderFeed) {
    userFeed.addListener("order", (msg: any) => {
      if (msg.type === "PLACEMENT") {
        // save for the first time
        this.orders[msg.id] = msg;

        if (msg.side === "BUY") {
          this.longPositions += msg.size;
          this.sentUnconfirmedLongs -= msg.size;
        } else {
          this.shortPositions += msg.size;
          this.sentUnconfirmedShorts -= msg.size;
        }

        console.log("order PLACEMENT received ", msg.id);
      } else if (msg.type === "UPDATE") {
        // update the order, the size_matched should show the 
        // cumulative size as per the docs
        this.orders[msg.id] = msg;
        console.log("order UPDATE received ", msg.id);

        // const event = {
        //   position: this.position,
        //   totalFills: this.totalFills,
        //   lastFillSide: side,
        //   timestamp: Date.now()
        // };

        // this.emit('position-update', event);
      } else if (msg.type === "CANCELLATION") {
        delete this.orders[msg.id];
        console.log("order CANCELLATION received ", msg.id);
      }
      // this.handleFill(msg);
    });
  }

  sendClientLong(size: number) {
    this.sentUnconfirmedLongs += size;
  }

  sendClientShort(size: number) {
    this.sentUnconfirmedShorts += size;
  }

  getOrders() {
    return this.orders;
  }

  // private handleFill(message: any): void {
  //   const side = message.side; // 'BUY' or 'SELL'
  //   const size = parseFloat(message.size);

  //   // // Update position
  //   // if (side === 'BUY') {
  //   //   this.position += size;
  //   // } else {
  //   //   this.position -= size;
  //   // }

  //   console.log(`[PositionTracker] Fill: ${side} ${size}, Position: ${this.position}, Total fills: ${this.totalFills}`);

  //   // Emit position update event
  //   const event: PositionUpdateEvent = {
  //     position: this.position,
  //     totalFills: this.totalFills,
  //     lastFillSide: side,
  //     timestamp: Date.now()
  //   };

  //   this.emit('position-update', event);
  // }
}

export class PricingEngine extends EventEmitter {
  private spread: number;
  private quoteSize: number;
  private tickSize: number;

  static targetQuoteEventName = 'target-quote';

  constructor(spread: number = 0.01, quoteSize: number = 5, tickSize: string) {
    super();
    this.spread = spread;
    this.quoteSize = quoteSize;
    this.tickSize = parseFloat(tickSize);
  }

  subscribeToBestBidAsk(marketFeed: MarketFeedHandler) {
    marketFeed.addListener("best_bid_ask", (event: any) => {
      this.onBestBidAsk(event);
    });
  }

  onBestBidAsk(event: any): void {
    // Calculate mid price
    const bestBid = parseFloat(event.best_bid);
    const bestAsk = parseFloat(event.best_ask);
    const midPrice = (bestBid + bestAsk) / 2;
    const tickMidPrice = Math.round(midPrice / this.tickSize) * this.tickSize;

    // Simple fixed spread
    const targetBidPrice = Math.max(0.01, tickMidPrice - this.spread);
    const targetAskPrice = Math.min(0.99, tickMidPrice + this.spread);

    console.log(`[PricingEngine] Mid: ${tickMidPrice}, Target Bid: ${targetBidPrice}, Target Ask: ${targetAskPrice}`);

    // Emit target quote
    const targetQuote = {
      assetId: event.asset_id,
      targetBidPrice,
      targetAskPrice,
      targetSize: this.quoteSize,
      timestamp: Date.now()
    };

    this.emit(PricingEngine.targetQuoteEventName, targetQuote);
  }
}

export class RiskManager {
  private positionTracker;
  private low;
  private high;

  constructor(positionTracker: PositionTracker, low: number = 0.15, high: number = 0.87) {
    this.positionTracker = positionTracker;
    this.low = low;
    this.high = high;
  }

  canTrade(priceEvent: any): boolean {

    // TODO: this should check drawdown, daily loss too

    if (priceEvent.targetBidPrice < this.low || priceEvent.targetBidPrice > this.high) {
      console.log("[RiskManager] Target bid price is too low or too high", priceEvent.targetBidPrice.toFixed(4));
      return false;
    }

    if (priceEvent.targetAskPrice < this.low || priceEvent.targetAskPrice > this.high) {
      console.log("[RiskManager] Target ask price is too low or too high", priceEvent.targetAskPrice.toFixed(4));
      return false;
    }

    const orders = Object.values(this.positionTracker.getOrders());
    const filledOrders = orders.filter((order: any) => order.size_matched > 0);

    // only trade a single order pair, quote manager tries to liquidate the one that is filled.
    if (filledOrders.length > 0) {
      return false;
    }

    return true;
  }
}

export class QuoteManager {
  private client;
  private positionTracker;
  private riskManager;
  private tickSize: string;
  private dryRun: boolean;

  private initialSent: boolean = false;

  constructor(
    positionTracker: PositionTracker,
    client: ClobClient,
    riskManager: RiskManager,
    tickSize: string,
    dryRun: boolean = false
  ) {
    this.client = client;
    this.positionTracker = positionTracker;
    this.riskManager = riskManager;
    this.tickSize = tickSize;
    this.dryRun = dryRun;
  }

  subscribeToTargetQuote(pricingEngine: PricingEngine) {
    pricingEngine.on(PricingEngine.targetQuoteEventName, async (event: any) => {
      // await this.onTargetQuote(event);
      await this.simpleSend(event);
    });
  }

  async simpleSend(event: any): Promise<void> {
    if (this.initialSent) {
      console.log("[QuoteManager] Initial orders already sent");
      return;
    }
    if (!this.riskManager.canTrade(event)) {
      return;
    }
    this.initialSent = true;
    if (!this.dryRun) {
      await this.sendInitialOrders(event);
    }
  }

  async onTargetQuote(event: any): Promise<void> {
    // TODO: we can have the following problem:
    // when best_bid_ask messages are constantly churning in, 
    // we are cancelling and creating new orders all the time,
    // which might not give enough time for them to be filled.
    // concurrency issues:

    // 1. two orders placed, none get filled before new best_bid_ask -> we keep cancelling and creating new orders
    // 2. one gets filled before new best_bid_ask -> we cancel the other and quote the new best_bid_ask
    // 3. both get filled before new best_bid_ask -> don't quote because there are no pending orders

    // what if order gets filled while we are cancelling it?
    // 1. two orders placed, cancelling them, both get filled -> cancels fail(?) - not sure at all here,
    //    if cancel fails -> we end up with 2 filled orders, new ones won't be sent bc. 

    if (this.positionTracker.sentUnconfirmedLongs > 0 || this.positionTracker.sentUnconfirmedShorts > 0) {
      console.log(`[QuoteManager] Unconfirmed orders exist, skipping`);
      return;
    }

    const orders = Object.values(this.positionTracker.getOrders());

    // decide to put up initial orders or to modify existing ones

    const filledLongs = orders.filter((order: any) => order.side === Side.BUY && order.size_matched > 0);
    const filledShorts = orders.filter((order: any) => order.side === Side.SELL && order.size_matched > 0);
    const pendingLongs = orders.filter((order: any) => order.side === Side.BUY && order.size_matched === 0);
    const pendingShorts = orders.filter((order: any) => order.side === Side.SELL && order.size_matched === 0);

    if (filledLongs.length > 0 && filledShorts.length > 0) {
      console.log(`[QuoteManager] Filled longs (${filledLongs.length}), filled shorts (${filledShorts.length}), cancelling all orders, returning`);

      // if we have client sent unconfirmed orders, we need to wait for them to be placed, 
      // then cancel them
      // should happen on next best_bid_ask message

      await this.client.cancelAll();

      // TODO: get all open positions and liquidate

      // await this.client.getOpenOrders();
      return;
    }

    // TODO: killswitch that sells everything at market and stops?

    // TODO: we need client side states that roughly match the server side states
    // e.g. client_placed, confirmation would be the placement message from the server,
    // client_cancelled, confirmation would be the cancellation message from the server,
    // update message from the server when order is (partially) matched

    // TODO: cancel all orders anyways, regardless of how many are filled or pending.
    // Then check the order status to see if any got filled in the meantime.
    // Send new orders based on the new order status.

    if (filledLongs.length === 0 && filledShorts.length === 0 && pendingLongs.length === 0 && pendingShorts.length === 0) {
      // no filled orders, cancel all and send new orders
      // this means we only have pending orders

      // Check risk before sending
      if (!this.riskManager.canTrade(event)) {
        console.log('[QuoteManager] Risk manager blocked trading');
        return;
      }

      console.log(`[QuoteManager] no filled orders, cancelling all and sending new orders`);
      await this.client.cancelAll();

      // send initial orders
      await this.sendInitialOrders(event);

    } else {
      // there are some filled orders

      // const longs = orders.filter((order: any) => order.side === "BUY");
      // const shorts = orders.filter((order: any) => order.side === "SELL");

      const filledLongs = orders.filter((order: any) => order.side === Side.BUY && order.size_matched > 0);
      const filledShorts = orders.filter((order: any) => order.side === Side.SELL && order.size_matched > 0);

      if (filledLongs.length > filledShorts.length) {
        // TODO: cancel pending long orders - can there be any?
        // TODO: quote (modify) sells matching the filled longs
        // TODO: cancel sells corresponding to cancelled pending longs - can there be any?

        console.log(`[QuoteManager] detected ${filledLongs.length} filled longs, cancelling all orders`);
        await this.client.cancelAll();

        // liquidation step, don't check risk here
        const sellOrderParams = {
          tokenID: event.assetId,
          price: event.targetAskPrice,
          size: event.targetSize,
          side: Side.SELL
        };
        console.log(`[QuoteManager] sending new sell order with params `, sellOrderParams);

        if (!this.dryRun) {
          this.positionTracker.sentUnconfirmedShorts++;
          const sellOrder = await this.client.createAndPostOrder(
            sellOrderParams,
            {
              tickSize: this.tickSize as any,
              negRisk: false
            },
            OrderType.GTC
          );
          console.log(`[QuoteManager] sent new sell order `, sellOrder);
        }
      } else if (filledShorts.length > filledLongs.length) {

        console.log(`[QuoteManager] detected ${filledShorts.length} filled shorts, cancelling all orders`);
        await this.client.cancelAll();

        const buyOrderParams = {
          tokenID: event.assetId,
          price: event.targetBidPrice,
          size: event.targetSize,
          side: Side.BUY
        };
        console.log(`[QuoteManager] sending new buy order with params `, buyOrderParams);

        if (!this.dryRun) {
          this.positionTracker.sentUnconfirmedLongs++;
          const buyOrder = await this.client.createAndPostOrder(
            buyOrderParams,
            {
              tickSize: this.tickSize as any,
              negRisk: false
            },
            OrderType.GTC
          );
          console.log(`[QuoteManager] sent new buy order `, buyOrder);
        }
      }
    }
  }

  private async sendInitialOrders(quote: any): Promise<void> {
    console.log('[QuoteManager] Sending initial buy and sell orders');

    const buyOrderParams = {
      tokenID: quote.assetId,
      price: quote.targetBidPrice,
      size: quote.targetSize,
      side: Side.BUY
    };
    console.log(`[QuoteManager] sending new buy order with params `, buyOrderParams);

    if (!this.dryRun) {
      this.positionTracker.sentUnconfirmedLongs++;
      const buyOrder = await this.client.createAndPostOrder(
        buyOrderParams,
        {
          tickSize: this.tickSize as any,
          negRisk: false
        },
        OrderType.GTC
      );
      console.log(`[QuoteManager] sent new buy order `, buyOrder);
    }

    const sellOrderParams = {
      tokenID: quote.assetId,
      price: quote.targetAskPrice,
      size: quote.targetSize,
      side: Side.SELL
    };
    console.log(`[QuoteManager] sending new sell order with params `, sellOrderParams);

    if (!this.dryRun) {
      this.positionTracker.sentUnconfirmedShorts++;
      const sellOrder = await this.client.createAndPostOrder(
        sellOrderParams,
        {
          tickSize: this.tickSize as any,
          negRisk: false
        },
        OrderType.GTC
      );
      console.log(`[QuoteManager] sent new sell order `, sellOrder);
    }
  }
}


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

  console.log(market.clobTokenIds);

  const assetIds = [market.clobTokenIds[0]];
  userOrderFeed.connect(assetIds);

  try {

    const res = await client.cancelAll();
    console.log("cancelled all orders, result ", res);
  } catch (err) {
    console.error("error cancelling all orders", err);
  }

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  rl.addListener("line", (line) => {
    console.log(`Line from stdin: ${line}`);
  });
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