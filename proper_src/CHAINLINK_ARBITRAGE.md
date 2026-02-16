# Chainlink-to-Polymarket Arbitrage Strategy

## Overview

This strategy exploits the latency between Chainlink's real-time BTC/USDT price feed and Polymarket's BTC price prediction markets. The theory is that Polymarket prices lag behind actual crypto price movements, creating brief arbitrage opportunities.

## Strategy Logic

1. **Data Collection**
   - Monitors live BTC/USDT prices from Chainlink via WebSocket
   - Monitors Polymarket best bid/ask prices for YES/NO outcomes
   - Maintains rolling history of both price feeds

2. **Signal Detection**
   - Detects sharp price changes in Chainlink BTC price (threshold: 0.3% by default)
   - Measures price change over configurable time window (default: 30 seconds)
   - Calculates signal confidence based on:
     - Magnitude of price change
     - Consistency of direction
     - Polymarket spread tightness

3. **Lag Detection**
   - Analyzes timestamp differences between Chainlink and Polymarket price movements
   - Requires minimum detected lag (default: 500ms) before trading
   - Uses simple heuristic; could be enhanced with cross-correlation analysis

4. **Trade Execution**
   - When BTC price goes UP → Buy YES on Polymarket (expecting Polymarket to catch up)
   - When BTC price goes DOWN → Buy NO on Polymarket
   - Uses market orders with Fill-or-Kill (FOK) execution
   - Position size adjusted by signal confidence

5. **Position Management**
   - Monitors all open positions every 2 seconds
   - Exit conditions:
     - Take Profit: 2% gain (configurable)
     - Stop Loss: 1% loss (configurable)
     - Timeout: 5 minutes max hold time (configurable)

## Risk Management

### Position Limits
- **Max Position Size**: $10 per trade (configurable)
- **Max Open Positions**: 3 simultaneous positions
- **Max Total Exposure**: $30 across all positions
- All limits checked before every trade

### Loss Controls
- **Daily Loss Limit**: $50 (triggers automatic kill switch)
- **Real-time P&L Tracking**: Updates with every position close
- **Daily Reset**: P&L resets every 24 hours

### Order Controls
- **Rate Limiting**: Max 10 orders per minute
- **Order Throttling**: Min 2 seconds between orders
- **Order Timeout**: 5 second timeout on order placement
- **Price Sanity Checks**: Rejects orders outside [0.01, 0.99] range

### Kill Switch
- **Manual**: Use `chainkill` command
- **Automatic Triggers**:
  - Daily loss limit exceeded
  - Connection failures (if auto-reconnect fails)
- **Kill Switch Actions**:
  - Cancels all open orders
  - Stops strategy
  - Sets kill switch flag to prevent new trades

## Configuration

All parameters are configurable via environment variables (see `.env.example`):

### Price Change Detection
```env
CHAINLINK_MIN_PRICE_CHANGE_PERCENT=0.3   # Minimum % change to trigger signal
CHAINLINK_PRICE_WINDOW_MS=30000          # Time window for price change (ms)
```

### Risk Limits
```env
CHAINLINK_MAX_POSITION_SIZE=10.0         # Max $ per trade
CHAINLINK_MAX_DAILY_LOSS=50.0            # Max daily loss before kill switch
CHAINLINK_MAX_OPEN_POSITIONS=3           # Max simultaneous positions
CHAINLINK_MAX_EXPOSURE=30.0              # Max total $ exposure
```

### Order Controls
```env
CHAINLINK_MIN_CONFIDENCE=0.6             # Min confidence score (0-1)
CHAINLINK_MAX_ORDERS_PER_MINUTE=10       # Rate limit
CHAINLINK_MIN_TIME_BETWEEN_ORDERS=2000   # Min ms between orders
CHAINLINK_ORDER_TIMEOUT=5000             # Order timeout (ms)
```

### Lag Detection
```env
CHAINLINK_CORRELATION_THRESHOLD=0.7      # Min correlation for lag detection
CHAINLINK_LAG_WINDOW_SIZE=20             # Data points for analysis
CHAINLINK_MIN_LAG_MS=500                 # Min lag to trade (ms)
```

### Position Management
```env
CHAINLINK_TAKE_PROFIT_PERCENT=2.0        # Take profit at 2% gain
CHAINLINK_STOP_LOSS_PERCENT=1.0          # Stop loss at 1% loss
CHAINLINK_MAX_POSITION_DURATION_MS=300000 # Max hold time (5 min)
```

## Terminal Commands

### Start Strategy
```
startchainlink
```
- Connects to Chainlink live data feed
- Subscribes to BTC/USDT prices
- Connects to Polymarket market feed
- Starts monitoring for arbitrage opportunities

### Stop Strategy
```
stopchainlink
```
- Disconnects from Chainlink feed
- Removes Polymarket listeners
- Prints final P&L and open positions
- Does NOT close open positions (positions close automatically via monitoring)

### Check Status
```
chainstatus
```
Shows:
- Strategy active status
- Kill switch status
- Daily P&L vs. limit
- Open positions count and total exposure
- Latest Chainlink and Polymarket prices
- Detailed open position info (side, entry price, age, BTC price at entry)

### Emergency Kill Switch
```
chainkill
```
- Immediately cancels ALL open orders
- Stops the strategy
- Sets kill switch flag
- Use in emergencies or when shutting down

## Error Handling

### Network Failures
- **Chainlink Connection Loss**: Auto-reconnect enabled on LiveDataFeed
- **Polymarket Connection Loss**: Detected via MarketFeed error handlers
- **Order Placement Failures**: Logged, position marked as FAILED, no retry
- **Timeout Handling**: Orders race against timeout promise

