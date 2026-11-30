import { bookingService } from "@/src/services/booking.service";
import { carePlansService, type NoteCategory } from "@/src/services/carePlans.service";
import { visitDocumentationService } from "@/src/services/visitDocumentation.service";
import { vitalsService, type NewVital } from "@/src/services/vitals.service";

import { session } from "@/src/auth";

import { SessionChangedError, type QueuedEntry } from "./entryQueue";
import { ownerIdFromToken } from "./ownerId";

export const BINDING_MESSAGE =
  "This entry no longer matches the visit or client it was written for, so it was not sent. Your text is kept on this phone so you can copy it.";

/**
 * Whether the entry still points at what it was written for. A reading carries its patient and the user who recorded it in its own
 * payload; both must match the entry's scope (the patient) and author. Visit, plan and booking entries are addressed by their
 * scope alone, so there is nothing to disagree with. A string is the reason the entry must not be sent.
 */
export function bindingProblem(entry: QueuedEntry): string | null {
  if (!entry.scope || !entry.ownerId) return BINDING_MESSAGE;
  if (entry.kind === "vital") {
    const vital = entry.payload.vital as Partial<NewVital> | undefined;
    if (!vital || vital.patientId !== entry.scope || vital.recordedByUserId !== entry.ownerId) return BINDING_MESSAGE;
  }
  return null;
}

/** Turns a queued entry into the call it stands for. It throws the service's `ApiError`; the queue decides what that means. */
export async function sendEntry(entry: QueuedEntry): Promise<void> {
  // The token is read ONCE, checked, and then pinned as the Authorization header of the call: the client never re-reads the
  // session, so an account switch between this check and the request cannot send the entry under another account.
  const accessToken = session.getAccessToken();
  if (!accessToken || ownerIdFromToken(accessToken) !== entry.ownerId) throw new SessionChangedError();
  const meta = { clientEntryId: entry.id, clientCreatedAt: entry.clientCreatedAt, addendumToId: entry.addendumToId, accessToken };
  switch (entry.kind) {
    case "documentation":
      await visitDocumentationService.add(entry.scope, entry.text, meta);
      return;
    case "observation":
      await carePlansService.addNote(entry.scope, entry.text, entry.payload.category as NoteCategory, meta);
      return;
    case "booking_note":
      await bookingService.createNote(entry.scope, String(entry.payload.title), entry.text, meta);
      return;
    case "vital":
      await vitalsService.create(entry.payload.vital as NewVital, meta);
      return;
  }
}
