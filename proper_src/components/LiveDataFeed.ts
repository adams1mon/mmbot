
const ping_interval_ms = 4800;

export class LiveDataFeed {

  callbacks: any = {};
  ws: WebSocket | null = null;
  asset_ids: string[] = [];
  pingIntervalId: ReturnType<typeof setInterval> | null = null;

  autoReconnect: boolean = true;
  host: string = "wss://ws-live-data.polymarket.com";

  onConnect: ((feed: LiveDataFeed) => void) | null = null;
  onMessageCustom: ((message: any) => void) | null = null;

  constructor(autoReconnect: boolean = true) {
    this.autoReconnect = autoReconnect;
  }

  connect() {
    console.log("connecting to", this.host);
    this.ws = new WebSocket(this.host);
    if (this.ws) {
      this.ws.onopen = this.onOpen;
      this.ws.onmessage = this.onMessage;
      this.ws.onclose = this.onClose;
      this.ws.onerror = this.onError;
    }
    return this;
  }

  private onOpen = async () => {

    if (!this.ws) return;
    this.ping();

    if (this.onConnect) {
      this.onConnect(this);
    }

    // this.subscribe({
    //   topic: "crypto_prices",
    //   type: "*",
    //   filters: "btcusdt", // filters: `{"symbol":"btCUSDt"}`,
    // });
  };

  private onPong = async () => {
    setTimeout(() => this.ping(), ping_interval_ms);
  };

  private onError = async (err: any) => {
    console.error("error", err);
    if (this.autoReconnect) {
      this.connect();
    }
  };

  private onClose = async (message: CloseEvent) => {
    console.error("disconnected", "code", message.code, "reason", message.reason);
    if (this.autoReconnect) {
      this.connect();
    }
  };

  private onMessage = (event: MessageEvent): void => {
    if (typeof event.data === "string" && event.data.length > 0) {
      if (event.data === "PONG") {
        this.onPong();
        return;
      }
      if (this.onMessageCustom) {
        const message = JSON.parse(event.data);
        this.onMessageCustom(message);
      }
    }
  };

  disconnect() {
    this.autoReconnect = false;
    this.ws?.close();
  }

  ping() {
    if (this.ws?.readyState !== WebSocket.OPEN) {
      // return console.warn("Socket not open. Ready state is:", this.ws?.readyState);
    }
    this.ws?.send("ping");
  }

  subscribe(msg: any) {
    if (!this.ws) {
      console.error("WebSocket not connected");
      return;
    }
    const subscribeMsg = {
      action: "subscribe",
      ...msg,
    }

    if (this.ws.readyState !== WebSocket.OPEN) {
      return console.warn("Socket not open. Ready state is:", this.ws.readyState);
    }
    this.ws.send(JSON.stringify(subscribeMsg));
  }

  unsubscribe(msg: any) {
    if (!this.ws) {
      console.error("WebSocket not connected");
      return;
    }
    this.ws.send(JSON.stringify({ action: "unsubscribe", ...msg }));
  }
}