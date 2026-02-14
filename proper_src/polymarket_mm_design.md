# Polymarket Market Making System - Design Document

**Version:** 1.0  
**Date:** February 1, 2026  
**Target Markets:** 15-minute cryptocurrency price prediction markets (extensible to other markets)

---

## Executive Summary

This document describes the architecture for an automated market making system on Polymarket. The system provides liquidity to prediction markets by continuously quoting bid and ask prices, managing inventory risk, and executing trades through Polymarket's Central Limit Order Book (CLOB).

The architecture uses an event-driven design with clear separation of concerns across six core components: Market Data Handler, Position Tracker, Pricing Engine, Quote Manager, Risk Manager, and Order Executor.

**Key Design Principles:**
- Event-driven architecture for low latency
- Clear separation between pricing logic and order execution
- Comprehensive risk management with both soft limits (pricing adjustments) and hard limits (order rejection)
- Stateful reconciliation to handle Polymarket's asynchronous order confirmation flow
- Extensible design supporting multiple market types

---

## Table of Contents

1. [System Overview](#system-overview)
2. [Architecture](#architecture)
3. [Component Specifications](#component-specifications)
4. [Data Flow](#data-flow)
5. [Event Definitions](#event-definitions)
6. [Configuration](#configuration)
7. [Operational Considerations](#operational-considerations)
8. [Implementation Notes](#implementation-notes)

---

## System Overview

### What is Market Making?

Market making is a trading strategy where the system continuously quotes both buy (bid) and sell (ask) prices, profiting from the spread between them. The market maker provides liquidity to the market and earns the bid-ask spread as compensation for taking on inventory risk.

### Core Responsibilities

1. **Discover active markets** matching our trading criteria
2. **Monitor market data** (prices, order book depth, trades)
3. **Calculate target quotes** based on fair value, inventory position, and risk parameters
4. **Manage orders** to maintain desired market presence
5. **Track positions and orders** across asynchronous order lifecycle
6. **Enforce risk limits** to prevent excessive losses

### Target Markets

Primary focus: **15-minute cryptocurrency price prediction markets** on Polymarket

Example market: "Will ETH price be higher than $3,500 in 15 minutes?"
- Two outcomes: YES and NO tokens
- Binary outcomes that sum to $1 at settlement
- Short duration (15 minutes) requires active position management
- High adverse selection risk near expiry

The system architecture is designed to be extensible to other Polymarket market types with minimal modifications.

---

## Architecture

### High-Level Architecture Diagram

```
                    External Data Sources
                            │
                            ▼
    ┌──────────────────────────────────────────────────┐
    │         Polymarket WebSocket Feeds               │
    │  - Market Price Updates (CLOB orderbook)         │
    │  - User Order Updates (fills, confirmations)     │
    └───────────────┬──────────────────┬───────────────┘
                    │                  │
                    ▼                  ▼
         ┌──────────────────┐  ┌──────────────────┐
         │ MarketDataHandler│  │ PositionTracker  │
         └────────┬─────────┘  └────────┬─────────┘
                  │                     │
                  │ (PUSH)              │ (PUSH)
                  │                     │
                  ▼                     ▼
         ┌──────────────────────────────────────┐
         │         Pricing Engine               │
         │  - Calculate fair value              │
         │  - Apply inventory skew              │
         │  - Determine target quotes           │
         └──────────────┬───────────────────────┘
                        │
                        │ (PUSH target quotes)
                        ▼
         ┌──────────────────────────────────────┐
         │         Quote Manager                │
         │  - Reconcile current vs target       │
         │  - Decide order actions              │
         │  - Handle order lifecycle            │
         └──┬────────────────────────────────┬──┘
            │                                │
            │ (PULL check)                   │ (PUSH command)
            ▼                                ▼
    ┌──────────────┐              ┌──────────────────┐
    │ Risk Manager │              │  Order Executor  │
    │  - Validate  │              │  - Send orders   │
    │  - Monitor   │              │  - Cancel orders │
    └──────────────┘              └────────┬─────────┘
                                           │
                                           ▼
                                  Polymarket CLOB API
```

### Communication Patterns

The system uses a hybrid push/pull architecture:

**PUSH (Event-Driven):**
- Market data updates → Pricing Engine
- Position updates → Multiple consumers (Pricing Engine, Quote Manager, Risk Manager)
- Target quotes → Quote Manager
- Order commands → Order Executor

**PULL (Synchronous Queries):**
- Pricing Engine ← Position Tracker (current position state)
- Quote Manager ← Position Tracker (open orders)
- Quote Manager ← Risk Manager (order validation)

This hybrid approach provides:
- Low latency for critical paths (market data, fills)
- Deterministic state queries when needed
- Clear dependency management

---

## Component Specifications

### 1. Market Data Handler

**Purpose:** Normalize and distribute market data from Polymarket to downstream components.

**Responsibilities:**
- Connect to Polymarket market data WebSocket feeds
- Parse and normalize orderbook updates, trade prints, and market metadata
- Maintain current best bid/ask for subscribed markets
- Push market data events to registered subscribers

**Interface:**

```python
class MarketDataHandler:
    def subscribe(callback: Callable[[MarketDataEvent], None]) -> None
        """Register a callback for market data updates"""
    
    async def connect(markets: List[str]) -> None
        """Connect to WebSocket feeds for specified markets"""
    
    async def disconnect() -> None
        """Clean shutdown of WebSocket connections"""
    
    def get_current_orderbook(market_id: str) -> OrderBook
        """Synchronous getter for current orderbook state"""
```

**Key Features:**
- Handles WebSocket reconnection logic
- Deduplicates redundant updates
- Maintains orderbook state for each subscribed market
- Thread-safe subscription management

**Data Sources:**
- Polymarket CLOB WebSocket API for orderbook updates
- Could be extended to include:
  - External price feeds (e.g., CEX prices for crypto markets)
  - Volatility data
  - Volume/liquidity metrics

**Performance Considerations:**
- Updates can arrive at high frequency (>100/second during active trading)
- Must process and forward events with minimal latency (<10ms)
- Should batch updates if processing falls behind

---

### 2. Position Tracker

**Purpose:** Maintain single source of truth for positions and open orders across Polymarket's asynchronous order lifecycle.

**Responsibilities:**
- Track open orders and their states (pending, confirmed, filled, cancelled)
- Track position by outcome for each market
- Handle Polymarket's multi-stage order confirmation (submitted → matched → on-chain)
- Reconcile position from fills and maintain P&L
- Push position update events to subscribers

**Interface:**

```python
class PositionTracker:
    def subscribe(callback: Callable[[PositionUpdateEvent], None]) -> None
        """Register for position/order update events"""
    
    def get_position(market_id: str, outcome: str) -> float
        """Get current position for market outcome"""
    
    def get_open_orders(market_id: str) -> List[Order]
        """Get all open orders for a market"""
    
    def get_pending_orders(market_id: str) -> List[Order]
        """Get orders awaiting confirmation"""
    
    async def connect() -> None
        """Connect to user order update feed"""
```

**State Management:**

The Position Tracker maintains several state maps:

```python
# Open orders indexed by order_id
open_orders: Dict[str, Order]

# Positions by market and outcome
positions: Dict[Tuple[str, str], float]  # (market_id, outcome) -> size

# Pending operations (cancel requests, order submissions)
pending_cancels: Set[str]  # order_ids
pending_orders: Dict[str, Order]  # Awaiting confirmation

# P&L tracking
realized_pnl: float
unrealized_pnl: float
```

**Order Lifecycle Handling:**

Polymarket orders go through multiple states:
1. **Submitted** - Sent to API, awaiting acknowledgment
2. **Pending** - Acknowledged, awaiting on-chain confirmation
3. **Open** - Confirmed on-chain, resting in orderbook
4. **Filled** - Matched with counterparty (can be partial)
5. **Cancelled** - Removed from orderbook

The Position Tracker must handle race conditions:
- Order fills while cancel is in-flight
- Duplicate fill events
- Out-of-order event delivery

**Critical Implementation Detail:**

When Quote Manager requests open orders, it must NOT include orders in `pending_cancels` to avoid double-counting:

```python
def get_open_orders(market_id: str) -> List[Order]:
    return [
        order for order in self.open_orders.values()
        if order.market_id == market_id 
        and order.order_id not in self.pending_cancels
    ]
```

---

### 3. Pricing Engine

**Purpose:** Calculate optimal bid and ask prices based on fair value, inventory position, and risk parameters.

**Responsibilities:**
- Determine fair value for market outcomes
- Calculate base spread based on market conditions
- Apply inventory-based skew to encourage position reduction
- Adjust spreads based on time-to-expiry and volatility
- Output target bid/ask prices and sizes

**Interface:**

```python
class PricingEngine:
    def __init__(position_tracker: PositionTracker, config: PricingConfig)
    
    def subscribe(callback: Callable[[TargetQuoteEvent], None]) -> None
        """Register for target quote updates"""
    
    def on_market_data(event: MarketDataEvent) -> None
        """Process market data update and recalculate quotes"""
    
    def on_position_update(event: PositionUpdateEvent) -> None
        """Recalculate quotes when position changes"""
```

**Pricing Logic:**

The Pricing Engine implements a sophisticated multi-factor pricing model:

#### 3.1 Fair Value Calculation

For binary prediction markets, fair value represents the true probability of the outcome.

For 15-minute crypto price markets:
- Use current market mid-price as baseline: `fair_value = (best_bid + best_ask) / 2`
- Could be enhanced with external reference prices from CEXs
- Could incorporate implied volatility from options markets

#### 3.2 Base Spread Calculation

The base spread compensates for risks:

```
base_half_spread = base_spread_bps + volatility_adjustment + liquidity_adjustment

where:
  base_spread_bps = minimum spread in basis points (e.g., 100 bps = 1%)
  
  volatility_adjustment = volatility * volatility_multiplier
  
  liquidity_adjustment = max(0, min_liquidity_threshold - current_liquidity) * liquidity_penalty
```

For 15-minute markets, volatility can be estimated from:
- Recent price movement in the orderbook
- Historical volatility of the underlying asset
- Implied volatility from adjacent markets

#### 3.3 Inventory Skew

This is the CRITICAL component for risk management. The system skews quotes to encourage trades that reduce inventory exposure.

```
inventory_ratio = current_position / max_position
  # Ranges from -1 (max short) to +1 (max long)

base_skew = inventory_ratio * skew_multiplier
  # skew_multiplier typically 0.01 - 0.03 (1-3 cents)

urgency_factor = calculate_urgency(time_to_expiry)
  # Increase skew as expiry approaches

final_skew = base_skew * urgency_factor
```

**Urgency Factor Calculation:**

For 15-minute markets, urgency increases exponentially:

```
time_remaining_minutes = (expiry_time - current_time) / 60

if time_remaining_minutes > 10:
    urgency_factor = 1.0  # Normal skew
elif time_remaining_minutes > 5:
    urgency_factor = 1.5  # Moderate urgency
elif time_remaining_minutes > 2:
    urgency_factor = 2.0  # High urgency
else:
    urgency_factor = 3.0  # Critical urgency
```

#### 3.4 Final Quote Calculation

Combining all factors:

```
mid_price = market_data.best_bid + market_data.best_ask) / 2

target_bid = mid_price + final_skew - base_half_spread
target_ask = mid_price + final_skew + base_half_spread
```

**Sign convention for skew:**
- When LONG (positive position): `final_skew` is NEGATIVE → lowers both bid and ask
  - Lower bid discourages buying more
  - Lower ask encourages others to buy from us
- When SHORT (negative position): `final_skew` is POSITIVE → raises both bid and ask
  - Higher ask discourages selling more
  - Higher bid encourages others to sell to us

**Example:**

```
Scenario: Long +700 YES tokens (max position = 1000)
Market mid: 0.50
Base half spread: 0.01
Skew multiplier: 0.02
Time remaining: 3 minutes (urgency_factor = 2.0)

Calculation:
  inventory_ratio = 700 / 1000 = 0.7
  base_skew = 0.7 * 0.02 = 0.014
  final_skew = 0.014 * 2.0 = 0.028
  
  target_bid = 0.50 - 0.028 - 0.01 = 0.462
  target_ask = 0.50 - 0.028 + 0.01 = 0.482

Result: 
  Bid @ 0.462 (very low - don't want to buy)
  Ask @ 0.482 (attractive - want to sell)
  
  Spread is 2 cents, but entire quote is shifted down 2.8 cents
  to aggressively reduce long position
```

#### 3.5 Size Calculation

Quote sizes should scale with:
- Available capital
- Market liquidity (don't quote large size in thin markets)
- Inverse of inventory ratio (reduce size as position grows)

```
max_quote_size = base_quote_size * (1 - abs(inventory_ratio))

Examples:
  No position (inventory_ratio = 0): max_quote_size = base_quote_size
  Half max position (inventory_ratio = 0.5): max_quote_size = 0.5 * base_quote_size
  Max position (inventory_ratio = 1.0): max_quote_size = 0
```

**Output:**

The Pricing Engine emits `TargetQuoteEvent` containing:

```python
@dataclass
class TargetQuoteEvent:
    market_id: str
    outcome: str  # "YES" or "NO"
    target_bid_price: float
    target_bid_size: float
    target_ask_price: float
    target_ask_size: float
    fair_value: float  # For logging/analysis
    timestamp: float
```

---

### 4. Quote Manager

**Purpose:** Reconcile current order state with target quotes and execute necessary order actions.

**Responsibilities:**
- Receive target quotes from Pricing Engine
- Compare target quotes with current open orders
- Decide when to cancel, modify, or send new orders
- Implement order update throttling to avoid excessive churn
- Handle order lifecycle edge cases (race conditions, partial fills)
- Coordinate with Risk Manager before sending orders

**Interface:**

```python
class QuoteManager:
    def __init__(
        position_tracker: PositionTracker,
        risk_manager: RiskManager,
        order_executor: OrderExecutor,
        config: QuoteManagerConfig
    )
    
    def on_target_quote(event: TargetQuoteEvent) -> None
        """Process new target quote and update orders"""
    
    def on_position_update(event: PositionUpdateEvent) -> None
        """Re-evaluate quotes when positions change"""
```

**Reconciliation Logic:**

The Quote Manager implements a state machine to decide order actions:

```
For each side (bid/ask):
  1. Get current orders on this side
  2. Get target quote for this side
  
  3. If no current orders:
       → Send new order at target price/size
  
  4. If current order exists:
       a. Calculate price difference: |current_price - target_price|
       b. Calculate size difference: |current_size - target_size|
       
       c. If price_difference > price_threshold:
            → Cancel current order
            → Send new order at target price/size
       
       d. Else if size_difference > size_threshold:
            If exchange supports modify:
              → Modify order to target size
            Else:
              → Cancel and replace
       
       e. Else:
            → No action (current order is acceptable)
```

**Threshold Configuration:**

```python
@dataclass
class QuoteManagerConfig:
    price_threshold: float = 0.002  # 0.2 cents
    size_threshold: float = 50.0    # 50 shares
    
    min_order_update_interval: float = 1.0  # seconds
    # Don't update orders more frequently than this
    
    max_open_orders_per_side: int = 1
    # How many orders per side (bid/ask)
    
    use_modify_orders: bool = True
    # Use modify if exchange supports it
```

**Order Update Throttling:**

To avoid excessive API calls and fees:

```python
# Track last update time per market
last_update_time: Dict[str, float] = {}

def should_update_orders(market_id: str) -> bool:
    now = time.time()
    last_update = last_update_time.get(market_id, 0)
    
    if now - last_update < config.min_order_update_interval:
        return False  # Too soon
    
    last_update_time[market_id] = now
    return True
```

**Handling Race Conditions:**

Critical edge case: Order fills while cancel is in-flight

```
Timeline:
  t0: Quote Manager decides to cancel order A
  t1: Cancel request sent to exchange
  t2: Order A fills (before cancel arrives)
  t3: Cancel confirmation arrives (but order already filled)

Solution:
  - Position Tracker marks order as "pending_cancel"
  - Quote Manager excludes pending_cancel orders from reconciliation
  - When fill event arrives for pending_cancel order:
      → Update position
      → Remove from pending_cancel
      → Trigger immediate quote re-evaluation
```

**Order Action Decisions:**

```python
@dataclass
class OrderAction:
    action_type: str  # "CANCEL", "NEW", "MODIFY", "NONE"
    order_id: Optional[str] = None  # For CANCEL/MODIFY
    order: Optional[Order] = None   # For NEW/MODIFY

def reconcile_side(
    current_orders: List[Order],
    target_price: float,
    target_size: float,
    side: str  # "BUY" or "SELL"
) -> List[OrderAction]:
    
    actions = []
    
    # Filter to orders on this side
    side_orders = [o for o in current_orders if o.side == side]
    
    if not side_orders:
        # No current orders - send new one
        if target_size > 0:
            actions.append(OrderAction(
                action_type="NEW",
                order=Order(
                    side=side,
                    price=target_price,
                    size=target_size
                )
            ))
    else:
        # Have existing orders - check if they need updating
        for order in side_orders:
            price_diff = abs(order.price - target_price)
            size_diff = abs(order.size - target_size)
            
            if price_diff > config.price_threshold:
                # Price is stale - cancel and replace
                actions.append(OrderAction(
                    action_type="CANCEL",
                    order_id=order.order_id
                ))
                if target_size > 0:
                    actions.append(OrderAction(
                        action_type="NEW",
                        order=Order(
                            side=side,
                            price=target_price,
                            size=target_size
                        )
                    ))
            elif size_diff > config.size_threshold:
                # Size needs adjustment
                if config.use_modify_orders:
                    actions.append(OrderAction(
                        action_type="MODIFY",
                        order_id=order.order_id,
                        order=Order(
                            side=side,
                            price=target_price,
                            size=target_size
                        )
                    ))
                else:
                    actions.append(OrderAction(
                        action_type="CANCEL",
                        order_id=order.order_id
                    ))
                    actions.append(OrderAction(
                        action_type="NEW",
                        order=Order(
                            side=side,
                            price=target_price,
                            size=target_size
                        )
                    ))
    
    return actions
```

**Risk Validation:**

Before executing any order action:

```python
for action in actions:
    if action.action_type == "NEW":
        # Check with Risk Manager
        if not risk_manager.check_order(action.order):
            logger.warning(f"Order rejected by risk: {action.order}")
            continue  # Skip this action
        
        # Approved - send to executor
        order_executor.send_order(action.order)
    
    elif action.action_type == "CANCEL":
        # Cancels generally don't need risk check
        order_executor.cancel_order(action.order_id)
```

---

### 5. Risk Manager

**Purpose:** Enforce risk limits and provide circuit breaker functionality to prevent catastrophic losses.

**Responsibilities:**
- Validate proposed orders against position limits
- Monitor capital usage and exposure
- Track P&L and implement drawdown limits
- Provide circuit breaker to halt trading in extreme conditions
- Monitor for abnormal market conditions

**Interface:**

```python
class RiskManager:
    def __init__(position_tracker: PositionTracker, config: RiskConfig)
    
    def check_order(order: Order) -> bool:
        """Validate order against risk limits (synchronous)"""
    
    def on_position_update(event: PositionUpdateEvent) -> None:
        """Monitor positions for risk breaches"""
    
    def is_trading_enabled() -> bool:
        """Check if circuit breaker is active"""
    
    def reset_circuit_breaker() -> None:
        """Manually reset circuit breaker (requires admin)"""
```

**Risk Limits:**

```python
@dataclass
class RiskConfig:
    # Position limits
    max_position_per_market: int = 1000
    max_position_per_outcome: int = 1000
    max_total_position: int = 5000  # Across all markets
    
    # Capital limits
    max_capital_per_market: float = 1000.0
    max_total_capital: float = 10000.0
    
    # P&L limits
    max_loss_per_market: float = -200.0
    max_total_loss: float = -500.0
    max_drawdown_from_peak: float = -1000.0
    
    # Rate limits
    max_orders_per_second: int = 10
    max_cancels_per_second: int = 20
    
    # Circuit breaker
    circuit_breaker_loss_threshold: float = -1000.0
    circuit_breaker_position_threshold: int = 10000
```

**Order Validation Logic:**

```python
def check_order(order: Order) -> bool:
    """
    Synchronous validation of proposed order.
    Returns True if order is approved, False if rejected.
    """
    
    # Check circuit breaker first
    if self.circuit_breaker_active:
        logger.error("Circuit breaker active - order rejected")
        return False
    
    # Get current position
    current_position = position_tracker.get_position(
        order.market_id, 
        order.outcome
    )
    
    # Calculate projected position
    position_delta = order.size if order.side == "BUY" else -order.size
    projected_position = current_position + position_delta
    
    # Check position limit
    if abs(projected_position) > config.max_position_per_outcome:
        logger.warning(
            f"Position limit exceeded: "
            f"current={current_position}, "
            f"projected={projected_position}, "
            f"limit={config.max_position_per_outcome}"
        )
        return False
    
    # Check capital limit
    open_orders = position_tracker.get_open_orders(order.market_id)
    current_capital_used = sum(o.size * o.price for o in open_orders)
    new_capital = order.size * order.price
    
    if current_capital_used + new_capital > config.max_capital_per_market:
        logger.warning(f"Capital limit exceeded: {current_capital_used + new_capital}")
        return False
    
    # Check rate limits
    if not self._check_rate_limit():
        logger.warning("Rate limit exceeded")
        return False
    
    return True
```

**Circuit Breaker Logic:**

```python
def on_position_update(event: PositionUpdateEvent) -> None:
    """Monitor positions and P&L for circuit breaker conditions"""
    
    # Calculate unrealized P&L
    total_pnl = self._calculate_total_pnl(event.positions)
    
    # Check drawdown from peak
    if total_pnl > self.peak_pnl:
        self.peak_pnl = total_pnl
    
    drawdown = total_pnl - self.peak_pnl
    
    # Trigger circuit breaker if needed
    if drawdown < config.max_drawdown_from_peak:
        self._activate_circuit_breaker(
            reason=f"Drawdown threshold breached: {drawdown}"
        )
    
    if total_pnl < config.circuit_breaker_loss_threshold:
        self._activate_circuit_breaker(
            reason=f"Total loss threshold breached: {total_pnl}"
        )

def _activate_circuit_breaker(reason: str) -> None:
    """Halt all trading activity"""
    self.circuit_breaker_active = True
    logger.critical(f"CIRCUIT BREAKER ACTIVATED: {reason}")
    
    # Send alert (email, Slack, PagerDuty, etc.)
    self._send_alert(reason)
    
    # Cancel all open orders
    self._cancel_all_orders()
```

**Rate Limiting:**

```python
def _check_rate_limit() -> bool:
    """
    Token bucket algorithm for rate limiting.
    Prevents excessive API calls that could trigger exchange rate limits.
    """
    now = time.time()
    
    # Refill tokens
    time_since_last_check = now - self.last_rate_check
    tokens_to_add = time_since_last_check * config.max_orders_per_second
    self.rate_limit_tokens = min(
        config.max_orders_per_second,
        self.rate_limit_tokens + tokens_to_add
    )
    self.last_rate_check = now
    
    # Check if we have tokens available
    if self.rate_limit_tokens >= 1.0:
        self.rate_limit_tokens -= 1.0
        return True
    
    return False
```

---

### 6. Order Executor

**Purpose:** Handle the mechanics of order placement, cancellation, and modification with the Polymarket CLOB.

**Responsibilities:**
- Send new orders to Polymarket API
- Cancel existing orders
- Modify orders (if supported)
- Handle API errors and implement retry logic
- Track order IDs and maintain request/response correlation
- Implement exponential backoff for transient failures

**Interface:**

```python
class OrderExecutor:
    def __init__(polymarket_client: PolymarketClient, config: ExecutorConfig)
    
    async def send_order(order: Order) -> Optional[str]:
        """Send new order, returns order_id if successful"""
    
    async def cancel_order(order_id: str) -> bool:
        """Cancel order, returns True if successful"""
    
    async def modify_order(order_id: str, new_order: Order) -> bool:
        """Modify existing order, returns True if successful"""
```

**Error Handling:**

```python
@dataclass
class ExecutorConfig:
    max_retries: int = 3
    retry_delay_seconds: float = 0.5
    retry_backoff_multiplier: float = 2.0
    
    request_timeout_seconds: float = 5.0

async def send_order(order: Order) -> Optional[str]:
    """
    Send order with retry logic.
    Returns order_id on success, None on failure.
    """
    
    retries = 0
    delay = config.retry_delay_seconds
    
    while retries < config.max_retries:
        try:
            # Prepare order request
            request = self._build_order_request(order)
            
            # Send to Polymarket
            response = await self.client.place_order(
                request,
                timeout=config.request_timeout_seconds
            )
            
            # Success
            order_id = response['order_id']
            logger.info(f"Order sent successfully: {order_id}")
            return order_id
            
        except TimeoutError:
            logger.warning(f"Order timeout (attempt {retries + 1})")
            retries += 1
            await asyncio.sleep(delay)
            delay *= config.retry_backoff_multiplier
            
        except InsufficientBalanceError as e:
            # Don't retry - this is a permanent error
            logger.error(f"Insufficient balance: {e}")
            return None
            
        except RateLimitError as e:
            # Wait longer for rate limits
            logger.warning(f"Rate limited: {e}")
            await asyncio.sleep(delay * 2)
            retries += 1
            delay *= config.retry_backoff_multiplier
            
        except Exception as e:
            logger.error(f"Unexpected error sending order: {e}")
            retries += 1
            await asyncio.sleep(delay)
            delay *= config.retry_backoff_multiplier
    
    # All retries exhausted
    logger.error(f"Order failed after {config.max_retries} retries")
    return None
```

**Order Request Construction:**

```python
def _build_order_request(order: Order) -> dict:
    """
    Convert internal Order object to Polymarket API format.
    """
    return {
        'market': order.market_id,
        'outcome': order.outcome,
        'side': 'BUY' if order.side == 'BUY' else 'SELL',
        'price': str(order.price),  # Polymarket uses string prices
        'size': str(order.size),
        'type': 'LIMIT',  # Always use limit orders for market making
        'time_in_force': 'GTC',  # Good-til-cancelled
    }
```

**Order ID Tracking:**

```python
# Maintain mapping of our internal order IDs to exchange order IDs
order_id_map: Dict[str, str] = {}

def track_order(internal_id: str, exchange_id: str) -> None:
    """Associate internal order ID with exchange order ID"""
    order_id_map[internal_id] = exchange_id
```

---

## Data Flow

### Complete Event Flow Diagram

```
1. Market Update Flow:
   Polymarket WS → MarketDataHandler
                      │
                      ├─ on_market_data()
                      ▼
                  PricingEngine
                      │
                      ├─ get_position() (PULL)
                      │   PositionTracker
                      │
                      ├─ calculate_quotes()
                      │
                      ├─ on_target_quote()
                      ▼
                  QuoteManager
                      │
                      ├─ get_open_orders() (PULL)
                      │   PositionTracker
                      │
                      ├─ reconcile_orders()
                      │
                      ├─ check_order() (PULL)
                      │   RiskManager
                      │
                      ├─ send_order()
                      ▼
                  OrderExecutor → Polymarket API

2. Fill/Order Update Flow:
   Polymarket WS → PositionTracker
                      │
                      ├─ update_position()
                      │
                      ├─ on_position_update()
                      ├──────────────────┬────────────────┬──────────────
                      ▼                  ▼                ▼
                  PricingEngine    QuoteManager    RiskManager
                      │                  │                │
                      ├─ recalculate     ├─ reconcile     ├─ check_limits
                      ▼                  ▼                ▼
                  (cycle continues)  (update orders)  (monitor)
```

### Timing Characteristics

**Latency Requirements:**

- Market data event → Quote update: **<100ms**
- Fill event → Position update → Quote adjustment: **<200ms**
- Quote Manager decision → Order sent: **<50ms**

**Update Frequencies:**

- Market data updates: **10-100 per second** (during active trading)
- Position updates: **0.1-10 per second** (depends on fill rate)
- Quote recalculations: **As needed** (event-driven)
- Order updates: **Throttled to 1 per second** (per market)

---

## Event Definitions

### MarketDataEvent

```python
@dataclass
class MarketDataEvent:
    market_id: str
    outcome: str  # "YES" or "NO"
    best_bid: Quote  # {price: float, size: float}
    best_ask: Quote  # {price: float, size: float}
    mid_price: float
    spread: float
    timestamp: float
    
    # Optional extended data
    orderbook: Optional[OrderBook] = None
    recent_trades: Optional[List[Trade]] = None
```

### PositionUpdateEvent

```python
@dataclass
class PositionUpdateEvent:
    # Map of (market_id, outcome) to position size
    positions: Dict[Tuple[str, str], float]
    
    # Currently open orders
    open_orders: List[Order]
    
    # P&L metrics
    realized_pnl: float
    unrealized_pnl: float
    
    # Trigger reason
    trigger: str  # "FILL", "ORDER_ACK", "CANCEL", etc.
    
    timestamp: float
```

### TargetQuoteEvent

```python
@dataclass
class TargetQuoteEvent:
    market_id: str
    outcome: str
    
    target_bid_price: float
    target_bid_size: float
    
    target_ask_price: float
    target_ask_size: float
    
    # Metadata for logging/analysis
    fair_value: float
    inventory_skew: float
    urgency_factor: float
    
    timestamp: float
```

### Order

```python
@dataclass
class Order:
    market_id: str
    outcome: str
    side: str  # "BUY" or "SELL"
    price: float
    size: float
    
    # Order state
    order_id: Optional[str] = None
    status: str = "PENDING"  # PENDING, OPEN, FILLED, CANCELLED
    filled_size: float = 0.0
    
    # Timestamps
    created_at: float = field(default_factory=time.time)
    updated_at: float = field(default_factory=time.time)
```

---

## Configuration

### System-Wide Configuration

```python
@dataclass
class SystemConfig:
    # Market selection
    target_market_type: str = "crypto_15m"
    markets_to_trade: List[str] = field(default_factory=list)
    
    # Component configs
    pricing_config: PricingConfig
    quote_manager_config: QuoteManagerConfig
    risk_config: RiskConfig
    executor_config: ExecutorConfig
    
    # Logging
    log_level: str = "INFO"
    log_to_file: bool = True
    log_directory: str = "./logs"
    
    # Monitoring
    enable_metrics: bool = True
    metrics_port: int = 9090
```

### PricingConfig

```python
@dataclass
class PricingConfig:
    # Base spread
    base_spread_bps: float = 100  # 1% = 100 basis points
    
    # Inventory management
    skew_multiplier: float = 0.02  # 2 cents per full position
    max_position: int = 1000
    
    # Quote sizing
    base_quote_size: float = 100.0
    min_quote_size: float = 10.0
    
    # Time-based adjustments
    enable_urgency_scaling: bool = True
    urgency_threshold_minutes: float = 5.0
    max_urgency_multiplier: float = 3.0
    
    # Volatility adjustments
    enable_volatility_adjustment: bool = True
    volatility_lookback_seconds: int = 300
    volatility_multiplier: float = 1.0
```

### Sample Configuration File

```yaml
# config.yaml

system:
  target_market_type: "crypto_15m"
  markets_to_trade:
    - "ETH-USD-15m"
    - "BTC-USD-15m"
  
  log_level: "INFO"
  log_to_file: true
  log_directory: "./logs"

pricing:
  base_spread_bps: 100
  skew_multiplier: 0.02
  max_position: 1000
  base_quote_size: 100.0
  enable_urgency_scaling: true
  urgency_threshold_minutes: 5.0
  max_urgency_multiplier: 3.0

quote_manager:
  price_threshold: 0.002
  size_threshold: 50.0
  min_order_update_interval: 1.0
  max_open_orders_per_side: 1

risk:
  max_position_per_market: 1000
  max_total_position: 5000
  max_capital_per_market: 1000.0
  max_total_capital: 10000.0
  max_total_loss: -500.0
  max_drawdown_from_peak: -1000.0
  circuit_breaker_loss_threshold: -1000.0

executor:
  max_retries: 3
  retry_delay_seconds: 0.5
  retry_backoff_multiplier: 2.0
  request_timeout_seconds: 5.0
```

---

## Operational Considerations

### Startup Sequence

```
1. Load configuration from file
2. Initialize Polymarket client with credentials
3. Create component instances in dependency order:
   a. PositionTracker
   b. MarketDataHandler
   c. RiskManager
   d. OrderExecutor
   e. PricingEngine
   f. QuoteManager

4. Wire up event subscriptions
5. Connect to Polymarket WebSocket feeds:
   a. Market data feed
   b. User order/fill feed

6. Discover active markets matching criteria
7. Subscribe to market data for selected markets
8. Wait for initial market data
9. Begin quoting
```

### Graceful Shutdown

```
1. Stop accepting new market data
2. Cancel all open orders
3. Wait for order cancellations to confirm
4. Log final positions and P&L
5. Disconnect WebSocket feeds
6. Flush logs
7. Exit
```

### Position Unwinding at Expiry

For 15-minute markets, special handling near expiry:

```
When time_to_expiry < 2 minutes:
  1. Stop normal quoting logic
  2. If position is non-zero:
     a. Aggressively cross spread to unwind
     b. Continually tighten prices every 5 seconds
     c. At t-30 seconds: Market orders to flatten
  3. If position is zero:
     a. Cancel all orders
     b. Stop trading this market

When market expires:
  1. Record final P&L
  2. Archive position data
  3. Unsubscribe from market data
  4. Move to next active market
```

### Monitoring and Alerts

**Key Metrics to Monitor:**

1. **Position Metrics:**
   - Current position by market/outcome
   - Position utilization (current / max)
   - Time-weighted average position

2. **P&L Metrics:**
   - Realized P&L
   - Unrealized P&L
   - P&L by market
   - Drawdown from peak
   - Sharpe ratio

3. **Order Metrics:**
   - Orders sent per minute
   - Order fill rate
   - Average fill latency
   - Order cancellation rate

4. **Risk Metrics:**
   - Risk limit utilization
   - Circuit breaker status
   - Capital usage
   - Max position approach events

5. **System Health:**
   - WebSocket connection status
   - Event processing latency
   - API error rate
   - Quote update frequency

**Alert Conditions:**

- Circuit breaker triggered
- Position limit approached (>80%)
- Unusual fill rate (possible adverse selection)
- WebSocket disconnect
- API errors exceeding threshold
- P&L drawdown exceeding threshold

### Logging Strategy

```python
# Different log levels for different components

# INFO: Normal operations
logger.info("Quote updated: market=ETH-15m, bid=0.49, ask=0.51")

# WARNING: Recoverable issues
logger.warning("Order rejected by risk manager: exceeds position limit")

# ERROR: Failures that need attention
logger.error("Failed to send order after 3 retries")

# CRITICAL: System-level failures
logger.critical("Circuit breaker activated: drawdown threshold breached")

# DEBUG: Detailed diagnostic info (disabled in production)
logger.debug("Position update: current=750, delta=+50")
```

**Structured Logging Format:**

```json
{
  "timestamp": "2026-02-01T10:30:45.123Z",
  "level": "INFO",
  "component": "QuoteManager",
  "market_id": "ETH-USD-15m",
  "event_type": "quote_update",
  "data": {
    "bid_price": 0.49,
    "ask_price": 0.51,
    "bid_size": 100,
    "ask_size": 100
  }
}
```

---

## Implementation Notes

### Technology Stack Recommendations

**Language:** Python 3.10+
- Excellent async support (asyncio)
- Rich ecosystem for trading (pandas, numpy)
- Good Polymarket client libraries

**Key Libraries:**
- `asyncio` - Event loop and async operations
- `websockets` - WebSocket client
- `aiohttp` - Async HTTP client
- `pydantic` - Data validation and settings
- `structlog` - Structured logging
- `prometheus_client` - Metrics collection

**Database:** 
- **PostgreSQL** for persistent storage (positions, fills, P&L)
- **Redis** for state caching and pub/sub between components

### Testing Strategy

**Unit Tests:**
- Each component in isolation
- Mock external dependencies (Polymarket client, WebSocket feeds)
- Test edge cases (race conditions, order fills during cancel, etc.)

**Integration Tests:**
- Full system with mock Polymarket API
- Test complete order lifecycle
- Test position tracking through fills
- Test circuit breaker activation

**Simulation/Backtesting:**
- Replay historical market data
- Test pricing logic with different parameters
- Measure P&L under various market conditions
- Test inventory management effectiveness

**Paper Trading:**
- Run against live Polymarket data
- Log would-be orders but don't execute
- Compare expected vs simulated fills
- Validate risk management

### Performance Optimization

**Critical Paths:**
- Market data processing: <10ms
- Quote calculation: <50ms
- Order reconciliation: <50ms

**Optimization Techniques:**
- Use caching for frequently accessed data (positions, open orders)
- Batch database writes (don't write every event)
- Use connection pooling for API requests
- Preallocate data structures where possible

### Security Considerations

**API Credentials:**
- Store API keys in environment variables or secure vault
- Never log API keys or secrets
- Use read-only keys where possible for monitoring

**Order Validation:**
- Double-check all order parameters before sending
- Validate price is within market bounds (0-1 for binary markets)
- Validate size is positive and within exchange limits

**Circuit Breakers:**
- Multiple levels of protection (soft limits → hard limits → kill switch)
- Manual override requires authentication
- Log all circuit breaker events

### Extensibility

**Supporting New Market Types:**

To add support for a new market type:

1. **Market Discoverer:** Add filter logic for new market type
2. **Pricing Engine:** Add fair value calculation for new market structure
3. **Configuration:** Add market-specific parameters

Example: Multi-outcome markets (>2 outcomes)
- Modify Pricing Engine to quote all outcomes
- Adjust inventory tracking to handle multiple outcomes per market
- Update risk limits to consider cross-outcome exposure

**Adding External Data Sources:**

To incorporate external price feeds:

1. Create new data handler (similar to MarketDataHandler)
2. Subscribe Pricing Engine to external data events
3. Incorporate external data into fair value calculation

Example: Using Binance prices for crypto markets
- Connect to Binance WebSocket
- Normalize price data
- Use as reference in fair value calculation
- Detect and alert on large deviations between Polymarket and Binance

---

## Appendix

### Glossary

**Market Making:** Continuously quoting bid and ask prices to provide liquidity and profit from the bid-ask spread.

**Inventory Risk:** The risk of holding a position that could move against you.

**Adverse Selection:** The risk of being picked off by informed traders who know something you don't.

**Skew:** Adjusting quotes away from fair value to encourage trades that reduce risk.

**Circuit Breaker:** Automatic system shutdown when risk limits are breached.

**Fill:** When your order is matched with a counterparty's order.

**CLOB:** Central Limit Order Book - the exchange's order matching system.

### References

- Polymarket API Documentation: https://docs.polymarket.com
- Market Making Theory: Harris, L. (2003). Trading and Exchanges
- Inventory Management: Avellaneda & Stoikov (2008). High-frequency trading in a limit order book

### Version History

- v1.0 (2026-02-01): Initial design document

---

**Document End**

*This design document should be treated as a living document and updated as the system evolves and requirements change.*
