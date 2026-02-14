/**
 * Integration tests for the full order flow.
 * Tests the complete system interaction from market data to order execution.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { EventEmitter } from 'events';
import { Side, OrderType } from '@polymarket/clob-client';
import { MockClobClient, MockMarketFeedHandler, MockUserOrderFeed, flushPromises } from './mocks.js';
import { PositionTracker, PricingEngine, QuoteManager, RiskManager } from '../index.js';

// ============================================================================
// Recreate components for integration testing
// ============================================================================

// class PositionTracker extends EventEmitter {
//   longPositions = 0;
//   shortPositions = 0;
//   orders: Record<string, any> = {};

//   subscribeToUserOrders(userFeed: any) {
//     userFeed.addListener('order', (msg: any) => {
//       if (msg.type === 'PLACEMENT') {
//         this.orders[msg.id] = msg;
//         if (msg.side === 'BUY') {
//           this.longPositions += msg.size;
//         } else {
//           this.shortPositions += msg.size;
//         }
//       } else if (msg.type === 'UPDATE') {
//         this.orders[msg.id] = msg;
//       } else if (msg.type === 'CANCELLATION') {
//         delete this.orders[msg.id];
//       }
//     });
//   }

//   getOrders() {
//     return this.orders;
//   }
// }

// class PricingEngine extends EventEmitter {
//   private spread: number;
//   private quoteSize: number;
//   private tickSize: number;
//   static targetQuoteEventName = 'target-quote';

//   constructor(spread: number, quoteSize: number, tickSize: string) {
//     super();
//     this.spread = spread;
//     this.quoteSize = quoteSize;
//     this.tickSize = parseFloat(tickSize);
//   }

//   subscribeToBestBidAsk(marketFeed: any) {
//     marketFeed.addListener('best_bid_ask', (event: any) => {
//       this.onBestBidAsk(event);
//     });
//   }

//   onBestBidAsk(event: any): void {
//     const bestBid = parseFloat(event.best_bid);
//     const bestAsk = parseFloat(event.best_ask);
//     const midPrice = (bestBid + bestAsk) / 2;
//     const tickMidPrice = Math.round(midPrice / this.tickSize) * this.tickSize;

//     const targetBidPrice = Math.max(0.01, tickMidPrice - this.spread);
//     const targetAskPrice = Math.min(0.99, tickMidPrice + this.spread);

//     this.emit(PricingEngine.targetQuoteEventName, {
//       assetId: event.asset_id,
//       targetBidPrice,
//       targetAskPrice,
//       targetSize: this.quoteSize,
//       timestamp: Date.now(),
//     });
//   }
// }

// class RiskManager {
//   private positionTracker: PositionTracker;

//   constructor(positionTracker: PositionTracker) {
//     this.positionTracker = positionTracker;
//   }

//   canTrade(priceEvent: any): boolean {
//     const low = 0.15;
//     const high = 0.87;

//     if (priceEvent.targetBidPrice < low || priceEvent.targetBidPrice > high) {
//       return false;
//     }
//     if (priceEvent.targetAskPrice < low || priceEvent.targetAskPrice > high) {
//       return false;
//     }

//     const orders = Object.values(this.positionTracker.getOrders());
//     const filledOrders = orders.filter((order: any) => order.size_matched > 0);
//     return filledOrders.length === 0;
//   }
// }

// class QuoteManager {
//   private client: MockClobClient;
//   private positionTracker: PositionTracker;
//   private riskManager: RiskManager;
//   private tickSize: string;
//   private dryRun: boolean;

//   constructor(
//     positionTracker: PositionTracker,
//     client: MockClobClient,
//     riskManager: RiskManager,
//     tickSize: string,
//     dryRun: boolean = false
//   ) {
//     this.client = client;
//     this.positionTracker = positionTracker;
//     this.riskManager = riskManager;
//     this.tickSize = tickSize;
//     this.dryRun = dryRun;
//   }

//   subscribeToTargetQuote(pricingEngine: PricingEngine) {
//     pricingEngine.on(PricingEngine.targetQuoteEventName, async (event: any) => {
//       await this.onTargetQuote(event);
//     });
//   }

//   async onTargetQuote(event: any): Promise<void> {
//     const orders = Object.values(this.positionTracker.getOrders());

//     if (orders.length === 0) {
//       if (!this.riskManager.canTrade(event)) {
//         return;
//       }
//       await this.sendInitialOrders(event);
//     } else {
//       const filledLongs = orders.filter((order: any) => order.side === 'BUY' && order.size_matched > 0);
//       const filledShorts = orders.filter((order: any) => order.side === 'SELL' && order.size_matched > 0);

//       if (filledLongs.length > 0) {
//         await this.client.cancelAll();
//         if (!this.dryRun) {
//           await this.client.createAndPostOrder(
//             { tokenID: event.assetId, price: event.targetAskPrice, size: event.targetSize, side: Side.SELL },
//             { tickSize: this.tickSize, negRisk: false },
//             OrderType.GTC
//           );
//         }
//       } else if (filledShorts.length > 0) {
//         await this.client.cancelAll();
//         if (!this.dryRun) {
//           await this.client.createAndPostOrder(
//             { tokenID: event.assetId, price: event.targetBidPrice, size: event.targetSize, side: Side.BUY },
//             { tickSize: this.tickSize, negRisk: false },
//             OrderType.GTC
//           );
//         }
//       }
//     }
//   }

//   private async sendInitialOrders(quote: any): Promise<void> {
//     if (!this.dryRun) {
//       await this.client.createAndPostOrder(
//         { tokenID: quote.assetId, price: quote.targetBidPrice, size: quote.targetSize, side: Side.BUY },
//         { tickSize: this.tickSize, negRisk: false },
//         OrderType.GTC
//       );
//       await this.client.createAndPostOrder(
//         { tokenID: quote.assetId, price: quote.targetAskPrice, size: quote.targetSize, side: Side.SELL },
//         { tickSize: this.tickSize, negRisk: false },
//         OrderType.GTC
//       );
//     }
//   }
// }

// ============================================================================
// Integration Tests
// ============================================================================

describe('Order Flow Integration Tests', () => {
  let mockClient: MockClobClient;
  let mockMarketFeed: MockMarketFeedHandler;
  let mockUserFeed: MockUserOrderFeed;
  let positionTracker: PositionTracker;
  let pricingEngine: PricingEngine;
  let riskManager: RiskManager;
  let quoteManager: QuoteManager;

  const ASSET_ID = 'btc-15m-asset-123';
  const TICK_SIZE = '0.01';
  const SPREAD = 0.02;
  const QUOTE_SIZE = 5;

  beforeEach(() => {
    // Create all components
    mockClient = new MockClobClient();
    mockMarketFeed = new MockMarketFeedHandler();
    mockUserFeed = new MockUserOrderFeed();
    positionTracker = new PositionTracker();
    pricingEngine = new PricingEngine(SPREAD, QUOTE_SIZE, TICK_SIZE);
    riskManager = new RiskManager(positionTracker);
    quoteManager = new QuoteManager(positionTracker, mockClient as any, riskManager, TICK_SIZE, false);

    // Wire up the system
    positionTracker.subscribeToUserOrders(mockUserFeed as any);
    pricingEngine.subscribeToBestBidAsk(mockMarketFeed as any);
    quoteManager.subscribeToTargetQuote(pricingEngine);
  });

  describe('Scenario 1: Initial Order Placement', () => {
    it('should place BUY and SELL orders when price is 0.54 and no existing orders', async () => {
      // Simulate best_bid_ask event at price 0.54
      mockMarketFeed.emitBestBidAsk(ASSET_ID, '0.53', '0.55');
      await flushPromises();

      // Verify orders were placed
      const orders = mockClient.getOrders();
      expect(orders).toHaveLength(2);

      const buyOrder = orders.find((o) => o.side === Side.BUY);
      const sellOrder = orders.find((o) => o.side === Side.SELL);

      // Mid = 0.54, with spread 0.02: bid = 0.52, ask = 0.56
      expect(buyOrder).toBeDefined();
      expect(buyOrder!.price).toBeCloseTo(0.52, 2);
      expect(buyOrder!.size).toBe(QUOTE_SIZE);

      expect(sellOrder).toBeDefined();
      expect(sellOrder!.price).toBeCloseTo(0.56, 2);
      expect(sellOrder!.size).toBe(QUOTE_SIZE);
    });

    it('should pass risk check before placing orders', async () => {
      const riskCanTradeSpy = vi.spyOn(riskManager, 'canTrade');

      mockMarketFeed.emitBestBidAsk(ASSET_ID, '0.53', '0.55');
      await flushPromises();

      expect(riskCanTradeSpy).toHaveBeenCalled();
      expect(mockClient.getOrders()).toHaveLength(2);
    });
  });

  describe('Scenario 2: Complete Flow - Fill Then Block (User Key Scenario)', () => {
    /**
     * This is the user's primary scenario:
     * 1. Price opens at 0.54
     * 2. PricingEngine calculates prices
     * 3. RiskManager passes (no filled orders)
     * 4. QuoteManager sends 2 limit orders
     * 5. Order filled event arrives for one order
     * 6. PositionTracker updates position
     * 7. PricingEngine creates new prices
     * 8. RiskManager BLOCKS (has filled order)
     * 9. QuoteManager cancels pending order and sends liquidation order
     */

    it('should block new orders after a fill and send liquidation order instead', async () => {
      // Step 1-4: Initial order placement
      mockMarketFeed.emitBestBidAsk(ASSET_ID, '0.53', '0.55');
      await flushPromises();

      // Verify initial orders placed
      expect(mockClient.getOrders()).toHaveLength(2);
      const initialOrders = mockClient.getOrders();
      const buyOrderId = initialOrders.find((o) => o.side === Side.BUY)!.id;
      const sellOrderId = initialOrders.find((o) => o.side === Side.SELL)!.id;

      // Step 5: Simulate order PLACEMENT events from exchange
      mockUserFeed.emitOrderPlacement(buyOrderId, 'BUY', QUOTE_SIZE);
      mockUserFeed.emitOrderPlacement(sellOrderId, 'SELL', QUOTE_SIZE);

      // Verify PositionTracker has both orders
      expect(Object.keys(positionTracker.getOrders())).toHaveLength(2);

      // Step 5-6: BUY order gets filled
      mockUserFeed.emitOrderUpdate(buyOrderId, 'BUY', QUOTE_SIZE, QUOTE_SIZE);

      // Verify position tracker has the filled order
      const trackedOrders = positionTracker.getOrders();
      expect(trackedOrders[buyOrderId].size_matched).toBe(QUOTE_SIZE);

      // Step 7: New price event arrives
      mockClient.reset(); // Clear order history to see new orders
      mockMarketFeed.emitBestBidAsk(ASSET_ID, '0.54', '0.56');
      await flushPromises();

      // Step 8-9: QuoteManager should have:
      // - Called cancelAll()
      // - Sent a SELL order for liquidation (opposite of filled BUY)
      expect(mockClient.cancelAllCalls).toBe(1);

      const newOrders = mockClient.getOrders();
      expect(newOrders).toHaveLength(1);
      expect(newOrders[0].side).toBe(Side.SELL); // Liquidation order
    });

    it('should handle SELL order fill and send BUY liquidation order', async () => {
      // Initial order placement
      mockMarketFeed.emitBestBidAsk(ASSET_ID, '0.53', '0.55');
      await flushPromises();

      const initialOrders = mockClient.getOrders();
      const buyOrderId = initialOrders.find((o) => o.side === Side.BUY)!.id;
      const sellOrderId = initialOrders.find((o) => o.side === Side.SELL)!.id;

      // Simulate order placements
      mockUserFeed.emitOrderPlacement(buyOrderId, 'BUY', QUOTE_SIZE);
      mockUserFeed.emitOrderPlacement(sellOrderId, 'SELL', QUOTE_SIZE);

      // SELL order gets filled
      mockUserFeed.emitOrderUpdate(sellOrderId, 'SELL', QUOTE_SIZE, QUOTE_SIZE);

      // Clear and trigger new price
      mockClient.reset();
      mockMarketFeed.emitBestBidAsk(ASSET_ID, '0.54', '0.56');
      await flushPromises();

      // Should cancel and send BUY liquidation order
      expect(mockClient.cancelAllCalls).toBe(1);

      const newOrders = mockClient.getOrders();
      expect(newOrders).toHaveLength(1);
      expect(newOrders[0].side).toBe(Side.BUY);
    });

    it('should NOT place new orders when RiskManager blocks due to existing fills', async () => {
      // Manually set up state with a filled order (skip the order flow)
      // This directly tests the risk manager integration

      // Simulate existing filled order in position tracker
      mockUserFeed.emitOrderPlacement('existing-order', 'BUY', QUOTE_SIZE);
      mockUserFeed.emitOrderUpdate('existing-order', 'BUY', QUOTE_SIZE, 3); // Partially filled

      // Verify risk manager would block
      const testEvent = { targetBidPrice: 0.52, targetAskPrice: 0.56 };
      expect(riskManager.canTrade(testEvent)).toBe(false);
    });
  });

  describe('Scenario 3: Risk Manager Price Bounds', () => {
    it('should NOT place orders when price is below 0.15', async () => {
      // Price that would result in bid < 0.15
      // Mid = 0.10, bid = 0.10 - 0.02 = 0.08 (too low)
      mockMarketFeed.emitBestBidAsk(ASSET_ID, '0.09', '0.11');
      await flushPromises();

      expect(mockClient.getOrders()).toHaveLength(0);
    });

    it('should NOT place orders when price is above 0.87', async () => {
      // Price that would result in ask > 0.87
      // Mid = 0.90, ask = 0.90 + 0.02 = 0.92 (too high)
      mockMarketFeed.emitBestBidAsk(ASSET_ID, '0.89', '0.91');
      await flushPromises();

      expect(mockClient.getOrders()).toHaveLength(0);
    });

    it('should place orders when price is within valid range', async () => {
      // Mid = 0.50, bid = 0.48, ask = 0.52 (all valid)
      mockMarketFeed.emitBestBidAsk(ASSET_ID, '0.49', '0.51');
      await flushPromises();

      expect(mockClient.getOrders()).toHaveLength(2);
    });

    it('should place orders at boundary prices', async () => {
      // Test at lower boundary: mid = 0.17, bid = 0.15, ask = 0.19
      mockMarketFeed.emitBestBidAsk(ASSET_ID, '0.16', '0.18');
      await flushPromises();

      expect(mockClient.getOrders()).toHaveLength(2);
      const orders = mockClient.getOrders();
      expect(orders.find((o) => o.side === Side.BUY)!.price).toBeCloseTo(0.15, 2);
    });
  });

  describe('Scenario 4: Multiple Price Updates Without Fills', () => {
    it('should NOT send duplicate orders on subsequent price updates when orders exist but unfilled', async () => {
      // First price update - orders placed
      mockMarketFeed.emitBestBidAsk(ASSET_ID, '0.53', '0.55');
      await flushPromises();

      const initialOrders = mockClient.getOrders();
      expect(initialOrders).toHaveLength(2);

      // Simulate PLACEMENT events
      mockUserFeed.emitOrderPlacement(initialOrders[0].id, 'BUY', QUOTE_SIZE);
      mockUserFeed.emitOrderPlacement(initialOrders[1].id, 'SELL', QUOTE_SIZE);

      // Second price update - should NOT place more orders
      mockClient.reset();
      mockMarketFeed.emitBestBidAsk(ASSET_ID, '0.54', '0.56');
      await flushPromises();

      // No new orders, no cancels
      expect(mockClient.getOrders()).toHaveLength(0);
      expect(mockClient.cancelAllCalls).toBe(0);
    });
  });

  describe('Scenario 5: Partial Fill Handling', () => {
    it('should trigger liquidation flow even with partial fill', async () => {
      // Initial orders
      mockMarketFeed.emitBestBidAsk(ASSET_ID, '0.53', '0.55');
      await flushPromises();

      const initialOrders = mockClient.getOrders();
      const buyOrderId = initialOrders.find((o) => o.side === Side.BUY)!.id;
      const sellOrderId = initialOrders.find((o) => o.side === Side.SELL)!.id;

      mockUserFeed.emitOrderPlacement(buyOrderId, 'BUY', QUOTE_SIZE);
      mockUserFeed.emitOrderPlacement(sellOrderId, 'SELL', QUOTE_SIZE);

      // Partial fill (only 1 of 5)
      mockUserFeed.emitOrderUpdate(buyOrderId, 'BUY', QUOTE_SIZE, 1);

      // New price - should trigger liquidation
      mockClient.reset();
      mockMarketFeed.emitBestBidAsk(ASSET_ID, '0.55', '0.57');
      await flushPromises();

      expect(mockClient.cancelAllCalls).toBe(1);
      expect(mockClient.getOrders()).toHaveLength(1);
      expect(mockClient.getOrders()[0].side).toBe(Side.SELL);
    });
  });

  describe('End-to-End Scenario: Full Lifecycle', () => {
    it('should handle complete market making lifecycle', async () => {
      // === Phase 1: Initial order placement ===
      mockMarketFeed.emitBestBidAsk(ASSET_ID, '0.53', '0.55');
      await flushPromises();

      let orders = mockClient.getOrders();
      expect(orders).toHaveLength(2);
      const buyOrderId = orders.find((o) => o.side === Side.BUY)!.id;
      const sellOrderId = orders.find((o) => o.side === Side.SELL)!.id;

      // Exchange confirms order placements
      mockUserFeed.emitOrderPlacement(buyOrderId, 'BUY', QUOTE_SIZE);
      mockUserFeed.emitOrderPlacement(sellOrderId, 'SELL', QUOTE_SIZE);

      // === Phase 2: Price moves, no fills yet ===
      mockClient.reset();
      mockMarketFeed.emitBestBidAsk(ASSET_ID, '0.54', '0.56');
      await flushPromises();

      // Should do nothing (orders exist, no fills)
      expect(mockClient.getOrders()).toHaveLength(0);
      expect(mockClient.cancelAllCalls).toBe(0);

      // === Phase 3: BUY order gets filled ===
      mockUserFeed.emitOrderUpdate(buyOrderId, 'BUY', QUOTE_SIZE, QUOTE_SIZE);

      // === Phase 4: New price triggers liquidation ===
      mockClient.reset();
      mockMarketFeed.emitBestBidAsk(ASSET_ID, '0.56', '0.58');
      await flushPromises();

      // Should have cancelled and placed SELL liquidation order
      expect(mockClient.cancelAllCalls).toBe(1);
      orders = mockClient.getOrders();
      expect(orders).toHaveLength(1);
      expect(orders[0].side).toBe(Side.SELL);

      // === Phase 5: Simulate exchange confirming cancel ===
      mockUserFeed.emitOrderCancellation(sellOrderId, 'SELL', QUOTE_SIZE);

      // Position tracker should now only have the filled BUY + new SELL
      const trackedOrders = positionTracker.getOrders();
      expect(trackedOrders[sellOrderId]).toBeUndefined();
      expect(trackedOrders[buyOrderId]).toBeDefined();
    });
  });
});
