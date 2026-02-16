
## Polymarket's rules
Notes to craft a profitable market making algorithm

- A market is an event we can bet on. 
- We can bet on a yes or a no outcome. The yes/no shares we hold are called tokens.
- There's no shorting: we can't sell tokens until we don't buy them.
We must have a token balance from which we can sell.
- We mainly want to use 2 order types: limit (GTC - good till cancelled) 
and market (FOK - fill or kill).
- Limit orders have a minimum order size of 5 shares/tokens usually. 
- There are fractional shares.
- When buying market, we must buy at least 1 usd value. The market price will
specify how many shares we get.
- When selling market, we specify how many shares we want to sell. We must sell at least 1 share.

## Market making strategy

- Since we can't buy and sell limit at the same time (we can't use a limit or market sell until we have the shares in our account), we first need to buy the tokens.
  - We can use a market buy to buy the tokens
  - We can use a limit buy to buy the tokens, but we need to wait for it to get filled before we can sell them. We might get a better price(? - questionable, when it's filled price is moving against us).
  - Once we have tokens, we can use a limit sell to sell them. In this case we must have at least 5 shares, otherwise we can't use a limit order.
  - We can use a market sell to sell the tokens, we need at least 1 share in this case.
  
- Market makers put buys and sells on both sides. We can do this by buying yes and no at the same time, using market or limit orders. 

- If we manage to buy both yes and no and fill the same amount of shares, we win on the spread between them, regardless of the outcome.
  - If there's a difference in the share counts, there will be an asymmetric chance of winning/losing.

- We might also scan the next markets (15m markets open sooner so there will be liquidity when the market actually starts), and set limit orders for them: yes buy limit + no buy limit. If both get filled we win on the spread between them, regardless of the outcome. If only one gets filled - and one WILL get filled, because the market will resolve to yes/no either way - we win if it's in the right direction or lose if it's in the wrong direction.

### Another idea
- when future 15m markets open, try to buy yes at market for a very low price, then set limit sells around 0.5 to sell when market opens

## Plan to test market making
- listen to user order events
- new command to send buy limit for certain order size below market price with a specified spread
- listen to user order events, see if order is filled -> we need ALL orders matched to send an equivalent limit sell

- OR we can set a price monitor and buy market for 1 usd when it's reached, then sell market all shares  -> fractional shares can't be sold ??? 

- for some reason the user order feed doesn't return any updates

## How do we track orders if there is no user order feed?
- we 