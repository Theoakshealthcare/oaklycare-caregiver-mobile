import { bookingService } from "@/src/services/booking.service";
import { carePlansService, type NoteCategory } from "@/src/services/carePlans.service";
import { visitDocumentationService } from "@/src/services/visitDocumentation.service";
import { vitalsService, type NewVital } from "@/src/services/vitals.service";

import type { QueuedEntry } from "./entryQueue";

/** Turns a queued entry into the call it stands for. It throws the service's `ApiError`; the queue decides what that means. */
export async function sendEntry(entry: QueuedEntry): Promise<void> {
  const meta = { clientEntryId: entry.id, clientCreatedAt: entry.clientCreatedAt, addendumToId: entry.addendumToId };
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
