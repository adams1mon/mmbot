
// TODO: this
const ping_interval_ms = 9800;

type OrderEventType = "trade" | "order";

export class UserOrderFeed {

  auth;
  callbacks: any = {};
  ws: WebSocket | null = null;
  asset_ids: string[] = [];
  pingIntervalId: ReturnType<typeof setInterval> | null = null;
  connected: boolean = false;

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
    this.callbacks[event] = this.callbacks[event].filter((c: any) => c !== cb);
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
      this.connected = true;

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
        console.log("[UserOrderFeed] received message", msg);
        return;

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
      this.connected = false;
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


export class UserOrderFeed2 {

  auth;
  callbacks: any = {};
  ws: WebSocket | null = null;
  asset_ids: string[] = [];
  pingIntervalId: ReturnType<typeof setInterval> | null = null;
  connected: boolean = false;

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
    const url = "wss://ws-live-data.polymarket.com";
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.addEventListener('open', event => {
      console.log(`connection established to ${channel} channel`);
      this.connected = true;

      this.subscribe();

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
      console.log('got message', event);

      try {
        if (event.data === "PONG") return;

        const msg = JSON.parse(event.data);
        console.log("[UserOrderFeed] received message", msg);
        return;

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
      this.connected = false;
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

  subscribe() {
    if (!this.ws) {
      console.error("WebSocket not connected");
      return;
    }
    const subscribeMsg = {
      action: "subscribe",
      topic: "clob_user",
      type: "*",
      clob_auth: this.auth,
    }
    this.ws.send(JSON.stringify(subscribeMsg));
    console.log("subscribed to clob_user topic");
  }

  // unsubscribe(msg: any) {
  //   if (!this.ws) {
  //     console.error("WebSocket not connected");
  //     return;
  //   }
  //   console.log("unsubscribing", { msg });
  //   this.ws.send(JSON.stringify({ action: "unsubscribe", ...msg }));
  // }
}