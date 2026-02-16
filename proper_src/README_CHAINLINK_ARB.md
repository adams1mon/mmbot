# Chainlink-to-Polymarket Arbitrage Strategy - Quick Start Guide

## Overview

This implementation adds a production-ready arbitrage strategy to the Polymarket trading terminal that exploits latency between Chainlink's real-time BTC/USDT price feed and Polymarket's prediction market prices.

## Files

```
proper_src/
├── terminal.ts                    # Main implementation (~800 lines added)
├── config.ts                      # Configuration loading (updated)
├── components/
│   └── LiveDataFeed.ts           # Chainlink WebSocket feed (existing)
├── CHAINLINK_ARBITRAGE.md         # Comprehensive documentation
├── IMPLEMENTATION_SUMMARY.md      # Technical implementation details
├── test_chainlink_arb.ts          # Validation tests
└── README_CHAINLINK_ARB.md        # This file

.env.example                       # Environment variable template (updated)
```

## Quick Start

### 1. Configuration

Copy and configure environment variables:

```bash
cp .env.example .env
# Edit .env with your API credentials and risk parameters
```

Key settings to configure:
- `POLYMARKET_API_KEY`, `POLYMARKET_API_SECRET`, `POLYMARKET_API_PASSPHRASE`
- `FUNDER_ADDRESS`
- `CHAINLINK_MAX_POSITION_SIZE` (default: $10)
- `CHAINLINK_MAX_DAILY_LOSS` (default: $50)
- `CHAINLINK_MAX_EXPOSURE` (default: $30)

### 2. Start Terminal

```bash
npx ts-node proper_src/terminal.ts
```

### 3. Load Market

```
> gm
```

This loads the current 15-minute BTC Up/Down market.

### 4. Enable Dry Run Mode (RECOMMENDED)

```
> chaindry
```

This enables safe testing mode - all trades are simulated, no real orders placed.

### 5. Start Strategy

```
> startchainlink
```

The strategy will:
- Connect to Chainlink live data feed for BTC/USDT prices
- Monitor Polymarket bid/ask prices
- Detect arbitrage opportunities
- Simulate trades (in dry run mode)

### 6. Monitor Strategy

```
> chainstatus
```

Shows:
- Active status and dry run mode
- Daily P&L
- Open positions
- Latest prices from both feeds
- Risk limit utilization

### 7. Stop Strategy

Normal shutdown:
```
> stopchainlink
```

Emergency shutdown (cancels all orders):
```
> chainkill
```

## Safety Features

### Dry Run Mode

**ALWAYS START IN DRY RUN MODE** to test the strategy without risking real money:

```
> chaindry              # Enable dry run
> startchainlink        # Start strategy
> chainstatus           # Monitor (should show "Dry Run Mode: ENABLED")
```

To switch to live trading (after thorough testing):
```
> chaindry              # Disable dry run (WARNING: real money!)
```

### Risk Limits (Default)

- **Max Position Size**: $10 per trade
- **Max Open Positions**: 3 simultaneous
- **Max Total Exposure**: $30
- **Daily Loss Limit**: $50 (auto kill switch)
- **Order Rate Limit**: 10 orders/minute
- **Min Time Between Orders**: 2 seconds

All limits are enforced before every trade.

### Kill Switch

Manual kill switch always available:
```
> chainkill
```

Automatic triggers:
- Daily loss limit exceeded
- Connection failures (if reconnect fails)

Kill switch actions:
- Cancels all open orders
- Stops strategy
- Prevents new trades

## Command Reference

```
startchainlink  - Start the arbitrage strategy
stopchainlink   - Stop the strategy (graceful)
chainstatus     - Show detailed status
chainkill       - Emergency stop (cancel all orders)
chaindry        - Toggle dry run mode (safe testing)
```

## Strategy Logic

1. **Monitor Prices**
   - Chainlink: Live BTC/USDT feed via WebSocket
   - Polymarket: Best bid/ask for YES/NO outcomes

2. **Detect Signals**
   - Sharp BTC price changes (>0.3% by default)
   - Calculate confidence score (0-1)
   - Detect lag between feeds (>500ms required)

3. **Execute Trades**
   - BTC UP → Buy YES on Polymarket
   - BTC DOWN → Buy NO on Polymarket
   - Position size based on confidence
   - Market orders with Fill-or-Kill execution

4. **Manage Positions**
   - Take profit: 2% gain (configurable)
   - Stop loss: 1% loss (configurable)
   - Timeout: 5 minutes max hold (configurable)
   - Continuous monitoring every 2 seconds

## Testing Workflow

### Phase 1: Dry Run Testing (REQUIRED)

```
> chaindry              # Enable dry run
> startchainlink        # Start strategy
> chainstatus           # Check every 5 minutes

# Let run for 1 hour minimum
# Watch for:
# - Signal detection
# - Simulated trades
# - Position management
# - Error handling
```

### Phase 2: Live Testing (Small Size)

Only after successful dry run testing:

```
> chaindry              # Disable dry run (WARNING!)
> startchainlink        # Start with real money

# Monitor closely:
> chainstatus           # Check every 2-5 minutes
> go                    # Check open orders
> gp                    # Check positions
```

### Phase 3: Production

After successful small-size testing:

```
# Increase limits in .env:
CHAINLINK_MAX_POSITION_SIZE=20.0
CHAINLINK_MAX_EXPOSURE=60.0

# Restart terminal and strategy
```

## Monitoring

### Regular Checks

Every 5-10 minutes:
```
> chainstatus
```

Look for:
- P&L vs daily loss limit
- Number of open positions
- Total exposure
- Recent signals and trades

### Log Messages

All strategy logs prefixed with `[CHAINLINK_ARB]`:

