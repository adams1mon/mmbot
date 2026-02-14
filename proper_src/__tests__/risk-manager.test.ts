/**
 * Unit tests for RiskManager
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { PositionTracker, RiskManager } from '..';

describe('RiskManager', () => {
  let positionTracker: PositionTracker;
  let riskManager: RiskManager;

  beforeEach(() => {
    positionTracker = new PositionTracker();
    riskManager = new RiskManager(positionTracker);
  });

  describe('canTrade with no orders', () => {
    it('should return true when no orders exist and prices are in range', () => {
      const priceEvent = {
        targetBidPrice: 0.50,
        targetAskPrice: 0.54,
      };

      expect(riskManager.canTrade(priceEvent)).toBe(true);
    });
  });

  describe('canTrade with filled orders', () => {
    it('should return false when there is a filled order', () => {
      positionTracker.orders = {
        'order-1': {
          id: 'order-1',
          side: 'BUY',
          size: 5,
          size_matched: 2, // Partially filled
        },
      };

      const priceEvent = {
        targetBidPrice: 0.50,
        targetAskPrice: 0.54,
      };

      expect(riskManager.canTrade(priceEvent)).toBe(false);
    });

    it('should return false when there are multiple filled orders', () => {
      positionTracker.orders = {
        'order-1': {
          id: 'order-1',
          side: 'BUY',
          size: 5,
          size_matched: 5, // Fully filled
        },
        'order-2': {
          id: 'order-2',
          side: 'SELL',
          size: 5,
          size_matched: 3, // Partially filled
        },
      };

      const priceEvent = {
        targetBidPrice: 0.50,
        targetAskPrice: 0.54,
      };

      expect(riskManager.canTrade(priceEvent)).toBe(false);
    });

    it('should return true when orders exist but none are filled', () => {
      positionTracker.orders = {
        'order-1': {
          id: 'order-1',
          side: 'BUY',
          size: 5,
          size_matched: 0, // Not filled
        },
        'order-2': {
          id: 'order-2',
          side: 'SELL',
          size: 5,
          size_matched: 0, // Not filled
        },
      };

      const priceEvent = {
        targetBidPrice: 0.50,
        targetAskPrice: 0.54,
      };

      expect(riskManager.canTrade(priceEvent)).toBe(true);
    });
  });

  describe('canTrade with out-of-bounds prices', () => {
    it('should return false when bid price is too low (< 0.15)', () => {
      const priceEvent = {
        targetBidPrice: 0.10,
        targetAskPrice: 0.20,
      };

      expect(riskManager.canTrade(priceEvent)).toBe(false);
    });

    it('should return false when bid price is too high (> 0.87)', () => {
      const priceEvent = {
        targetBidPrice: 0.90,
        targetAskPrice: 0.95,
      };

      expect(riskManager.canTrade(priceEvent)).toBe(false);
    });

    it('should return false when ask price is too low (< 0.15)', () => {
      const priceEvent = {
        targetBidPrice: 0.05,
        targetAskPrice: 0.10,
      };

      expect(riskManager.canTrade(priceEvent)).toBe(false);
    });

    it('should return false when ask price is too high (> 0.87)', () => {
      const priceEvent = {
        targetBidPrice: 0.85,
        targetAskPrice: 0.90,
      };

      expect(riskManager.canTrade(priceEvent)).toBe(false);
    });

    it('should return false even with valid prices if there is a filled order', () => {
      positionTracker.orders = {
        'order-1': {
          id: 'order-1',
          side: 'BUY',
          size: 5,
          size_matched: 1,
        },
      };

      const priceEvent = {
        targetBidPrice: 0.50, // Valid
        targetAskPrice: 0.54, // Valid
      };

      expect(riskManager.canTrade(priceEvent)).toBe(false);
    });
  });

  describe('edge cases', () => {
    it('should handle size_matched of exactly 0', () => {
      positionTracker.orders = {
        'order-1': {
          id: 'order-1',
          side: 'BUY',
          size: 5,
          size_matched: 0,
        },
      };

      const priceEvent = {
        targetBidPrice: 0.50,
        targetAskPrice: 0.54,
      };

      expect(riskManager.canTrade(priceEvent)).toBe(true);
    });

    it('should handle prices exactly at boundaries', () => {
      // Exactly at low boundary
      expect(riskManager.canTrade({ targetBidPrice: 0.15, targetAskPrice: 0.20 })).toBe(true);
      // Exactly at high boundary
      expect(riskManager.canTrade({ targetBidPrice: 0.82, targetAskPrice: 0.87 })).toBe(true);
      // Just below low
      expect(riskManager.canTrade({ targetBidPrice: 0.149, targetAskPrice: 0.20 })).toBe(false);
      // Just above high
      expect(riskManager.canTrade({ targetBidPrice: 0.82, targetAskPrice: 0.871 })).toBe(false);
    });
  });
});
