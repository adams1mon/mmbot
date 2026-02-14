import fs from 'fs';
import { config } from "./config.ts";


const ping_interval_ms = 9800;
const custom_feature_enabled = true;

async function testmain() {

  // test the websocket feeds, both user and market

  // market first
  // no authentication required
  // 

  // get the current 15m market
  const seconds = Date.now() / 1000;
  const m15 = 15 * 60;
  const roundedSeconds = Math.floor(seconds / m15) * m15;

  const marketUrl = `https://gamma-api.polymarket.com/markets?slug=btc-updown-15m-${roundedSeconds}`;
  const response = await fetch(marketUrl);
  const data = await response.json();
  const market = data[0];
  // const liq = market.liquidityNum;
  // const volume = market.volumeNum;
  const tokenIds = await JSON.parse(market.clobTokenIds);


  market_ws(tokenIds);

  // user_ws(tokenIds);
}

async function market_ws(tokenIds) {

  const yesTokenId = tokenIds[0];
  const noTokenId = tokenIds[1];

  // get these from the gamma api
  const asset_ids = [
    yesTokenId,
    // noTokenId,
  ];
  let channel = "market";

  const marketEventsUrl = "wss://ws-subscriptions-clob.polymarket.com/ws/" + channel;
  const ws = new WebSocket(marketEventsUrl);

  ws.addEventListener('open', event => {
    // choose the market channel
    const open_message = {
      "assets_ids": asset_ids,
      "type": channel,
      "custom_feature_enabled": custom_feature_enabled,
    }
    ws.send(JSON.stringify(open_message));
    console.log(`connection established to ${channel} channel`);

    // send PING messages to maintain the connection
    // gets destroyed at exit when memory gets unloaded
    setInterval(() => ws.send("PING"), ping_interval_ms);
  });

  const messages = {};

  // listen for market events on the asset ids

  // event types to handle
  // determine type: if array -> check event_type of items,
  // likely "book" events

  // book -> array of order book events for all tracked asset ids
  // price_change -> object of price changes for all assets, latest trades,
  // contains price, best bid, best ask
  // tick_size -> min tick size of the market changes, happens if 
  // price > 0.96 or price < 0.04
  // last_trade_price -> last matched price between a maker and taker, creating a trade

  // with custom_feature_enabled flag
  // best_bid_ask -> best prices change; we could track these and modify our order??
  // new_market -> new market in a series
  // market_resolved

  ws.addEventListener('message', event => {
    if (event.data === "PONG") return;

    const msg = JSON.parse(event.data);

    const l = 2;
    const type = msg["event_type"];

    if (type === "best_bid_ask") {
      messages[type] = [msg];
      exit();
    } else {
      return;
    }

    // if (type === undefined) {
    //   if (Array.isArray(msg)) {
    //     const t = msg[0]["event_type"];
    //     let key = t || "no_event_type";
    //     if (messages[key]) {
    //       messages[key].push(msg);
    //     } else {
    //       messages[key] = [msg];
    //     }
    //   }
    // } else {
    //   if (messages[type]?.length < l) {
    //     console.log("pushing ", type, " len ", messages[type].length);
    //     messages[type].push(msg)
    //   } else {
    //     console.log("creating ", type);
    //     messages[type] = [msg];
    //   }
    // }

    // for (const t in messages) {
    //   if (messages[t].length < l) {
    //     console.log("need more samples for ", t);
    //     // need more samples
    //     return;
    //   }
    // }

    ws.close();
    exit();
  });

  // Executes when the connection is closed, providing the close code and reason.
  ws.addEventListener('close', event => {
    console.log('connection closed:', event.code, event.reason);
  });

  // Executes if an error occurs during the WebSocket communication.
  ws.addEventListener('error', error => {
    console.error('WebSocket error:', error);
  });

  process.addListener('SIGINT', () => {
    ws.close();
    exit();
  });

  function exit() {
    fs.writeFileSync('market_messages.json', JSON.stringify(messages));
    process.exit(0);
  }
}

