/**
 * Unit tests for PositionTracker
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { EventEmitter } from 'events';
import { MockUserOrderFeed } from './mocks.js';
import { PositionTracker } from '../index.js';


describe('PositionTracker', () => {
  let positionTracker: PositionTracker;
  let mockUserFeed: MockUserOrderFeed;

  beforeEach(() => {
    positionTracker = new PositionTracker();
    mockUserFeed = new MockUserOrderFeed();
    positionTracker.subscribeToUserOrders(mockUserFeed as any);
  });

  describe('order PLACEMENT tracking', () => {
    it('should track a new BUY order placement', () => {
      mockUserFeed.emitOrderPlacement('order-1', 'BUY', 5);

      const orders = positionTracker.getOrders();
      expect(orders['order-1']).toBeDefined();
      expect(orders['order-1'].side).toBe('BUY');
      expect(orders['order-1'].size).toBe(5);
      expect(positionTracker.longPositions).toBe(5);
    });

    it('should track a new SELL order placement', () => {
      mockUserFeed.emitOrderPlacement('order-1', 'SELL', 10);

      const orders = positionTracker.getOrders();
      expect(orders['order-1']).toBeDefined();
      expect(orders['order-1'].side).toBe('SELL');
      expect(orders['order-1'].size).toBe(10);
      expect(positionTracker.shortPositions).toBe(10);
    });

    it('should track multiple order placements', () => {
      mockUserFeed.emitOrderPlacement('order-1', 'BUY', 5);
      mockUserFeed.emitOrderPlacement('order-2', 'SELL', 5);

      const orders = positionTracker.getOrders();
      expect(Object.keys(orders)).toHaveLength(2);
      expect(orders['order-1'].side).toBe('BUY');
      expect(orders['order-2'].side).toBe('SELL');
      expect(positionTracker.longPositions).toBe(5);
      expect(positionTracker.shortPositions).toBe(5);
    });

    it('should accumulate long positions from multiple BUY orders', () => {
      mockUserFeed.emitOrderPlacement('order-1', 'BUY', 5);
      mockUserFeed.emitOrderPlacement('order-2', 'BUY', 3);

      expect(positionTracker.longPositions).toBe(8);
    });
  });

  describe('order UPDATE tracking', () => {
    it('should update order with fill information', () => {
      mockUserFeed.emitOrderPlacement('order-1', 'BUY', 5);
      mockUserFeed.emitOrderUpdate('order-1', 'BUY', 5, 2);

      const orders = positionTracker.getOrders();
      expect(orders['order-1'].size_matched).toBe(2);
    });

    it('should track cumulative fills via updates', () => {
      mockUserFeed.emitOrderPlacement('order-1', 'BUY', 5);
      mockUserFeed.emitOrderUpdate('order-1', 'BUY', 5, 2);
      mockUserFeed.emitOrderUpdate('order-1', 'BUY', 5, 5); // Fully filled

      const orders = positionTracker.getOrders();
      expect(orders['order-1'].size_matched).toBe(5);
    });

    it('should update order even if it was not previously tracked (edge case)', () => {
      // This simulates receiving an update without prior placement
      mockUserFeed.emitOrderUpdate('order-unknown', 'BUY', 5, 3);

      const orders = positionTracker.getOrders();
      expect(orders['order-unknown']).toBeDefined();
      expect(orders['order-unknown'].size_matched).toBe(3);
    });
  });

  describe('order CANCELLATION cleanup', () => {
    it('should remove order on cancellation', () => {
      mockUserFeed.emitOrderPlacement('order-1', 'BUY', 5);
      expect(positionTracker.getOrders()['order-1']).toBeDefined();

      mockUserFeed.emitOrderCancellation('order-1', 'BUY', 5);
      expect(positionTracker.getOrders()['order-1']).toBeUndefined();
    });

    it('should handle cancellation of non-existent order gracefully', () => {
      // Should not throw
      mockUserFeed.emitOrderCancellation('order-nonexistent', 'BUY', 5);
      expect(positionTracker.getOrders()['order-nonexistent']).toBeUndefined();
    });

    it('should only remove the cancelled order, not others', () => {
      mockUserFeed.emitOrderPlacement('order-1', 'BUY', 5);
      mockUserFeed.emitOrderPlacement('order-2', 'SELL', 5);

      mockUserFeed.emitOrderCancellation('order-1', 'BUY', 5);

      const orders = positionTracker.getOrders();
      expect(orders['order-1']).toBeUndefined();
      expect(orders['order-2']).toBeDefined();
    });
  });

  describe('getOrders()', () => {
    it('should return empty object when no orders', () => {
      expect(positionTracker.getOrders()).toEqual({});
    });

    it('should return all current orders', () => {
      mockUserFeed.emitOrderPlacement('order-1', 'BUY', 5);
      mockUserFeed.emitOrderPlacement('order-2', 'SELL', 3);

      const orders = positionTracker.getOrders();
      expect(Object.keys(orders)).toHaveLength(2);
      expect(orders['order-1'].size).toBe(5);
      expect(orders['order-2'].size).toBe(3);
      expect(orders['order-1'].size_matched).toBe(0);
      expect(orders['order-2'].size_matched).toBe(0);
    });
  });
});
