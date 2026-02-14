export interface StrategyConfig {
  spread: number;
  minSpread: number;
  maxPositionPrice: number;
  size: number;
}

export interface Quote {
  price: number;
  size: number;
}

export interface StrategyOutput {
  bid: Quote;
  ask: Quote;
}

export class Strategy {
  private config: StrategyConfig;

  constructor(config: StrategyConfig) {
    this.config = config;
  }

  calculateQuotes(midPrice: number, currentPosition: number): StrategyOutput {
    // 1. Calculate baselines
    let bidPrice = midPrice - (this.config.spread / 2);
    let askPrice = midPrice + (this.config.spread / 2);

    // 2. Bound checks
    if (bidPrice <= 0.01) bidPrice = 0.01;
    if (askPrice >= 0.99) askPrice = 0.99;

    // Ensure Min Spread
    if (askPrice - bidPrice < this.config.minSpread) {
      const diff = this.config.minSpread - (askPrice - bidPrice);
      askPrice += diff / 2;
      bidPrice -= diff / 2;
    }

    // 3. Inventory Logic (Ping-Pong / Single Order Mode)
    // If we have inventory (Long), we STOP bidding. We only want to sell.
    let bidSize = this.config.size;
    let askSize = this.config.size;

    if (currentPosition > 0) {
      // We are Long. Stop Buy.
      bidSize = 0;

      // Ensure Ask is ideally above our potential entry (which we approximate as bidPrice for now without state)
      // Ideally we'd track avgEntryPrice. For MVP, we just ensure we quote "the other side" of the spread.
      // Current logic does exactly this: askPrice IS above the mid, so it captures spread.
    }
    else if (currentPosition < 0) {
      // We are Short. Stop Sell.
      askSize = 0;

      // Ensure Bid is below our potential entry
    }

    // Round to 2 decimals
    bidPrice = Math.floor(bidPrice * 100) / 100;
    askPrice = Math.ceil(askPrice * 100) / 100;

    return {
      bid: { price: bidPrice, size: bidSize },
      ask: { price: askPrice, size: askSize }
    };
  }
}