### Order Failures
- **Insufficient Balance**: Logs warning, position marked FAILED
- **Order Rejection**: Caught and logged, no automatic retry
- **Partial Fills**: Handled by FOK order type (all-or-nothing)

### State Synchronization
- **Price History Pruning**: Automatically trims old data (3x time window)
- **Position Monitoring**: Continuous monitoring every 2 seconds
- **Rate Limit Reset**: Resets every 60 seconds
- **Daily P&L Reset**: Resets every 24 hours

## Logging

All log messages prefixed with `[CHAINLINK_ARB]` for easy filtering.

### Log Levels (by content)
- **INFO**: Strategy start/stop, signals detected, trades executed, positions closed
- **WARNING**: Risk limits approached, signals below confidence threshold
- **ERROR**: Order failures, connection errors, monitoring errors
- **CRITICAL**: Kill switch activation, daily loss limit reached

### Key Logged Events
- Strategy lifecycle (start, stop, kill)
- Price updates (throttled: every 10th Chainlink update)
- Signals detected (direction, change %, confidence, lag)
- Trade execution (side, price, size)
- Position closes (reason, P&L)
- Risk limit checks (when limits prevent trading)

## Operational Runbook

### Deployment
1. Copy `.env.example` to `.env`
2. Configure API keys and funder address
3. Adjust risk parameters for your risk tolerance
4. Run market setup: `gm` (to load current 15m BTC market)
5. Start strategy: `startchainlink`

### Monitoring
1. Check status regularly: `chainstatus`
2. Watch for log messages with `[CHAINLINK_ARB]` prefix
3. Monitor P&L vs. daily loss limit
4. Watch for kill switch activation

### Normal Shutdown
1. Stop strategy: `stopchainlink`
2. Check open positions: `chainstatus`
3. Wait for positions to close (or manually close via sells)
4. Verify final P&L

### Emergency Shutdown
1. Execute: `chainkill`
2. Verify all orders cancelled: `go`
3. Check positions: `gp`
4. Manually close positions if needed

### Troubleshooting

**Strategy not detecting signals**
- Check `chainstatus` to verify data is flowing
- Verify Chainlink connection: Should see price updates in logs
- Check confidence threshold: May be too high
- Verify lag detection: May not be detecting sufficient lag

**Orders failing**
- Check balance: `gub` (Get USD Balance)
- Check order size: May be below market minimum
- Check price bounds: Must be in [0.01, 0.99]

**No positions closing**
- Check position age: Max 5 minutes by default
- Verify monitoring is running (logs every 2 seconds)
- Check if prices are moving in expected direction

**Kill switch activated**
- Check logs for trigger reason (daily loss limit most common)
- Review P&L: `chainstatus`
- Restart only after addressing root cause

## Performance Tuning

### Conservative Setup (Lower Risk)
- Increase `MIN_CONFIDENCE` to 0.7+
- Decrease `MAX_POSITION_SIZE` to $5
- Decrease `MAX_EXPOSURE` to $15
- Tighten `STOP_LOSS_PERCENT` to 0.5%

### Aggressive Setup (Higher Risk)
- Decrease `MIN_CONFIDENCE` to 0.5
- Increase `MAX_POSITION_SIZE` to $20
- Increase `MAX_EXPOSURE` to $50
- Loosen `STOP_LOSS_PERCENT` to 2%

### High Frequency Setup
- Decrease `MIN_TIME_BETWEEN_ORDERS` to 1000ms
- Increase `MAX_ORDERS_PER_MINUTE` to 20
- Decrease `MIN_LAG_MS` to 250ms

## Known Limitations

1. **Lag Detection**: Currently uses simple heuristic, not cross-correlation
2. **Position Closing**: Simulated, doesn't actually sell tokens (needs token balance query + sell order)
3. **Slippage**: Market orders may fill at worse price than expected
4. **Market Hours**: No check for market close time (positions held through close may not resolve favorably)
5. **Multiple Markets**: Only monitors current 15m market, doesn't handle market rollovers
6. **Correlation Analysis**: No statistical correlation calculation implemented
7. **Backtesting**: No historical backtesting framework included

## Future Enhancements

1. **Advanced Lag Detection**: Implement cross-correlation analysis
2. **Real Position Closing**: Query token balances and place sell orders
3. **Market Rollover**: Automatically detect and switch to next 15m market
4. **Backtesting**: Add historical data replay and P&L simulation
5. **Dynamic Sizing**: Adjust position size based on recent P&L and volatility
6. **Machine Learning**: Train models to predict Polymarket price movements
7. **Multi-Market**: Monitor multiple timeframes (5m, 15m, 1h)
8. **Slippage Model**: Better estimate execution prices with slippage
9. **Volatility Filter**: Avoid trading in extreme volatility conditions
10. **Correlation Dashboard**: Real-time correlation metrics and visualization

## Safety Checklist

Before running with real money:

- [ ] Test in paper trading mode first
- [ ] Set conservative risk limits
- [ ] Verify kill switch works
- [ ] Test order placement with minimum sizes
- [ ] Monitor for at least 1 hour before leaving unattended
- [ ] Set up alerts for kill switch activation
- [ ] Document expected P&L range for your risk parameters
- [ ] Have manual shutdown procedure ready
- [ ] Verify sufficient balance for max exposure
- [ ] Test during both high and low volatility periods

## Contact

For issues, questions, or improvements, refer to the main codebase documentation.

---

**DISCLAIMER**: This strategy involves real money and trading risk. Use at your own risk. Past performance does not guarantee future results. Always start with small position sizes and conservative risk parameters.
