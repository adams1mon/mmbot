import { ClobClient, Side, OrderType } from '@polymarket/clob-client';
import { StrategyOutput, Quote } from './strategy';

export class OrderManager {
  private client: ClobClient;
  private tokenId: string;

  constructor(client: ClobClient, tokenId: string) {
    this.client = client;
    this.tokenId = tokenId;
  }

  // converge the current orders to the goal state determined by the strategy
  async manageOrders(target: StrategyOutput) {
    console.log(`\n--- Order Manager ---`);
    console.log(`Target: BUY ${target.bid.price} (${target.bid.size}) | SELL ${target.ask.price} (${target.ask.size})`);

    // 1. Cancel All (Simplest MVP approach: Cancel All -> Place New)
    // In hft we would diff, but for 15m candles and 1-2s poll, cancel-replace is "okay" for MVP testing.
    await this.cancelAll();

    // 2. Place New
    // Place Buy
    await this.placeOrder(target.bid.price, target.bid.size, Side.BUY);

    // Place Sell
    await this.placeOrder(target.ask.price, target.ask.size, Side.SELL);
  }

  private async placeOrder(price: number, size: number, side: Side) {
    try {
      const order = await this.client.createAndPostOrder({
        tokenID: this.tokenId,
        price: price,
        side: side,
        size: size,
        feeRateBps: 0,
      }, undefined, OrderType.GTC);
      console.log(`${side} Order placed: ${price} (ID: ${order.orderID})`);
    } catch (e) {
      console.error(`Failed to place ${side} order:`, e);
      // Check if it's a balance issue or min size
    }
  }

  // TODO: track orders and positions, 
  // an order becomes a position if it is filled
  // listen to order events on the websocket API

  // ideally we need inventory management for this
  // I'm not willing to risk $$ on smth that can't cancel correctly
  // and track orders

  async cancelAll() {
    try {
      // Note: Efficient cancellation usually done by "Cancel All for Market"
      // `cancelMarketOrders` might be better if we want to wipe everything for this asset.
      this.client.cancelAll();
      const openOrders = await this.client.getOpenOrders({
        token_id: this.tokenId
      });

      if (openOrders.length > 0) {
        const ids = openOrders.map(o => o.id);
        await this.client.cancelOrders(ids);
        console.log(`Cancelled ${ids.length} orders.`);
      }
    } catch (e) {
      console.error("Error cancelling orders:", e);
    }
  }
}
