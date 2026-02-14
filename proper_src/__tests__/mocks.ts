/**
 * Mock infrastructure for testing the market making bot.
 * Provides mocks for WebSocket feeds, CLOB client, and event helpers.
 */

import { EventEmitter } from 'events';
import { Side, OrderType } from '@polymarket/clob-client';

// ============================================================================
// Type Definitions
// ============================================================================

export interface MockOrder {
  id: string;
  tokenID: string;
  price: number;
  size: number;
  side: Side;
  size_matched: number;
  type: 'PLACEMENT' | 'UPDATE' | 'CANCELLATION';
}

export interface TargetQuote {
  assetId: string;
  targetBidPrice: number;
  targetAskPrice: number;
  targetSize: number;
  timestamp: number;
}

export interface BestBidAskEvent {
  event_type: 'best_bid_ask';
  asset_id: string;
  best_bid: string;
  best_ask: string;
}

export interface OrderEvent {
  event_type: 'order';
  id: string;
  type: 'PLACEMENT' | 'UPDATE' | 'CANCELLATION';
  side: 'BUY' | 'SELL';
  size: number;
  size_matched: number;
}

// ============================================================================
// Mock CLOB Client
// ============================================================================

export class MockClobClient {
  public orders: MockOrder[] = [];
  public cancelAllCalls: number = 0;
  private orderIdCounter = 0;

  async createAndPostOrder(
    params: { tokenID: string; price: number; size: number; side: Side },
    options: { tickSize: string; negRisk: boolean },
    orderType: OrderType
  ): Promise<{ orderID: string; success: boolean }> {
    const orderId = `mock-order-${++this.orderIdCounter}`;
    this.orders.push({
      id: orderId,
      tokenID: params.tokenID,
      price: params.price,
      size: params.size,
      side: params.side,
      size_matched: 0,
      type: 'PLACEMENT',
    });
    return { orderID: orderId, success: true };
  }

  async cancelAll(): Promise<void> {
    this.cancelAllCalls++;
    this.orders = [];
  }

  // Helper methods for testing
  getOrders(): MockOrder[] {
    return [...this.orders];
  }

  reset(): void {
    this.orders = [];
    this.cancelAllCalls = 0;
    this.orderIdCounter = 0;
  }
}

// ============================================================================
// Mock Market Feed Handler
// ============================================================================

export class MockMarketFeedHandler extends EventEmitter {
  private callbacks: Record<string, ((msg: any) => void)[]> = {};

  addListener(event: string, cb: (msg: any) => void): this {
    if (!this.callbacks[event]) {
      this.callbacks[event] = [];
    }
    this.callbacks[event].push(cb);
    return this;
  }

  removeListener(event: string, cb: (msg: any) => void): this {
    if (this.callbacks[event]) {
      this.callbacks[event] = this.callbacks[event].filter((fn) => fn !== cb);
    }
    return this;
  }

  // Helper to emit events for testing
  emitBestBidAsk(assetId: string, bestBid: string, bestAsk: string): void {
    const event: BestBidAskEvent = {
      event_type: 'best_bid_ask',
      asset_id: assetId,
      best_bid: bestBid,
      best_ask: bestAsk,
    };
    if (this.callbacks['best_bid_ask']) {
      this.callbacks['best_bid_ask'].forEach((cb) => cb(event));
    }
  }

  connect(assetIds: string[]): void {
    // No-op for testing
  }

  disconnect(): void {
    // No-op for testing
  }
}

// ============================================================================
// Mock User Order Feed
// ============================================================================

export class MockUserOrderFeed extends EventEmitter {
  private callbacks: Record<string, ((msg: any) => void)[]> = {};

  constructor(auth?: any) {
    super();
  }

  addListener(event: string, cb: (msg: any) => void): this {
    if (!this.callbacks[event]) {
      this.callbacks[event] = [];
    }
    this.callbacks[event].push(cb);
    return this;
  }

  removeListener(event: string, cb: (msg: any) => void): this {
    if (this.callbacks[event]) {
      this.callbacks[event] = this.callbacks[event].filter((fn) => fn !== cb);
    }
    return this;
  }

  // Helper to emit order events for testing
  emitOrderPlacement(id: string, side: 'BUY' | 'SELL', size: number): void {
    const event: OrderEvent = {
      event_type: 'order',
      id,
      type: 'PLACEMENT',
      side,
      size,
      size_matched: 0,
    };
    if (this.callbacks['order']) {
      this.callbacks['order'].forEach((cb) => cb(event));
    }
  }

  emitOrderUpdate(id: string, side: 'BUY' | 'SELL', size: number, sizeMatched: number): void {
    const event: OrderEvent = {
      event_type: 'order',
      id,
      type: 'UPDATE',
      side,
      size,
      size_matched: sizeMatched,
    };
    if (this.callbacks['order']) {
      this.callbacks['order'].forEach((cb) => cb(event));
    }
  }

  emitOrderCancellation(id: string, side: 'BUY' | 'SELL', size: number): void {
    const event: OrderEvent = {
      event_type: 'order',
      id,
      type: 'CANCELLATION',
      side,
      size,
      size_matched: 0,
    };
    if (this.callbacks['order']) {
      this.callbacks['order'].forEach((cb) => cb(event));
    }
  }

  connect(assetIds: string[]): void {
    // No-op for testing
  }

  disconnect(): void {
    // No-op for testing
  }
}

// ============================================================================
// Test Helpers
// ============================================================================

export function createBestBidAskEvent(
  assetId: string,
  midPrice: number,
  spread: number = 0.01
): BestBidAskEvent {
  const halfSpread = spread / 2;
  return {
    event_type: 'best_bid_ask',
    asset_id: assetId,
    best_bid: (midPrice - halfSpread).toFixed(4),
    best_ask: (midPrice + halfSpread).toFixed(4),
  };
}

export function createTargetQuote(
  assetId: string,
  bidPrice: number,
  askPrice: number,
  size: number = 5
): TargetQuote {
  return {
    assetId,
    targetBidPrice: bidPrice,
    targetAskPrice: askPrice,
    targetSize: size,
    timestamp: Date.now(),
  };
}

/**
 * Wait for async operations to settle.
 * Useful after emitting events that trigger async handlers.
 */
export async function flushPromises(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}
