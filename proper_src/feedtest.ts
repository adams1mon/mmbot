import { LiveDataFeed } from "./components/LiveDataFeed.ts";
import { UserOrderFeed } from "./components/UserOrderFeed.ts";
import { config } from "./config.ts";

const feed = new LiveDataFeed();

// feed.addListener("order", (msg: any) => {
//   console.log("order", msg);
// });

// feed.addListener("trade", (msg: any) => {
//   console.log("trade", msg);
// });


try {
  // feed.connect([]);

  // feed.subscribe({
  //   topic: "clob_user",
  //   type: "*",
  //   clob_auth: {
  //     key: config.apiKey,
  //     secret: config.apiSecret,
  //     passphrase: config.apiPassphrase,
  //   },
  // });

  // get the current 15m market

  const m15 = 15 * 60 * 1000;
  // const s5 = 5 * 1000;
  let prevInterval = 0;
  let interval = 0;

  feed.onMessageCustom = (msg: any) => {
    console.log("message", msg);

    if (msg.payload?.timestamp) {
      prevInterval = interval;
      interval = Math.floor(msg.payload.timestamp / m15) * m15;

      if (prevInterval != interval) {
        console.log("interval switch!!!", new Date(prevInterval).toISOString(), new Date(interval).toISOString());
      }
    }
  };

  feed.onConnect = (feed: LiveDataFeed) => {
    console.log("connected");

    feed.subscribe({
      subscriptions: [{
        // topic: "crypto_prices",
        topic: "crypto_prices_chainlink",
        type: "update",
        // filters: `{"symbol":"btcusdt"}`,
        filters: `{"symbol":"btc/usd"}`,
        // filters: "",
      }]
    });

  };

  feed.connect();


} catch (error) {
  console.error("Error connecting to feed:", error);
}