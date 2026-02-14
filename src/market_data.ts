import { ClobClient } from '@polymarket/clob-client';
import { sleep } from './utils';

export interface MarketDataCallbacks {
  onOrderBookUpdate?: (mid: number, bestBid: number, bestAsk: number) => void;
}

export class MarketData {
  private client: ClobClient;
  private tokenId: string;
  private running: boolean = false;

  public bestBid: number = 0;
  public bestAsk: number = 0;
  public midPrice: number = 0;
  public lastUpdate: number = 0;

  constructor(client: ClobClient, tokenId: string) {
    this.client = client;
    this.tokenId = tokenId;
  }

  async start(pollInterval = 1000) {
    this.running = true;
    console.log(`Starting MarketData engine for Token: ${this.tokenId}`);

    while (this.running) {
      try {
        const book = await this.client.getOrderBook(this.tokenId);

        if (book.bids.length > 0 && book.asks.length > 0) {
          this.bestBid = parseFloat(book.bids[0].price);
          this.bestAsk = parseFloat(book.asks[0].price);
          this.midPrice = (this.bestBid + this.bestAsk) / 2;
          this.lastUpdate = Date.now();
        }

      } catch (error) {
        console.warn("MarketData poll error:", error);
      }
      await sleep(pollInterval);
    }
  }

  stop() {
    this.running = false;
  }
}
