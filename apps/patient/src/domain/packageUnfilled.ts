import type { Schemas } from "@oakly/api-client";

import { formatKobo } from "@/src/domain/packages";
import { formatDay, type PackageOrder } from "@/src/domain/packageOrders";

/**
 * A carer or nurse place nobody fills (`backend/docs/fe-integration-guide-care-package-unfilled-slot.md`), in the app's words. The
 * server counts the days, moves the end date and works out every refund; the phone only reads `GET /packages/orders/{id}/unfilled-slots`.
 */

export type Unfilled = Schemas["UnfilledOut"];
export type UnfilledPosition = Schemas["UnfilledPositionOut"];
export type UnfilledWholeOrder = Schemas["UnfilledWholeOrderOut"];

const KIND_WORD: Record<string, string> = { carer: "carer", nurse: "nurse" };

const kindWord = (kind: string): string => KIND_WORD[kind] ?? "care";
const capitalise = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
export const daysText = (n: number): string => `${n} ${n === 1 ? "day" : "days"}`;

/** "Carer place 2". */
export const placeName = (p: Pick<UnfilledPosition, "provider_kind" | "ordinal">): string => `${capitalise(kindWord(p.provider_kind))} place ${p.ordinal}`;

/** The places can only be read on a running, paid package that is not cancelled; it is worth reading when one may be waiting. */
export function mayHaveUnfilledPlaces(o: Pick<PackageOrder, "status" | "payment_status" | "cancellation" | "staffing" | "extension_days">): boolean {
  if (o.status !== "active" || o.payment_status !== "paid" || o.cancellation) return false;
  return (o.extension_days ?? 0) > 0 || o.staffing !== "full";
}

/** Guide 2.2: show the card when the term moved or a place has never been taken (a cancelled one included: its refund is reviewed). */
export function showUnfilled(u: Pick<Unfilled, "extension_days" | "positions">): boolean {
  return u.extension_days > 0 || u.positions.some((p) => p.never_filled);
}

/** "Your carer places", "Your nurse places", "Your carer and nurse places". */
export function unfilledTitle(u: Pick<Unfilled, "positions">): string {
  const kinds = [...new Set(u.positions.map((p) => kindWord(p.provider_kind)))];
  return `Your ${kinds.join(" and ")} places`;
}

/**
 * Guide section 1, "the end date changes by itself": the new end date, why it moved, and that it costs nothing. Null when it did not move.
 * The place named is the one that waited longest (the extension is the longest wait).
 */
export function extensionSentence(u: Pick<Unfilled, "extension_days" | "ends_on" | "sold_ends_on" | "positions">): string | null {
  if (u.extension_days <= 0) return null;
  const longest = [...u.positions].sort((a, b) => b.unstaffed_days - a.unstaffed_days)[0];
  const who = longest ? `a ${kindWord(longest.provider_kind)} place` : "a place";
  return (
    `Your package now ends on ${formatDay(u.ends_on)} instead of ${formatDay(u.sold_ends_on)}, because ${who} waited ${daysText(u.extension_days)}. ` +
    "The missed days are added at the end as make-up care, at no extra cost."
  );
}

/** What one place card line says: a heading and a sentence. Null for a place someone took (the care team section shows it). */
export function positionLines(p: UnfilledPosition): { heading: string; sentence: string } | null {
  const name = placeName(p);
  if (p.position_cancelled_at) {
    return {
      heading: `${name}: cancelled`,
      sentence: "You cancelled this place. Oakly is reviewing its refund and will tell you when it is sent.",
    };
  }
  if (!p.never_filled) return null;
  const waited =
    p.unstaffed_days > 0
      ? `Nobody has taken this place yet (${daysText(p.unstaffed_days)} so far). We are on it, and your package runs one day longer for every day it waits, at no cost to you.`
      : "We are still offering this place to carers.";
  let next = "";
  if (p.can_cancel && p.refund_kobo != null) {
    next = ` You can keep waiting, or cancel this place and get up to ${formatKobo(p.refund_kobo)} back, once Oakly approves it.`;
  } else if (p.blocked_code === "option_not_open") {
    next = ` If it is still unfilled on ${formatDay(p.cancel_opens_on)}, you can cancel it and get its share of the price back.`;
  } else if (p.blocked_code === "refund_in_progress") {
    next = " You can cancel this place once the refund we are reviewing for this package is done.";
  }
  return { heading: `${name}: still unfilled`, sentence: waited + next };
}

/** The whole-package option (every place empty past its date): the sentence above the button. */
export function wholeOrderSentence(w: UnfilledWholeOrder): string | null {
  if (!w.can_cancel || w.refund_kobo == null) return null;
  return `Nobody has taken any place in your package yet. You can cancel the whole package and get up to ${formatKobo(w.refund_kobo)} back, once Oakly approves it.`;
}
