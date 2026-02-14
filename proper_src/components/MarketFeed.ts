
const ping_interval_ms = 9800;

type MarketEventType = "book"
  | "price_change"
  | "last_trade_price"
  | "best_bid_ask"
  | "tick_size"
  | "new_market"
  | "market_resolved";

export class MarketFeed {

  callbacks: any = {};
  ws: WebSocket | null = null;
  asset_ids: string[] = [];
  pingIntervalId: ReturnType<typeof setInterval> | null = null;
  connected: boolean = false;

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
      this.connected = true;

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
      this.connected = false;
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
