import type { Schemas } from "@oakly/api-client";

import { api } from "@/src/api/client";
import { unwrap } from "@/src/api/unwrap";
import type { CreatedPackageOrder, OrderVerify, PackageOrder } from "@/src/domain/packageOrders";
import type { PaymentChannel } from "@/src/domain/paymentMethods";

export const packageOrdersService = {
  /**
   * Makes the order and the Paystack link. The same `idempotency_key` and request again is the SAME order (200), so a retry or a
   * double tap never makes a second one. `payment_url` is null (with `payment_error`) when Paystack would not start the payment.
   */
  async create(body: Schemas["OrderCreateIn"]): Promise<CreatedPackageOrder> {
    return unwrap(api.POST("/api/v1/packages/orders", { body }));
  },

  /** The patient's orders, newest first. */
  async list(): Promise<PackageOrder[]> {
    const page = await unwrap(api.GET("/api/v1/packages/orders", { params: { query: { limit: 100, offset: 0 } } }));
    return page.items;
  },

  async get(id: string): Promise<PackageOrder> {
    return unwrap(api.GET("/api/v1/packages/orders/{order_id}", { params: { path: { order_id: id } } }));
  },

  /** The Pay-now link of an unpaid order (it survives an app restart). `channels` is only used when a new link has to be made. */
  async paymentLink(id: string, channel?: PaymentChannel): Promise<PackageOrder> {
    return unwrap(api.POST("/api/v1/packages/orders/{order_id}/payment-link", { params: { path: { order_id: id } }, body: channel ? { channels: [channel] } : undefined }));
  },

  /** Asks the server to check with Paystack and settle the order if it was paid. Asking again, or after the webhook, changes nothing. */
  async verify(id: string): Promise<OrderVerify> {
    return unwrap(api.POST("/api/v1/packages/orders/{order_id}/verify-payment", { params: { path: { order_id: id } } }));
  },
};
