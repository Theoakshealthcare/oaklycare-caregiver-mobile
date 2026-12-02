import type { Schemas } from "@oakly/api-client";

import { utcIso } from "./dates";

/** One row of the notification feed, as the screen reads it. */
export interface AppNotification {
  id: string;
  /** Open set: an unknown value is shown with its own title and body and the generic icon. */
  type: string;
  title: string;
  body: string;
  /** ISO, with a zone (the backend sends none; see `utcIso`). */
  createdAt: string;
  read: boolean;
  /** The booking this notice is about, when it points at one the app can open. */
  bookingId: string | null;
  /** The FallGuard result this notice is about ("a clinician reviewed your result"), when it points at one. */
  fallguardAssessmentId: string | null;
  /** The care package order this notice is about (renewal, cancel, refund), when it points at one. */
  packageOrderId: string | null;
}

type NotificationOut = Schemas["NotificationOut"];

/** Only `target: "booking_detail"` with a string `booking_id` opens a booking; anything else stays on the list. */
export function bookingIdOf(data: unknown): string | null {
  if (!data || typeof data !== "object") return null;
  const { target, booking_id: bookingId } = data as { target?: unknown; booking_id?: unknown };
  return target === "booking_detail" && typeof bookingId === "string" && bookingId.length > 0 ? bookingId : null;
}

/** Only `target: "fallguard_result"` with a string `assessment_id` opens a FallGuard result. The feed row has no booking id. */
export function fallguardAssessmentIdOf(data: unknown): string | null {
  if (!data || typeof data !== "object") return null;
  const { target, assessment_id: id } = data as { target?: unknown; assessment_id?: unknown };
  return target === "fallguard_result" && typeof id === "string" && id.length > 0 ? id : null;
}

/** Notices about a care package whose push carries `type` and `order_id` but no `target` (the renewal push). */
const PACKAGE_PUSH_TYPES = new Set(["package_renewal", "package_cancelled", "refund_started", "refund_completed", "refund_needs_bank_details"]);

/**
 * `target: "package_order"` with a string `order_id` opens that package (the renewal notice, the cancel and refund notices). A push of
 * one of the package types carries no `target`, only `type` and `order_id`, and opens it too.
 */
export function packageOrderIdOf(data: unknown): string | null {
  if (!data || typeof data !== "object") return null;
  const { target, type, order_id: id } = data as { target?: unknown; type?: unknown; order_id?: unknown };
  const aboutPackage = target === "package_order" || (target === undefined && typeof type === "string" && PACKAGE_PUSH_TYPES.has(type));
  return aboutPackage && typeof id === "string" && id.length > 0 ? id : null;
}

export function toNotification(item: NotificationOut): AppNotification {
  return {
    id: item.id,
    type: item.type,
    title: item.title,
    body: item.body,
    createdAt: utcIso(item.created_at),
    read: item.read_at !== null && item.read_at !== undefined,
    bookingId: bookingIdOf(item.data),
    fallguardAssessmentId: fallguardAssessmentIdOf(item.data),
    packageOrderId: packageOrderIdOf(item.data),
  };
}

/** What a tap on a push carries. Unlike the feed row, `type` and the notification id live INSIDE `data` here. */
export type PushTap =
  | {
      destination: "booking" | "chat";
      bookingId: string;
      notificationId: string | null;
    }
  /** "A clinician has reviewed your result": opens that FallGuard result. */
  | { destination: "fallguard_result"; assessmentId: string; notificationId: string | null }
  /** A care package notice (renewal, cancel, refund): opens that package. */
  | { destination: "package_order"; orderId: string; notificationId: string | null };

/**
 * A chat message push is `{ type: "chat_message", booking_id }` (no `target`) and opens that booking's chat. Everything else
 * opens a booking only with `target: "booking_detail"`; anything the app does not know stays where it is.
 */
export function parsePushTap(data: unknown): PushTap | null {
  if (!data || typeof data !== "object") return null;
  const { notification_id: notificationId, type, booking_id: chatBookingId } = data as { notification_id?: unknown; type?: unknown; booking_id?: unknown };
  const id = typeof notificationId === "string" && notificationId.length > 0 ? notificationId : null;
  if (type === "chat_message" && typeof chatBookingId === "string" && chatBookingId.length > 0) {
    return { bookingId: chatBookingId, notificationId: id, destination: "chat" };
  }
  const assessmentId = fallguardAssessmentIdOf(data);
  if (assessmentId) return { destination: "fallguard_result", assessmentId, notificationId: id };
  const orderId = packageOrderIdOf(data);
  if (orderId) return { destination: "package_order", orderId, notificationId: id };
  const bookingId = bookingIdOf(data);
  if (!bookingId) return null;
  return { bookingId, notificationId: id, destination: "booking" };
}
