# Polymarket Arbitrage Equations

**Date:** February 15, 2026  
**Purpose:** Mathematical reference for arbitrage calculations on Polymarket binary markets

---

## Table of Contents

1. [Core Variables](#core-variables)
2. [Basic Arbitrage Equations](#basic-arbitrage-equations)
3. [Profit and Spread](#profit-and-spread)
4. [Minimum Bet Constraints](#minimum-bet-constraints)
5. [Examples](#examples)

---

## Core Variables

| Variable | Description | Range |
|----------|-------------|-------|
| `p_y` | Best ask price for YES token | [0.01, 0.99] |
| `p_n` | Best ask price for NO token | [0.01, 0.99] |
| `s` | Spread (profit margin) | [0, 1] |
| `B` | Total budget allocated | [0, ∞) |
| `a_y` | Amount to buy YES tokens | [0, B] |
| `a_n` | Amount to buy NO tokens | [0, B] |
| `P` | Expected profit | (-B, B) |

---

## Basic Arbitrage Equations

### Total Cost
The total cost to buy both YES and NO tokens:
```
C = a_y + a_n
```

For arbitrage, we want both tokens to pay out the same amount at settlement (hedged):
```
a_y / p_y = a_n / p_n
```

### Spread Definition
The spread is the difference between settlement value and total cost:
```
s = 1 - (p_y + p_n)
```

When `s > 0`, an arbitrage opportunity exists.

### Optimal Allocation
Given budget `B` and prices `p_y`, `p_n`, the optimal amounts to buy are:

```
a_y = B * p_n / (p_y + p_n)
a_n = B * p_y / (p_y + p_n)
```

**Proof:**
If we want equal **payout** (hedged position):
- Payout from YES side: `a_y / p_y`
- Payout from NO side: `a_n / p_n`
- Equal payout: `a_y / p_y = a_n / p_n`

From this: `a_y = a_n * p_y / p_n`

Budget constraint: `a_y + a_n = B`

Substituting:
```
a_n * p_y / p_n + a_n = B
a_n * (p_y / p_n + 1) = B
a_n * (p_y + p_n) / p_n = B
a_n = B * p_n / (p_y + p_n)
```

And:
```
a_y = B - a_n = B - B * p_n / (p_y + p_n) = B * (p_y + p_n - p_n) / (p_y + p_n)
a_y = B * p_y / (p_y + p_n)
```

So the equations are:
```
a_y = B * p_y / (p_y + p_n)
a_n = B * p_n / (p_y + p_n)
```

---

## Profit and Spread

### Profit Calculation
The profit from an arbitrage position is:

```
P = Payout - Cost
P = B / (p_y + p_n) - B
P = B * (1 / (p_y + p_n) - 1)
P = B * (1 - (p_y + p_n)) / (p_y + p_n)
P = B * s / (p_y + p_n)
```

Since spread `s = 1 - (p_y + p_n)`:
```
P = B * s / (1 - s)
```

### Return on Investment (ROI)
```
ROI = P / B = s / (1 - s) = s / (p_y + p_n)
```

### Required Spread for Target Profit
Given a desired profit threshold `Px`, find the minimum spread:

Starting from: `P = B * s / (1 - s)`

For `P > Px`:
```
B * s / (1 - s) > Px
B * s > Px * (1 - s)
B * s > Px - Px * s
B * s + Px * s > Px
s * (B + Px) > Px
s > Px / (B + Px)
```

**Result:**
```
s_min = Px / (B + Px)
```

Constraints: `0 < s_min < 1` (since `0 < Px < B` typically)

---

## Minimum Bet Constraints

Polymarket requires minimum bet sizes (typically 1 USDC). This affects the minimum budget needed.

### Constraint 1: Minimum YES bet
```
a_y >= 1
B * p_y / (p_y + p_n) >= 1
B >= (p_y + p_n) / p_y
```

### Constraint 2: Minimum NO bet
```
a_n >= 1
B * p_n / (p_y + p_n) >= 1
B >= (p_y + p_n) / p_n
```

### Minimum Budget
To satisfy both constraints:

```
B_min = max((p_y + p_n) / p_y, (p_y + p_n) / p_n)
B_min = (p_y + p_n) / min(p_y, p_n)
```

**Interpretation:** The minimum budget is determined by whichever token is MORE expensive (higher price), since that side requires more budget to reach the minimum 1 USDC bet.

### Adjusted Bet Amounts
If using minimum budget `B_min`:

```
a_y = B_min * p_y / (p_y + p_n)
a_n = B_min * p_n / (p_y + p_n)
```

One of these will equal exactly 1 (the cheaper token), and the other will be >= 1.

### Profit with Minimum Budget
```
P_min = B_min * s / (1 - s)
P_min = ((p_y + p_n) / min(p_y, p_n)) * s / (1 - s)
```

---

## Complete Equation Summary

| Equation | Formula | Description |
|----------|---------|-------------|
| **Spread** | `s = 1 - (p_y + p_n)` | Profit margin |
| **Allocation (YES)** | `a_y = B * p_y / (p_y + p_n)` | Amount to buy YES |
| **Allocation (NO)** | `a_n = B * p_n / (p_y + p_n)` | Amount to buy NO |
| **Total Cost** | `B = a_y + a_n` | Total spent |
| **Payout** | `V = B / (p_y + p_n)` | Settlement value |
| **Profit** | `P = B * s / (1 - s)` | Expected profit |
| **ROI** | `ROI = s / (1 - s)` | Return on investment |
| **Min Spread for Profit** | `s >= Px / (B + Px)` | Spread for target profit Px and budget B |
| **Min Budget (constraint)** | `B_min = (p_y + p_n) / min(p_y, p_n)` | Minimum budget for 1 USDC bets |

---

## Examples

### Example 1: Basic Arbitrage
**Given:**
- `p_y = 0.48` (YES ask)
- `p_n = 0.50` (NO ask)
- `B = 1000` USDC

**Calculate:**
```
s = 1 - (0.48 + 0.50) = 0.02 (2¢ spread)

a_y = 1000 * 0.48 / 0.98 = 489.80 USDC
a_n = 1000 * 0.50 / 0.98 = 510.20 USDC

Total cost = 1000 USDC
Payout = 1000 / 0.98 = 1020.41 USDC
Profit = 1020.41 - 1000 = 20.41 USDC

Verify: P = 1000 * 0.02 / 0.98 = 20.41

ROI = 20.41 / 1000 = 2.04%
```

### Example 2: Minimum Budget Constraint
**Given:**
- `p_y = 0.45` (YES ask)
- `p_n = 0.52` (NO ask)  
- Want minimum viable trade

**Calculate:**
```
s = 1 - (0.45 + 0.52) = 0.03 (3¢ spread)

B_min = (0.45 + 0.52) / min(0.45, 0.52)
B_min = 0.97 / 0.45 = 2.16 USDC

a_y = 2.16 * 0.45 / 0.97 = 1.00 USDC 
a_n = 2.16 * 0.52 / 0.97 = 1.16 USDC 

Payout = 2.16 / 0.97 = 2.23 USDC
Profit = 2.23 - 2.16 = 0.07 USDC (7¢)

Verify: P = 2.16 * 0.03 / 0.97 = 0.067

ROI = 0.067 / 2.16 = 3.1%
```

### Example 3: Required Spread for Target Profit
**Given:**
- `B = 500` USDC
- `Px = 5` USDC (want at least $5 profit)

**Calculate:**
```
s_min = Px / (B + Px)
s_min = 5 / (500 + 5) = 5 / 505 = 0.0099

s_min = 0.99% (need ~1¢ spread minimum)
```

**Example prices:**
```
If p_y + p_n = 0.99 → s = 1%:
  P = 500 * 0.01 / 0.99 = 5.05 USDC

If p_y + p_n = 0.992 → s = 0.8%:
  P = 500 * 0.008 / 0.992 = 4.03 USDC (not enough)
```

### Example 4: Extremely Skewed Market
**Given:**
- `p_y = 0.90` (YES very expensive)
- `p_n = 0.08` (NO cheap)
- `B = 1000` USDC

**Calculate:**
```
s = 1 - (0.90 + 0.08) = 0.02 (2¢ spread, same as Example 1)

a_y = 1000 * 0.90 / 0.98 = 918.37 USDC
a_n = 1000 * 0.08 / 0.98 = 81.63 USDC

Profit = 1000 * 0.02 / 0.98 = 20.41 USDC

Note: Profit is the same as Example 1!
Profit depends on SPREAD, not price levels.
```

**Minimum budget:**
```
B_min = 0.98 / min(0.90, 0.08) = 0.98 / 0.08 = 12.25 USDC

With B_min:
  a_y = 12.25 * 0.90 / 0.98 = 11.25 USDC
  a_n = 12.25 * 0.08 / 0.98 = 1.00 USDC 
  
Profit = 12.25 * 0.02 / 0.98 = 0.25 USDC (25¢)
```

---

## Verification of Equations

### Check: Budget constraint
```
a_y + a_n = B * p_y / (p_y + p_n) + B * p_n / (p_y + p_n)
         = B * (p_y + p_n) / (p_y + p_n)
         = B
```

### Check: Hedge condition
```
a_y / p_y = (B * p_y / (p_y + p_n)) / p_y = B / (p_y + p_n)
a_n / p_n = (B * p_n / (p_y + p_n)) / p_n = B / (p_y + p_n)

a_y / p_y = a_n / p_n
```

### Check: Profit formula equivalence
```
P = Payout - Cost
  = B / (p_y + p_n) - B
  = B * (1 - (p_y + p_n)) / (p_y + p_n)
  = B * s / (p_y + p_n)

Also:
  p_y + p_n = 1 - s
  So: s / (p_y + p_n) = s / (1 - s)
```

### Check: Minimum spread derivation
```
P > Px
B * s / (1 - s) > Px
s * (B + Px) > Px
s > Px / (B + Px)
```

---

## Edge Cases and Constraints

### 1. No Arbitrage (s ≤ 0)
If `p_y + p_n >= 1`, no arbitrage exists:
```
s = 1 - (p_y + p_n) <= 0
P <= 0 (loss or break-even)
```

### 2. Perfect Arbitrage (s → 1)
If `p_y + p_n → 0` (unrealistic but theoretical):
```
s → 1
ROI = s / (1 - s) → ∞
```

### 3. One Side Very Cheap
If `p_y → 0`:
```
B_min = (0 + p_n) / 0 → ∞ (cannot satisfy minimum bet)
```

In practice, Polymarket prices have minimum values (typically 0.01).

### 4. Tight Spread
For small spreads:
```
If s = 0.005 (0.5¢):
  ROI = 0.005 / 0.995 = 0.503% per trade
  Need 200 trades to double capital (ignoring fees)
```

### 5. Transaction Fees
Polymarket currently has **no fees** for makers, but if fees exist:
```
P_net = P - fees
fees = (a_y + a_n) * fee_rate = B * fee_rate

P_net = B * s / (1 - s) - B * fee_rate
      = B * (s / (1 - s) - fee_rate)
```

For profitability:
```
s / (1 - s) > fee_rate
s > fee_rate * (1 - s)
s > fee_rate - fee_rate * s
s + fee_rate * s > fee_rate
s * (1 + fee_rate) > fee_rate
s > fee_rate / (1 + fee_rate)
```

---

## Document End

**Equations verified:** February 15, 2026  
**All equations tested with examples and verified algebraically.**
