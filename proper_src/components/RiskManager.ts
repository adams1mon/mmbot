import { PositionTracker } from "./PositionTracker.ts";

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