import { ClobClient, OrderType, Side } from "@polymarket/clob-client";
import { PositionTracker } from "./PositionTracker.ts";
import { RiskManager } from "./RiskManager.ts";
import { PricingEngine } from "./PricingEngine.ts";

export class QuoteManager {
  private client;
  private positionTracker;
  private riskManager;
  private tickSize: string;
  private marketOrders: boolean;
  private dryRun: boolean;

  private initialSent: boolean = false;

  constructor(
    positionTracker: PositionTracker,
    client: ClobClient,
    riskManager: RiskManager,
    tickSize: string,
    marketOrders: boolean = false,
    dryRun: boolean = false
  ) {
    this.client = client;
    this.positionTracker = positionTracker;
    this.riskManager = riskManager;
    this.tickSize = tickSize;
    this.marketOrders = marketOrders;
    this.dryRun = dryRun;
  }

  subscribeToTargetQuote(pricingEngine: PricingEngine) {
    pricingEngine.on(PricingEngine.targetQuoteEventName, async (event: any) => {
      // await this.onTargetQuote(event);
      await this.simpleSend(event);
    });
  }

  async simpleSend(event: any): Promise<void> {
    if (this.initialSent) {
      console.log("[QuoteManager] Initial orders already sent");
      return;
    }
    if (!this.riskManager.canTrade(event)) {
      return;
    }
    this.initialSent = true;
    if (!this.dryRun) {
      await this.sendInitialOrders(event, this.marketOrders);
    }
  }

  async onTargetQuote(event: any): Promise<void> {
    // TODO: we can have the following problem:
    // when best_bid_ask messages are constantly churning in, 
    // we are cancelling and creating new orders all the time,
    // which might not give enough time for them to be filled.
    // concurrency issues:

    // 1. two orders placed, none get filled before new best_bid_ask -> we keep cancelling and creating new orders
    // 2. one gets filled before new best_bid_ask -> we cancel the other and quote the new best_bid_ask
    // 3. both get filled before new best_bid_ask -> don't quote because there are no pending orders

    // what if order gets filled while we are cancelling it?
    // 1. two orders placed, cancelling them, both get filled -> cancels fail(?) - not sure at all here,
    //    if cancel fails -> we end up with 2 filled orders, new ones won't be sent bc. 

    if (this.positionTracker.sentUnconfirmedLongs > 0 || this.positionTracker.sentUnconfirmedShorts > 0) {
      console.log(`[QuoteManager] Unconfirmed orders exist, skipping`);
      return;
    }

    const orders = Object.values(this.positionTracker.getOrders());

    // decide to put up initial orders or to modify existing ones

    const filledLongs = orders.filter((order: any) => order.side === Side.BUY && order.size_matched > 0);
    const filledShorts = orders.filter((order: any) => order.side === Side.SELL && order.size_matched > 0);
    const pendingLongs = orders.filter((order: any) => order.side === Side.BUY && order.size_matched === 0);
    const pendingShorts = orders.filter((order: any) => order.side === Side.SELL && order.size_matched === 0);

    if (filledLongs.length > 0 && filledShorts.length > 0) {
      console.log(`[QuoteManager] Filled longs (${filledLongs.length}), filled shorts (${filledShorts.length}), cancelling all orders, returning`);

      // if we have client sent unconfirmed orders, we need to wait for them to be placed, 
      // then cancel them
      // should happen on next best_bid_ask message

      await this.client.cancelAll();

      // TODO: get all open positions and liquidate

      // await this.client.getOpenOrders();
      return;
    }

    // TODO: killswitch that sells everything at market and stops?

    // TODO: we need client side states that roughly match the server side states
    // e.g. client_placed, confirmation would be the placement message from the server,
    // client_cancelled, confirmation would be the cancellation message from the server,
    // update message from the server when order is (partially) matched

    // TODO: cancel all orders anyways, regardless of how many are filled or pending.
    // Then check the order status to see if any got filled in the meantime.
    // Send new orders based on the new order status.

    if (filledLongs.length === 0 && filledShorts.length === 0 && pendingLongs.length === 0 && pendingShorts.length === 0) {
      // no filled orders, cancel all and send new orders
      // this means we only have pending orders

      // Check risk before sending
      if (!this.riskManager.canTrade(event)) {
        console.log('[QuoteManager] Risk manager blocked trading');
        return;
      }

      console.log(`[QuoteManager] no filled orders, cancelling all and sending new orders`);
      await this.client.cancelAll();

      // send initial orders
      await this.sendInitialOrders(event);

    } else {
      // there are some filled orders

      // const longs = orders.filter((order: any) => order.side === "BUY");
      // const shorts = orders.filter((order: any) => order.side === "SELL");

      const filledLongs = orders.filter((order: any) => order.side === Side.BUY && order.size_matched > 0);
      const filledShorts = orders.filter((order: any) => order.side === Side.SELL && order.size_matched > 0);

      if (filledLongs.length > filledShorts.length) {
        // TODO: cancel pending long orders - can there be any?
        // TODO: quote (modify) sells matching the filled longs
        // TODO: cancel sells corresponding to cancelled pending longs - can there be any?

        console.log(`[QuoteManager] detected ${filledLongs.length} filled longs, cancelling all orders`);
        await this.client.cancelAll();

        // liquidation step, don't check risk here
        const sellOrderParams = {
          tokenID: event.assetId,
          price: event.targetAskPrice,
          size: event.targetSize,
          side: Side.SELL
        };
        console.log(`[QuoteManager] sending new sell order with params `, sellOrderParams);

        if (!this.dryRun) {
          this.positionTracker.sentUnconfirmedShorts++;
          const sellOrder = await this.client.createAndPostOrder(
            sellOrderParams,
            {
              tickSize: this.tickSize as any,
              negRisk: false
            },
            OrderType.GTC
          );
          console.log(`[QuoteManager] sent new sell order `, sellOrder);
        }
      } else if (filledShorts.length > filledLongs.length) {

        console.log(`[QuoteManager] detected ${filledShorts.length} filled shorts, cancelling all orders`);
        await this.client.cancelAll();

        const buyOrderParams = {
          tokenID: event.assetId,
          price: event.targetBidPrice,
          size: event.targetSize,
          side: Side.BUY
        };
        console.log(`[QuoteManager] sending new buy order with params `, buyOrderParams);

        if (!this.dryRun) {
          this.positionTracker.sentUnconfirmedLongs++;
          const buyOrder = await this.client.createAndPostOrder(
            buyOrderParams,
            {
              tickSize: this.tickSize as any,
              negRisk: false
            },
            OrderType.GTC
          );
          console.log(`[QuoteManager] sent new buy order `, buyOrder);
        }
      }
    }
  }