```
[CHAINLINK_ARB] BTC Price: $95234.56 | History: 50 points
[CHAINLINK_ARB] SIGNAL DETECTED: UP | Change: 0.45% | Confidence: 0.72
[CHAINLINK_ARB] EXECUTING TRADE: BUY YES @ 0.52 | Size: $7.20
[CHAINLINK_ARB] Order placed successfully: abc123
[CHAINLINK_ARB] Closing position: TAKE_PROFIT (2.1%) | P&L: $0.15
```

### Alert Conditions

**CRITICAL** - Immediate attention required:
- Kill switch activation
- Daily loss limit reached
- Repeated order failures

**WARNING** - Monitor closely:
- Confidence scores below threshold
- High number of failed signals
- Approaching exposure limits

**INFO** - Normal operation:
- Signals detected and traded
- Positions opened/closed
- P&L updates

## Troubleshooting

### No signals detected

```
> chainstatus
```

Check:
- Chainlink price history length (should be growing)
- Polymarket price history length (should be growing)
- Confidence threshold (may be too high)

Solution: Lower `CHAINLINK_MIN_CONFIDENCE` in .env

### Orders failing

```
> gub                   # Check USD balance
```

Common causes:
- Insufficient balance
- Order size below minimum
- Price outside [0.01, 0.99]

### Strategy not starting

```
> gm                    # Ensure market loaded
> startchainlink
```

Check:
- Market loaded successfully (run `gm` first)
- Not already running (run `stopchainlink` first)

### Kill switch activated

```
> chainstatus          # Check P&L and reason
```

Check logs for trigger:
- Daily loss limit exceeded
- Manual activation
- Connection failure

Before restarting:
1. Review what caused the trigger
2. Adjust risk parameters if needed
3. Ensure issue is resolved
4. Reset P&L counters (restart terminal)

## Performance Tuning

### Conservative (Recommended for Start)

```env
CHAINLINK_MAX_POSITION_SIZE=5.0
CHAINLINK_MAX_DAILY_LOSS=25.0
CHAINLINK_MAX_EXPOSURE=15.0
CHAINLINK_MIN_CONFIDENCE=0.7
```

### Moderate

```env
CHAINLINK_MAX_POSITION_SIZE=10.0
CHAINLINK_MAX_DAILY_LOSS=50.0
CHAINLINK_MAX_EXPOSURE=30.0
CHAINLINK_MIN_CONFIDENCE=0.6
```

### Aggressive (High Risk)

```env
CHAINLINK_MAX_POSITION_SIZE=20.0
CHAINLINK_MAX_DAILY_LOSS=100.0
CHAINLINK_MAX_EXPOSURE=60.0
CHAINLINK_MIN_CONFIDENCE=0.5
```

## Known Limitations

1. **Position Closing**: Positions are tracked but automatic selling is simulated. In production, would query token balances and place sell orders.

2. **Lag Detection**: Uses simple heuristic. Production would use cross-correlation analysis.

3. **Single Market**: Only monitors current 15m market. Doesn't handle market rollovers automatically.

4. **No Backtesting**: Can't validate strategy against historical data.

## Safety Checklist

Before running with real money:

- [ ] Tested in dry run mode for at least 1 hour
- [ ] Verified signal detection works
- [ ] Confirmed risk limits are enforced
- [ ] Tested kill switch (`chainkill`)
- [ ] Set conservative risk parameters
- [ ] Have sufficient balance for max exposure
- [ ] Monitoring terminal actively
- [ ] Know how to stop strategy (`stopchainlink`, `chainkill`)
- [ ] Comfortable with potential loss up to daily limit

## Support

See detailed documentation:
- `CHAINLINK_ARBITRAGE.md` - Complete strategy guide
- `IMPLEMENTATION_SUMMARY.md` - Technical details

Run validation tests:
```bash
npx ts-node proper_src/test_chainlink_arb.ts
```

## Example Session

```
> npx ts-node proper_src/terminal.ts

> gm
[Loads current 15m BTC market]

> chaindry
[CHAINLINK_ARB] Dry run mode: ENABLED

> startchainlink
[CHAINLINK_ARB] Starting Chainlink arbitrage strategy...
[CHAINLINK_ARB] Connected to Chainlink live data feed
[CHAINLINK_ARB] Subscribed to BTC/USDT price feed
[CHAINLINK_ARB] Strategy started successfully

> chainstatus
========== CHAINLINK ARBITRAGE STATUS ==========
Active: true
Dry Run Mode: ENABLED (safe)
Kill Switch: false
Daily P&L: $0.00 / $50.00
Open Positions: 0 / 3
Total Exposure: $0.00 / $30.00
Latest Chainlink BTC Price: $95234.56
Latest Polymarket YES: Bid 0.51 Ask 0.53
Open Positions: None
===============================================

[Wait for signals...]

[CHAINLINK_ARB] SIGNAL DETECTED: UP | Change: 0.45% | Confidence: 0.72
[CHAINLINK_ARB] EXECUTING TRADE: BUY YES @ 0.53 | Size: $7.20
[CHAINLINK_ARB] DRY RUN - Would place order: BUY YES @ 0.53 | Size: $7.20
[CHAINLINK_ARB] Position opened: YES @ 0.53 | Size: $7.20

> chainstatus
[Shows open position]

[After 2 minutes...]

[CHAINLINK_ARB] Closing position: TAKE_PROFIT (2.1%) | P&L: $0.15
[CHAINLINK_ARB] Daily P&L: $0.15

> stopchainlink
[CHAINLINK_ARB] Strategy stopped
[CHAINLINK_ARB] Final P&L: $0.15

> q
```

---

**DISCLAIMER**: Trading involves risk. This strategy is provided as-is with no guarantees. Always start with dry run mode and small position sizes. Monitor actively. Use at your own risk.
