import { firstNameOf } from "@/src/domain/names";
import type { PackageOrder } from "@/src/domain/packageOrders";

/**
 * "Your care team" on a paid care package: what the backend says about each carer or nurse position of the current month
 * (`order.care_team`) and the derived `order.staffing`, put into the words the patient reads. Pure logic, no layout.
 *
 * Backend guide: `fe-integration-guide-patient-care-package-staffing.md`. Rules it gives that this file keeps:
 *  - `open`, `unfilled` and `replacing` are all "still finding someone"; `unfilled` is never shown as a failure and never offers a
 *    refund or a cancel (an Oakly admin assigns someone);
 *  - `void` is hidden;
 *  - the caregiver is shown by FIRST NAME only (`caregiver_name` is all the patient gets: no photo, id or pay);
 *  - a paid order with an empty team is not an error, it is being set up (the server staffs it in the payment step and sweeps again
 *    every five minutes);
 *  - specialist visits are not staffed yet and are not shown at all.
 */
type Slot = PackageOrder["care_team"][number];

export type RowTone = "placed" | "waiting";

export interface CareTeamRow {
  key: string;
  /** "Carer", "Nurse 2": the position, so two carers can be told apart. */
  role: string;
  /** The first name of the caregiver, or what is happening to the position. */
  title: string;
  /** One plain sentence under the title; null when the title says it all. */
  detail: string | null;
  tone: RowTone;
  /** The letter for the avatar: the first letter of the first name, null while nobody is assigned. */
  initial: string | null;
  /** What a screen reader says for the whole row. */
  label: string;
}

export interface CareTeamSummary {
  chip: string;
  tone: "success" | "warning" | "neutral";
  sentence: string;
}

export interface CareTeamView {
  /** "Month 1 of 6" when the term has more than one month, else null. */
  month: string | null;
  summary: CareTeamSummary | null;
  rows: CareTeamRow[];
  /** A line shown instead of rows: the team is being set up, or the package is not paid yet. */
  note: string | null;
}

const WORD: Record<string, string> = { carer: "carer", nurse: "nurse" };
const word = (kind: string): string => WORD[kind] ?? kind.replace(/_/g, " ");
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const HELD = new Set(["filled", "done"]);

/** The month the team is shown for: the first month that is not wholly done (the backend's own rule for `staffing`), else the last. */
function currentMonth(slots: readonly Slot[]): number {
  const open = slots.filter((s) => s.status !== "done").map((s) => s.month_index);
  return open.length > 0 ? Math.min(...open) : Math.max(...slots.map((s) => s.month_index));
}

function rowFor(slot: Slot, role: string): CareTeamRow {
  const kind = word(slot.provider_kind);
  const name = slot.caregiver_name ? firstNameOf(slot.caregiver_name) : null;
  if (HELD.has(slot.status) && name) {
    return {
      key: `${slot.month_index}-${slot.provider_kind}-${slot.ordinal}`,
      role,
      title: name,
      detail: slot.status === "done" ? "This month's visits are finished." : null,
      tone: "placed",
      initial: name.charAt(0).toUpperCase(),
      label: `${role}: ${name}`,
    };
  }
  const title =
    slot.status === "replacing" ? `Replacing your ${kind}...` : slot.status === "unfilled" ? `Arranging your ${kind}` : `Finding your ${kind}...`;
  const detail =
    slot.status === "replacing"
      ? "We are finding someone to take over."
      : slot.status === "unfilled"
        ? "Nobody nearby has taken this yet. A member of our team is sorting it out for you. You do not need to do anything."
        : `We are asking ${kind}s near you.`;
  return {
    key: `${slot.month_index}-${slot.provider_kind}-${slot.ordinal}`,
    role,
    title,
    detail,
    tone: "waiting",
    initial: null,
    label: `${role}: ${title}`,
  };
}

/** The summary line from the live positions: how many are in place. Null when there are none. */
function summaryFor(staffing: string | null, placed: number, total: number): CareTeamSummary | null {
  if (total === 0) return null;
  if (staffing === "full" || placed === total) {
    return { chip: "Fully staffed", tone: "success", sentence: "Everyone on your care team is in place." };
  }
  if (staffing === "partial" || placed > 0) {
    return { chip: "Partly staffed", tone: "warning", sentence: `${placed} of ${total} in place. We are still finding the rest.` };
  }
  return { chip: "Finding your team", tone: "neutral", sentence: "We are finding the carers and nurses for your package." };
}

/**
 * What the care-team card shows for an order, or null when it should not be drawn at all (an order that never took payment and
 * has no team: expired, under review, cancelled).
 */
export function careTeamView(
  order: Pick<PackageOrder, "status" | "payment_status" | "staffing" | "care_team" | "term_months">,
): CareTeamView | null {
  const paid = order.payment_status === "paid";
  const slots = (order.care_team ?? []).filter((s) => s.status !== "void");

  if (slots.length === 0) {
    if (paid && (order.status === "active" || order.status === "completed")) {
      return { month: null, summary: null, rows: [], note: "We are setting up your care team. This usually takes a moment." };
    }
    if (order.status === "pending_payment") {
      return { month: null, summary: null, rows: [], note: "Your care team will be chosen once the package is paid." };
    }
    return null;
  }

  const month = currentMonth(slots);
  const inMonth = slots.filter((s) => s.month_index === month);
  const countOf = (kind: string) => inMonth.filter((s) => s.provider_kind === kind).length;
  const rows = inMonth.map((slot) => {
    const base = capital(word(slot.provider_kind));
    return rowFor(slot, countOf(slot.provider_kind) > 1 ? `${base} ${slot.ordinal}` : base);
  });
  const placed = rows.filter((r) => r.tone === "placed").length;
  return {
    month: order.term_months > 1 ? `Month ${month} of ${order.term_months}` : null,
    summary: summaryFor(order.staffing, placed, rows.length),
    rows,
    note: null,
  };
}

/** How often to read the order again while the patient looks at it: the team can change under them and nothing is pushed. */
export const CARE_TEAM_POLL_MS = 45_000;

/** True while there is something to wait for: a paid order whose team is empty, or has a position still being filled. */
export function careTeamPending(order: Pick<PackageOrder, "status" | "payment_status" | "care_team"> | undefined): boolean {
  if (!order || order.status !== "active" || order.payment_status !== "paid") return false;
  const live = (order.care_team ?? []).filter((s) => s.status !== "void");
  return live.length === 0 || live.some((s) => !HELD.has(s.status));
}
