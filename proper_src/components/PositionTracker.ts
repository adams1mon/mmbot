import { EventEmitter } from "node:events";
import { UserOrderFeed } from "./UserOrderFeed.ts";

export class PositionTracker extends EventEmitter {

  // TODO: track orders/filled orders separately as positions

  longPositions = 0;
  shortPositions = 0;
  totalFills = 0;

  orders: any = {};

  sentUnconfirmedLongs = 0;
  sentUnconfirmedShorts = 0;

  constructor() {
    super();
  }

  subscribeToUserOrders(userFeed: UserOrderFeed) {
    userFeed.addListener("order", (msg: any) => {
      if (msg.type === "PLACEMENT") {
        // save for the first time
        this.orders[msg.id] = msg;

        if (msg.side === "BUY") {
          this.longPositions += msg.size;
          this.sentUnconfirmedLongs -= msg.size;
        } else {
          this.shortPositions += msg.size;
          this.sentUnconfirmedShorts -= msg.size;
        }

        console.log("order PLACEMENT received ", msg.id);
      } else if (msg.type === "UPDATE") {
        // update the order, the size_matched should show the 
        // cumulative size as per the docs
        this.orders[msg.id] = msg;
        console.log("order UPDATE received ", msg.id);

        // const event = {
        //   position: this.position,
        //   totalFills: this.totalFills,
        //   lastFillSide: side,
        //   timestamp: Date.now()
        // };

        // this.emit('position-update', event);
      } else if (msg.type === "CANCELLATION") {
        delete this.orders[msg.id];
        console.log("order CANCELLATION received ", msg.id);
      }
      // this.handleFill(msg);
    });
  }

  sendClientLong(size: number) {
    this.sentUnconfirmedLongs += size;
  }

  sendClientShort(size: number) {
    this.sentUnconfirmedShorts += size;
  }

  getOrders() {
    return this.orders;
  }

  // private handleFill(message: any): void {
  //   const side = message.side; // 'BUY' or 'SELL'
  //   const size = parseFloat(message.size);

  //   // // Update position
  //   // if (side === 'BUY') {
  //   //   this.position += size;
  //   // } else {
  //   //   this.position -= size;
  //   // }

  //   console.log(`[PositionTracker] Fill: ${side} ${size}, Position: ${this.position}, Total fills: ${this.totalFills}`);

  //   // Emit position update event
  //   const event: PositionUpdateEvent = {
  //     position: this.position,
  //     totalFills: this.totalFills,
  //     lastFillSide: side,
  //     timestamp: Date.now()
  //   };

  //   this.emit('position-update', event);
  // }
}