import { UserOrderFeed2, UserOrderFeed } from "./components/UserOrderFeed.ts";
import { config } from "./config.ts";

// const feed = new UserOrderFeed2({
const feed = new UserOrderFeed({
  key: config.apiKey,
  secret: config.apiSecret,
  passphrase: config.apiPassphrase
});

// feed.addListener("order", (msg: any) => {
//   console.log("order", msg);
// });

// feed.addListener("trade", (msg: any) => {
//   console.log("trade", msg);
// });


try {
  feed.connect([]);
} catch (error) {
  console.error("Error connecting to feed:", error);
}