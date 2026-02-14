
async function testmain() {

  const btcMarket = "https://gamma-api.polymarket.com/markets?slug=btc-updown-15m"

  const seconds = Date.now() / 1000;
  console.log(seconds);

  // 1769625574692
  // 1769623200

  const m15 = 15 * 60;
  const roundedSeconds = Math.floor(seconds / m15) * m15;

  console.log(roundedSeconds);
  // console.log(roundedSeconds + m15);
  // console.log(roundedSeconds + m15 * 2);

  const url = `${btcMarket}-${roundedSeconds}`;

  const response = await fetch(url);
  const data = await response.json();

  console.log(data);

  // find out liquidity & volume & price midpoints

  const market = data[0];
  const liq = market.liquidityNum;
  const volume = market.volumeNum;
  const tokenIds = await JSON.parse(market.clobTokenIds);
  const yesTokenId = tokenIds[0];
  const noTokenId = tokenIds[1];

  console.log(liq);
  console.log(volume);
  console.log(yesTokenId);
  console.log(noTokenId);

  // get order book summary for up/down tokens
  // 'https://clob.polymarket.com/book?token_id=75886083969522355468909611348489873864653010627040469602585904722797929489855'
  const orderBookUrl = "https://clob.polymarket.com/book?token_id=";
  const orderBookUrlYes = `${orderBookUrl}${yesTokenId}`;
  const orderBookUrlNo = `${orderBookUrl}${noTokenId}`;

  const orderBookResponseYes = await fetch(orderBookUrlYes);
  const orderBookDataYes = await orderBookResponseYes.json();
  const bidLiqYes = orderBookDataYes.bids.reduce((acc, bid) => acc + Number(bid.size), 0);
  const askLiqYes = orderBookDataYes.asks.reduce((acc, ask) => acc + Number(ask.size), 0);

  const orderBookResponseNo = await fetch(orderBookUrlNo);
  const orderBookDataNo = await orderBookResponseNo.json();
  const bidLiqNo = orderBookDataNo.bids.reduce((acc, bid) => acc + Number(bid.size), 0);
  const askLiqNo = orderBookDataNo.asks.reduce((acc, ask) => acc + Number(ask.size), 0);

  console.log(orderBookDataYes);
  console.log(orderBookDataNo);

  console.log("============= ORDER BOOK YES =============");
  console.log(bidLiqYes);
  console.log(askLiqYes);

  console.log("============= ORDER BOOK NO =============");
  console.log(bidLiqNo);
  console.log(askLiqNo);

}

testmain();