async function user_ws(tokenIds) {

  const yesTokenId = tokenIds[0];
  const noTokenId = tokenIds[1];

  // get these from the gamma api
  const asset_ids = [
    yesTokenId,
    // noTokenId,
  ];

  // get these from the gamma api
  let channel = "user";

  const userEventsUrl = "wss://ws-subscriptions-clob.polymarket.com/ws/" + channel;
  const ws = new WebSocket(userEventsUrl);

  ws.addEventListener('open', event => {
    // choose the market channel
    const open_message = {
      "markets": asset_ids,
      "type": channel,
      "auth": {
        "apiKey": config.apiKey,
        "secret": config.apiSecret,
        "passphrase": config.apiPassphrase,
      }
    }
    ws.send(JSON.stringify(open_message));
    console.log(`connection established to ${channel} channel`);

    // send PING messages to maintain the connection
    // gets destroyed at exit when memory gets unloaded
    setInterval(() => ws.send("PING"), ping_interval_ms);
  });

  const messages = {};

  // event types to handle
  // trade -> 
  //    market order is matched - MATCHED
  //    limit order is included in a trade - MATCHED
  //    other status changes - MINED, CONFIRMED, RETRYING, FAILED 

  // order ->
  //    placed - PLACEMENT
  //    updated (some of it is matched) - UPDATE
  //    cancelled - CANCELLATION

  ws.addEventListener('message', event => {
    if (event.data === "PONG") return;

    const msg = JSON.parse(event.data);

    const type = msg["event_type"];

    const arr = messages[type];
    if (arr) {
      arr.push(msg);
    } else {
      messages[type] = [msg];
    }

    console.log(msg);

    ws.close();
    exit();
  });

  // Executes when the connection is closed, providing the close code and reason.
  ws.addEventListener('close', event => {
    console.log('connection closed:', event.code, event.reason);
  });

  // Executes if an error occurs during the WebSocket communication.
  ws.addEventListener('error', error => {
    console.error('WebSocket error:', error);
  });

  process.addListener('SIGINT', () => {
    ws.close();
    exit();
  });

  function exit() {
    fs.writeFileSync('user_messages.json', JSON.stringify(messages));
    process.exit(0);
  }
}


testmain();

// from websocket import WebSocketApp
// import json
// import time
// import threading

// MARKET_CHANNEL = "market"
// USER_CHANNEL = "user"


// class WebSocketOrderBook:
//     def __init__(self, channel_type, url, data, auth, message_callback, verbose):
// self.channel_type = channel_type
// self.url = url
// self.data = data
// self.auth = auth
// self.message_callback = message_callback
// self.verbose = verbose
// furl = url + "/ws/" + channel_type
// self.ws = WebSocketApp(
//   furl,
//   on_message = self.on_message,
//   on_error = self.on_error,
//   on_close = self.on_close,
//   on_open = self.on_open,
// )
// self.orderbooks = {}

//     def on_message(self, ws, message):
// print(message)
// pass

//     def on_error(self, ws, error):
// print("Error: ", error)
// exit(1)

//     def on_close(self, ws, close_status_code, close_msg):
// print("closing")
// exit(0)

//     def on_open(self, ws):
// if self.channel_type == MARKET_CHANNEL:
//   ws.send(json.dumps({ "assets_ids": self.data, "type": MARKET_CHANNEL }))
//         elif self.channel_type == USER_CHANNEL and self.auth:
// ws.send(
//   json.dumps(
//     { "markets": self.data, "type": USER_CHANNEL, "auth": self.auth }
//   )
// )
//         else:
// exit(1)

// thr = threading.Thread(target = self.ping, args = (ws,))
// thr.start()


//     def subscribe_to_tokens_ids(self, assets_ids):
// if self.channel_type == MARKET_CHANNEL:
//   self.ws.send(json.dumps({ "assets_ids": assets_ids, "operation": "subscribe" }))

//     def unsubscribe_to_tokens_ids(self, assets_ids):
// if self.channel_type == MARKET_CHANNEL:
//   self.ws.send(json.dumps({ "assets_ids": assets_ids, "operation": "unsubscribe" }))


//     def ping(self, ws):
// while True:
//   ws.send("PING")
// time.sleep(10)

//     def run(self):
// self.ws.run_forever()


// if __name__ == "__main__":
//   url = "wss://ws-subscriptions-clob.polymarket.com"
// #Complete these by exporting them from your initialized client.
//   api_key = ""
// api_secret = ""
// api_passphrase = ""

// asset_ids = [
//   "109681959945973300464568698402968596289258214226684818748321941747028805721376",
// ]
// condition_ids = [] # no really need to filter by this one

// auth = { "apiKey": api_key, "secret": api_secret, "passphrase": api_passphrase }

// market_connection = WebSocketOrderBook(
//   MARKET_CHANNEL, url, asset_ids, auth, None, True
// )
// user_connection = WebSocketOrderBook(
//   USER_CHANNEL, url, condition_ids, auth, None, True
// )

// market_connection.subscribe_to_tokens_ids(["123"])
//     # market_connection.unsubscribe_to_tokens_ids(["123"])

// market_connection.run()
//     # user_connection.run()