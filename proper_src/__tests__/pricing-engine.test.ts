/**
 * Unit tests for PricingEngine
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EventEmitter } from 'events';
import { PricingEngine } from '..';

// Manually recreate PricingEngine for testing (avoiding import issues with main file)
// class PricingEngine extends EventEmitter {
//   private spread: number;
//   private quoteSize: number;
//   private tickSize: number;

//   static targetQuoteEventName = 'target-quote';

//   constructor(spread: number = 0.01, quoteSize: number = 5, tickSize: string) {
//     super();
//     this.spread = spread;
//     this.quoteSize = quoteSize;
//     this.tickSize = parseFloat(tickSize);
//   }

//   onBestBidAsk(event: any): void {
//     const bestBid = parseFloat(event.best_bid);
//     const bestAsk = parseFloat(event.best_ask);
//     const midPrice = (bestBid + bestAsk) / 2;
//     const tickMidPrice = Math.round(midPrice / this.tickSize) * this.tickSize;

//     const targetBidPrice = Math.max(0.01, tickMidPrice - this.spread);
//     const targetAskPrice = Math.min(0.99, tickMidPrice + this.spread);

//     const targetQuote = {
//       assetId: event.asset_id,
//       targetBidPrice,
//       targetAskPrice,
//       targetSize: this.quoteSize,
//       timestamp: Date.now(),
//     };

//     this.emit(PricingEngine.targetQuoteEventName, targetQuote);
//   }
// }

describe('PricingEngine', () => {
  let pricingEngine: PricingEngine;

  beforeEach(() => {
    pricingEngine = new PricingEngine(0.02, 5, '0.01');
  });

  describe('mid price calculation', () => {
    it('should calculate mid price from best bid and ask', () => {
      const quoteHandler = vi.fn();
      pricingEngine.on(PricingEngine.targetQuoteEventName, quoteHandler);

      pricingEngine.onBestBidAsk({
        asset_id: 'test-asset',
        best_bid: '0.53',
        best_ask: '0.55',
      });

      expect(quoteHandler).toHaveBeenCalledTimes(1);
      const quote = quoteHandler.mock.calls[0][0];

      // Mid price is (0.53 + 0.55) / 2 = 0.54
      // With 0.02 spread: bid = 0.54 - 0.02 = 0.52, ask = 0.54 + 0.02 = 0.56
      expect(quote.targetBidPrice).toBeCloseTo(0.52, 2);
      expect(quote.targetAskPrice).toBeCloseTo(0.56, 2);
    });

    it('should handle asymmetric bid/ask spreads', () => {
      const quoteHandler = vi.fn();
      pricingEngine.on(PricingEngine.targetQuoteEventName, quoteHandler);

      pricingEngine.onBestBidAsk({
        asset_id: 'test-asset',
        best_bid: '0.50',
        best_ask: '0.60',
      });

      const quote = quoteHandler.mock.calls[0][0];
      // Mid = 0.55, with spread: bid = 0.53, ask = 0.57
      expect(quote.targetBidPrice).toBeCloseTo(0.53, 2);
      expect(quote.targetAskPrice).toBeCloseTo(0.57, 2);
    });
  });

  describe('tick size rounding', () => {
    it('should round mid price to tick size', () => {
      // Use a larger tick size to see rounding effect
      const engine = new PricingEngine(0.02, 5, '0.05');
      const quoteHandler = vi.fn();
      engine.on(PricingEngine.targetQuoteEventName, quoteHandler);

      engine.onBestBidAsk({
        asset_id: 'test-asset',
        best_bid: '0.532',
        best_ask: '0.548',
      });

      const quote = quoteHandler.mock.calls[0][0];
      // Mid = 0.54, rounded to tick 0.05 = 0.55
      // Bid = 0.55 - 0.02 = 0.53, Ask = 0.55 + 0.02 = 0.57
      expect(quote.targetBidPrice).toBeCloseTo(0.53, 2);
      expect(quote.targetAskPrice).toBeCloseTo(0.57, 2);
    });
  });

  describe('price boundary clamping', () => {
    it('should clamp bid price to minimum 0.01', () => {
      const engine = new PricingEngine(0.05, 5, '0.01');
      const quoteHandler = vi.fn();
      engine.on(PricingEngine.targetQuoteEventName, quoteHandler);

      engine.onBestBidAsk({
        asset_id: 'test-asset',
        best_bid: '0.02',
        best_ask: '0.04',
      });

      const quote = quoteHandler.mock.calls[0][0];
      // Mid = 0.03, bid would be 0.03 - 0.05 = -0.02, clamped to 0.01
      expect(quote.targetBidPrice).toBe(0.01);
    });

    it('should clamp ask price to maximum 0.99', () => {
      const engine = new PricingEngine(0.05, 5, '0.01');
      const quoteHandler = vi.fn();
      engine.on(PricingEngine.targetQuoteEventName, quoteHandler);

      engine.onBestBidAsk({
        asset_id: 'test-asset',
        best_bid: '0.96',
        best_ask: '0.98',
      });

      const quote = quoteHandler.mock.calls[0][0];
      // Mid = 0.97, ask would be 0.97 + 0.05 = 1.02, clamped to 0.99
      expect(quote.targetAskPrice).toBe(0.99);
    });
  });

  describe('quote properties', () => {
    it('should include asset ID in quote', () => {
      const quoteHandler = vi.fn();
      pricingEngine.on(PricingEngine.targetQuoteEventName, quoteHandler);

      pricingEngine.onBestBidAsk({
        asset_id: 'unique-asset-123',
        best_bid: '0.50',
        best_ask: '0.52',
      });

      const quote = quoteHandler.mock.calls[0][0];
      expect(quote.assetId).toBe('unique-asset-123');
    });

    it('should include target size in quote', () => {
      const engine = new PricingEngine(0.02, 10, '0.01');
      const quoteHandler = vi.fn();
      engine.on(PricingEngine.targetQuoteEventName, quoteHandler);

      engine.onBestBidAsk({
        asset_id: 'test-asset',
        best_bid: '0.50',
        best_ask: '0.52',
      });

      const quote = quoteHandler.mock.calls[0][0];
      expect(quote.targetSize).toBe(10);
    });

    it('should include timestamp in quote', () => {
      const quoteHandler = vi.fn();
      pricingEngine.on(PricingEngine.targetQuoteEventName, quoteHandler);

      const before = Date.now();
      pricingEngine.onBestBidAsk({
        asset_id: 'test-asset',
        best_bid: '0.50',
        best_ask: '0.52',
      });
      const after = Date.now();

      const quote = quoteHandler.mock.calls[0][0];
      expect(quote.timestamp).toBeGreaterThanOrEqual(before);
      expect(quote.timestamp).toBeLessThanOrEqual(after);
    });
  });
});
