import type { Schemas } from "@oakly/api-client";

import { api } from "@/src/api/client";
import { unwrap } from "@/src/api/unwrap";
import { entryFields, entryHeaders, type EntryMeta } from "@/src/services/carePlans.service";
import { packageOf, type PackageInfo } from "@/src/booking/packageModel";
import { seriesOfferOf, visitDayOf, type SeriesOffer, type VisitDayInfo } from "@/src/visit/seriesModel";

export type Booking = Schemas["BookingResponse"];
export type BookingStatus = Schemas["BookingStatus"];
export type ChatMessage = Schemas["ChatMessageResponse"];
export type BookingNote = Schemas["BookingNoteResponse"];

/** Values GET /booking/caregiver/bookings?status= accepts (backend guide, section 7). */
export type BookingListFilter = "new_requests" | BookingStatus;

/**
 * What the caregiver may see about a job they have NOT accepted yet.
 *
 * The backend already strips patient identity from offers (patient_details, condition and
 * special_instructions are null, the address is the area only), but the app does not rely on that:
 * the offer UI is built from this narrow type, so a patient field can never reach the screen even
 * if the server's offer view were to carry one by mistake.
 */
export interface Offer {
  id: string;
  serviceType: string;
  /** Null for an offer built from the home summary, which carries only `service_type`. */
  assistanceType: string | null;
  durationHours: number;
  scheduledDate: string;
  scheduledEndDate: string;
  /** "<city>, <state>", the only location shown before accepting. */
  area: string;
  /**
   * The caregiver's own answer to this offer, from the notification list: null while unanswered. Anything
   * else (declined, taken by someone else, cancelled, reassigned) means Accept/Decline must not be offered:
   * the backend refuses an accept after a decline (403 "You declined this offer").
   */
  response?: string | null;
  /** Set when the offer is a recurring booking (several visit days for one caregiver): what accepting commits to. */
  series?: SeriesOffer;
  /** Set when the offer is one slot of a paid care package: the badge, the term and the slot sentence (from the backend). */
  package?: PackageInfo;
}

/** `{ package }` for a care-package slot and nothing at all otherwise, so an ordinary offer object is exactly what it was. */
function packageField(source: { package?: unknown }): { package?: PackageInfo } {
  const info = packageOf(source);
  return info ? { package: info } : {};
}

/** `{ series }` for a recurring booking and nothing at all for an ordinary one, so an ordinary offer object is exactly what it was. */
function seriesField(recurrence: unknown): { series?: SeriesOffer } {
  const series = seriesOfferOf(recurrence);
  return series ? { series } : {};
}

export function toOffer(booking: Booking, response?: string | null): Offer {
  return {
    id: booking.id,
    serviceType: booking.service_type,
    assistanceType: booking.assistance_type,
    durationHours: booking.duration_hours,
    scheduledDate: booking.scheduled_date,
    scheduledEndDate: booking.scheduled_end_date,
    area: [booking.patient_city, booking.patient_state].filter(Boolean).join(", "),
    ...(response !== undefined ? { response } : {}),
    ...seriesField(booking.recurrence),
    ...packageField(booking),
  };
}

/** An offer from `open_offers` in GET /caregiver/home. It never had patient data to begin with. */
export function homeOfferToOffer(offer: Schemas["HomeOffer"]): Offer {
  return {
    id: offer.booking_id,
    serviceType: offer.service_type,
    assistanceType: null,
    durationHours: offer.duration_hours,
    scheduledDate: offer.scheduled_date,
    scheduledEndDate: offer.scheduled_end_date,
    area: [offer.area, offer.state].filter(Boolean).join(", "),
    ...seriesField(offer.recurrence),
    ...packageField(offer),
  };
}

export type BookingAction = "accept" | "decline";
export type VisitAction = "on_my_way" | "arrived" | "start" | "complete" | "cancel";

function byScheduledDate(a: Booking, b: Booking): number {
  return a.scheduled_date.localeCompare(b.scheduled_date);
}

