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
  | { destination: "fallguard_result"; assessmentId: string; notificationId: string | null };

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
  const bookingId = bookingIdOf(data);
  if (!bookingId) return null;
  return { bookingId, notificationId: id, destination: "booking" };
}
