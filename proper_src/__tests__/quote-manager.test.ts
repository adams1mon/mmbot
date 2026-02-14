/**
 * Unit tests for QuoteManager
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { EventEmitter } from 'events';
import { Side, OrderType } from '@polymarket/clob-client';
import { MockClobClient, flushPromises } from './mocks.js';
import { PositionTracker } from '..';
import { RiskManager } from '..';
import { QuoteManager } from '..';


describe('QuoteManager', () => {
  let positionTracker: PositionTracker;
  let mockClient: MockClobClient;
  let riskManager: RiskManager;
  let quoteManager: QuoteManager;

  const targetQuote = {
    assetId: 'test-asset-123',
    targetBidPrice: 0.52,
    targetAskPrice: 0.56,
    targetSize: 5,
    timestamp: Date.now(),
  };

  beforeEach(() => {
    positionTracker = new PositionTracker();
    mockClient = new MockClobClient();
    riskManager = new RiskManager(positionTracker);
    riskManager.canTrade = vi.fn().mockReturnValue(true);
    quoteManager = new QuoteManager(positionTracker, mockClient as any, riskManager, '0.01', false);
  });

  describe('initial order placement', () => {
    it('should send BUY and SELL orders when no orders exist', async () => {
      await quoteManager.onTargetQuote(targetQuote);

      const orders = mockClient.getOrders();
      expect(orders).toHaveLength(2);

      const buyOrder = orders.find((o) => o.side === Side.BUY);
      const sellOrder = orders.find((o) => o.side === Side.SELL);

      expect(buyOrder).toBeDefined();
      expect(buyOrder!.price).toBe(0.52);
      expect(buyOrder!.size).toBe(5);

      expect(sellOrder).toBeDefined();
      expect(sellOrder!.price).toBe(0.56);
      expect(sellOrder!.size).toBe(5);
    });

    it('should use correct asset ID', async () => {
      await quoteManager.onTargetQuote(targetQuote);

      const orders = mockClient.getOrders();
      expect(orders[0].tokenID).toBe('test-asset-123');
      expect(orders[1].tokenID).toBe('test-asset-123');
    });
  });

  describe('risk manager blocking', () => {
    it('should NOT send orders when risk manager blocks and no orders are filled', async () => {
      riskManager.canTrade = vi.fn().mockReturnValue(false);

      await quoteManager.onTargetQuote(targetQuote);

      expect(mockClient.getOrders()).toHaveLength(0);
    });

    it('should send orders when risk manager allows', async () => {
      riskManager.canTrade = vi.fn().mockReturnValue(true);

      await quoteManager.onTargetQuote(targetQuote);

      expect(mockClient.getOrders()).toHaveLength(2);
    });
  });

  describe('filled order handling (liquidation)', () => {
    it('should cancel all and send SELL order for liquidation after filled BUY', async () => {
      positionTracker.orders = {
        'order-1': { id: 'order-1', side: 'BUY', size: 5, size_matched: 5 },
      };

      await quoteManager.onTargetQuote(targetQuote);

      expect(mockClient.cancelAllCalls).toBe(1);
      const orders = mockClient.getOrders();
      expect(orders).toHaveLength(1);
      expect(orders[0].side).toBe(Side.SELL);
      expect(orders[0].price).toBe(targetQuote.targetAskPrice);
    });

    it('should cancel all and send BUY order for liquidation after filled SELL', async () => {
      positionTracker.orders = {
        'order-2': { id: 'order-2', side: 'SELL', size: 5, size_matched: 5 },
      };

      await quoteManager.onTargetQuote(targetQuote);

      expect(mockClient.cancelAllCalls).toBe(1);
      const orders = mockClient.getOrders();
      expect(orders).toHaveLength(1);
      expect(orders[0].side).toBe(Side.BUY);
      expect(orders[0].price).toBe(targetQuote.targetBidPrice);
    });

    // this prioritizes liquidation
    it('should cancel all and send SELL order for liquidation after filled BUY even if RiskManager blocks', async () => {
      positionTracker.orders = {
        'order-1': { id: 'order-1', side: 'BUY', size: 5, size_matched: 5 },
      };
      riskManager.canTrade = vi.fn().mockReturnValue(false);

      await quoteManager.onTargetQuote(targetQuote);

      expect(mockClient.cancelAllCalls).toBe(1);
      const orders = mockClient.getOrders();
      expect(orders).toHaveLength(1);
      expect(orders[0].side).toBe(Side.SELL);
      expect(orders[0].price).toBe(targetQuote.targetAskPrice);
    });
  });

  describe('dry run mode', () => {
    it('should NOT send orders in dry run mode', async () => {
      const dryRunQuoteManager = new QuoteManager(
        positionTracker,
        mockClient as any,
        riskManager,
        '0.01',
        true // dryRun = true
      );

      await dryRunQuoteManager.onTargetQuote(targetQuote);

      expect(mockClient.getOrders()).toHaveLength(0);
    });

    it('should still call cancelAll in dry run mode when handling fills', async () => {
      const dryRunQuoteManager = new QuoteManager(
        positionTracker,
        mockClient as any,
        riskManager,
        '0.01',
        true
      );

      positionTracker.orders = {
        'order-1': { id: 'order-1', side: 'BUY', size: 5, size_matched: 5 },
      };

      await dryRunQuoteManager.onTargetQuote(targetQuote);

      expect(mockClient.cancelAllCalls).toBe(1);
      expect(mockClient.getOrders()).toHaveLength(0); // No new orders in dry run
    });
  });

  describe('orders exist but none filled', () => {
    it('should cancel all orders and send new orders when orders exist but unfilled', async () => {
      positionTracker.orders = {
        'order-1': { id: 'order-1', side: 'BUY', size: 5, size_matched: 0 },
        'order-2': { id: 'order-2', side: 'SELL', size: 5, size_matched: 0 },
      };

      await quoteManager.onTargetQuote(targetQuote);

      const orders = mockClient.getOrders();
      expect(mockClient.cancelAllCalls).toBe(1);
      expect(orders).toHaveLength(2);
      expect(orders[0].side).toBe(Side.BUY);
      expect(orders[0].price).toBe(targetQuote.targetBidPrice);
      expect(orders[0].size).toBe(targetQuote.targetSize);
      expect(orders[1].side).toBe(Side.SELL);
      expect(orders[1].price).toBe(targetQuote.targetAskPrice);
      expect(orders[1].size).toBe(targetQuote.targetSize);
    });
  });
});