export const bookingService = {
  listCaregiverBookings(filter: BookingListFilter) {
    return unwrap(api.GET("/api/v1/booking/caregiver/bookings", { params: { query: { status: filter } } }));
  },

  /** Jobs the caregiver has accepted and not finished: one call per status, merged soonest first. */
  async listActive(): Promise<Booking[]> {
    const statuses: BookingStatus[] = ["accepted", "en_route", "in_progress"];
    const lists = await Promise.all(statuses.map((s) => bookingService.listCaregiverBookings(s)));
    return lists.flat().sort(byScheduledDate);
  },

  /** Only for a booking assigned to this caregiver; an un-accepted offer answers 403 "Access denied". */
  getBooking(bookingId: string) {
    return unwrap(api.GET("/api/v1/booking/booking/{booking_id}", { params: { path: { booking_id: bookingId } } }));
  },

  /**
   * accept / decline. The response is an untyped raw booking dict in the schema; the app only
   * reads the new `status` from it and refetches the typed booking for everything else.
   */
  async act(
    bookingId: string,
    action: BookingAction | VisitAction,
    visitCode?: string,
    /** A recurring booking only: the day the app is showing (a staleness guard, see `visitDayParam`). */
    visitDay?: number,
  ): Promise<{
    status: string | null;
    arrivedAt: string | null;
    actualStartTime: string | null;
    actualEndTime: string | null;
    /** The booking's current visit day after the action (the NEXT day once one was completed); null for an ordinary booking. */
    visitDay?: VisitDayInfo | null;
  }> {
    const raw: unknown = await unwrap(
      api.POST("/api/v1/booking/caregiver/action/{booking_id}", {
        params: { path: { booking_id: bookingId } },
        // visit_code only travels with `start`; the caregiver types it, the patient reads it out.
        body: {
          action,
          ...(action === "start" ? { visit_code: visitCode } : {}),
          ...(visitDay !== undefined && action !== "accept" && action !== "decline" ? { visit_day: visitDay } : {}),
        },
      }),
    );
    const booking = raw && typeof raw === "object" ? (raw as { booking?: unknown }).booking : undefined;
    const fields =
      booking && typeof booking === "object"
        ? (booking as { status?: unknown; arrived_at?: unknown; actual_start_time?: unknown; actual_end_time?: unknown })
        : {};
    return {
      status: typeof fields.status === "string" ? fields.status : null,
      // Stamped by `arrived` (the same value on a repeat tap); null for every other action until it is set.
      arrivedAt: typeof fields.arrived_at === "string" ? fields.arrived_at : null,
      // Stamped by `start` and `complete`. Only the action response carries them: the booking GET does not.
      actualStartTime: typeof fields.actual_start_time === "string" ? fields.actual_start_time : null,
      actualEndTime: typeof fields.actual_end_time === "string" ? fields.actual_end_time : null,
      visitDay: visitDayOf(booking && typeof booking === "object" ? (booking as { visit_day?: unknown }) : null),
    };
  },

  listChatMessages(bookingId: string) {
    return unwrap(api.GET("/api/v1/booking/chat/{booking_id}/messages", { params: { path: { booking_id: bookingId } } }));
  },

  sendChatMessage(bookingId: string, message: string) {
    return unwrap(
      api.POST("/api/v1/booking/chat/{booking_id}/send", {
        params: { path: { booking_id: bookingId } },
        body: { message, message_type: "text" },
      }),
    );
  },

  listNotes(bookingId: string) {
    return unwrap(api.GET("/api/v1/booking/notes/{booking_id}", { params: { path: { booking_id: bookingId } } }));
  },

  /** `entry` is set by the offline queue: the idempotency key, the phone's clock and the note this one continues. */
  createNote(bookingId: string, title: string, content: string, entry?: EntryMeta) {
    return unwrap(
      api.POST("/api/v1/booking/notes/{booking_id}/create", {
        params: { path: { booking_id: bookingId } },
        headers: entryHeaders(entry),
        body: { title, content, ...entryFields(entry) },
      }),
    );
  },
};
