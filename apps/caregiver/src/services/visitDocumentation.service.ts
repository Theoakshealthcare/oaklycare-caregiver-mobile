import type { Schemas } from "@oakly/api-client";

import { api } from "@/src/api/client";
import { unwrap } from "@/src/api/unwrap";
import { entryFields, entryHeaders, type EntryMeta } from "@/src/services/carePlans.service";

export type VisitDocument = Schemas["DocumentOut"];
export type VisitDocumentList = Schemas["DocumentList"];

/**
 * The caregiver's own documentation for a visit. Private: it is read only by its author and the admin console, and the
 * family never sees it. Health text: nothing here logs, stores or persists a response.
 */
export const visitDocumentationService = {
  list(bookingId: string) {
    return unwrap(
      api.GET("/api/v1/caregiver/bookings/{booking_id}/documentation", { params: { path: { booking_id: bookingId } } }),
    );
  },

  /** `entry` is set by the offline queue (idempotency key, the phone's clock, the entry this one continues). */
  add(bookingId: string, body: string, entry?: EntryMeta) {
    return unwrap(
      api.POST("/api/v1/caregiver/bookings/{booking_id}/documentation", {
        params: { path: { booking_id: bookingId } },
        headers: entryHeaders(entry),
        body: { body, ...entryFields(entry) },
      }),
    );
  },
};