  private async sendInitialOrders(quote: any, market: boolean = false): Promise<void> {
    console.log('[QuoteManager] Sending initial buy and sell orders');

    const buyOrderParams = {
      tokenID: quote.assetId,
      price: quote.targetBidPrice,
      size: quote.targetSize,
      side: Side.BUY
    };
    console.log(`[QuoteManager] sending new limit buy order with params `, buyOrderParams);

    if (!this.dryRun) {
      this.positionTracker.sentUnconfirmedLongs++;
      if (market) {
        const buyOrder = await this.client.createAndPostMarketOrder(
          {
            amount: quote.targetSize,
            side: Side.BUY,
            tokenID: quote.assetId,
          },
          {
            tickSize: this.tickSize as any,
            negRisk: false
          },
          OrderType.FOK
        );
        console.log(`[QuoteManager] sent new market buy order `, buyOrder);
      } else {
        const buyOrder = await this.client.createAndPostOrder(
          buyOrderParams,
          {
            tickSize: this.tickSize as any,
            negRisk: false
          },
          OrderType.GTC
        );
        console.log(`[QuoteManager] sent new limit buy order `, buyOrder);
      }
    }

    const sellOrderParams = {
      tokenID: quote.assetId,
      price: quote.targetAskPrice,
      size: quote.targetSize,
      side: Side.SELL
    };
    console.log(`[QuoteManager] sending new limit sell order with params `, sellOrderParams);

    if (!this.dryRun) {
      this.positionTracker.sentUnconfirmedShorts++;
      if (market) {
        const sellOrder = await this.client.createAndPostMarketOrder(
          {
            amount: quote.targetSize,
            side: Side.SELL,
            tokenID: quote.assetId,
          },
          {
            tickSize: this.tickSize as any,
            negRisk: false
          },
          OrderType.FOK
        );
        console.log(`[QuoteManager] sent new market sell order `, sellOrder);
      } else {
        const sellOrder = await this.client.createAndPostOrder(
          sellOrderParams,
          {
            tickSize: this.tickSize as any,
            negRisk: false
          },
          OrderType.GTC
        );
        console.log(`[QuoteManager] sent new limit sell order `, sellOrder);
      }
    }
  }
}