import { EventEmitter } from "node:events";
import { MarketFeed } from "./MarketFeed.ts";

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

  subscribeToBestBidAsk(marketFeed: MarketFeed) {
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