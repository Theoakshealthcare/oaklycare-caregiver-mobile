import type { Schemas } from "@oakly/api-client";

import { api } from "@/src/api/client";
import { unwrap } from "@/src/api/unwrap";
import type { CancelPreview } from "@/src/domain/packageLifecycle";
import type { Unfilled } from "@/src/domain/packageUnfilled";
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

  /**
   * `GET /packages/orders/{id}/cancellation-preview`: read-only. When care ends, the months used and unused, the suggested refund and
   * its working, or `can_cancel: false` with `blocked_code` / `blocked_message`. 404 `order_not_found` for another patient's order.
   */
  async cancellationPreview(id: string): Promise<CancelPreview> {
    return unwrap(api.GET("/api/v1/packages/orders/{order_id}/cancellation-preview", { params: { path: { order_id: id } } }));
  },

  /**
   * `POST /packages/orders/{id}/cancel`: care ends with the month that has started; a refund REQUEST is raised for a person to approve.
   * Idempotent (`outcome: "already_cancelled"` on a repeat). 409 `nothing_to_cancel` / `order_not_cancellable` / `renewal_paid`
   * (with `renewal_order_id`), 503 `payment_check_unavailable` (nothing changed).
   */
  async cancel(id: string, reason: string | null): Promise<Schemas["CancelResultOut"]> {
    return unwrap(api.POST("/api/v1/packages/orders/{order_id}/cancel", { params: { path: { order_id: id } }, body: reason ? { reason } : {} }));
  },

  /**
   * `GET /packages/orders/{id}/unfilled-slots`: read-only. Each month-1 carer/nurse place with the days it waited, when the patient
   * may cancel it and the refund that would suggest, plus the whole-package option (unfilled guide, 2.2).
   */
  async unfilled(id: string): Promise<Unfilled> {
    return unwrap(api.GET("/api/v1/packages/orders/{order_id}/unfilled-slots", { params: { path: { order_id: id } } }));
  },

  /**
   * `POST /packages/orders/{id}/slots/{slot_id}/cancel`: cancels a place nobody ever took, for the rest of the term; a refund REQUEST
   * is raised for Oakly to approve. Answers with the refreshed places. 409 `slot_filled` / `option_not_open` / `last_position` /
   * `refund_in_progress` / `try_again`. A repeat answers `outcome: "already_cancelled"`.
   */
  async cancelPlace(id: string, slotId: string, reason: string | null): Promise<Schemas["SlotCancelResultOut"]> {
    return unwrap(
      api.POST("/api/v1/packages/orders/{order_id}/slots/{slot_id}/cancel", { params: { path: { order_id: id, slot_id: slotId } }, body: reason ? { reason } : {} }),
    );
  },

  /**
   * `POST /packages/orders/{id}/cancel-unfilled`: cancels the whole package because nobody ever took any place. Same answer as the
   * ordinary cancel (the whole order, with its `cancellation`). 409 `option_not_open` / `slot_filled` / `refund_in_progress`.
   */
  async cancelUnfilled(id: string, reason: string | null): Promise<Schemas["CancelResultOut"]> {
    return unwrap(api.POST("/api/v1/packages/orders/{order_id}/cancel-unfilled", { params: { path: { order_id: id } }, body: reason ? { reason } : {} }));
  },
};
