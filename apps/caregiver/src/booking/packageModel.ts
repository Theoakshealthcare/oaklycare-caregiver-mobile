/**
 * A care-package slot, as the caregiver reads it. Pure logic.
 *
 * The backend marks a booking that is one slot of a paid care package with a `package` object (null for every ordinary booking), on
 * every booking payload the app reads: the new-request list, the notification's booking, the accept answer, a held job, and Home's
 * offers and visits. It carries no money, no patient and no order: only what the slot IS, so it is safe before accepting. The
 * sentence ("Carer slot, month 1 of 6 (2 carers needed)") is written by the backend and shown as sent; this file never rebuilds it.
 * Backend guide: `fe-integration-guide-patient-care-package-staffing.md`, section 3.
 */
export interface PackageInfo {
  kind: "carer" | "nurse";
  /** "Carer slot, month 1 of 6 (2 carers needed)", exactly as the backend sends it. */
  slotLabel: string;
  monthIndex: number;
  termMonths: number;
  /** "6 months", "1 month". */
  termLabel: string;
  slotsNeeded: number;
}

/** The text of the badge on a card or a job. */
export const PACKAGE_BADGE = "Care package";

/** What accepting commits to, said once on the detail page. */
export const PACKAGE_COMMITMENT = "Accepting this commits you to the whole package term, on the visit days shown.";

/** The `package` of a booking, offer or visit, or null for an ordinary one or a malformed value (an unknown shape is never badged). */
export function packageOf(source: { package?: unknown } | null | undefined): PackageInfo | null {
  const raw = source?.package;
  if (!raw || typeof raw !== "object") return null;
  const p = raw as Record<string, unknown>;
  if ((p.kind !== "carer" && p.kind !== "nurse") || typeof p.slot_label !== "string" || p.slot_label.trim() === "") return null;
  const months = typeof p.term_months === "number" ? p.term_months : 0;
  return {
    kind: p.kind,
    slotLabel: p.slot_label,
    monthIndex: typeof p.month_index === "number" ? p.month_index : 0,
    termMonths: months,
    termLabel: typeof p.term_label === "string" && p.term_label ? p.term_label : months > 0 ? `${months} month${months === 1 ? "" : "s"}` : "",
    slotsNeeded: typeof p.slots_needed === "number" ? p.slots_needed : 0,
  };
}
