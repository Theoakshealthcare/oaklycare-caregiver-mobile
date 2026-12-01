import { capture } from "./captures";
import type { RecordedCall } from "./fakeApi";

/** A captured order body (the backend's own live run), with the fields a test changes edited on a copy. */
export const order = (name: string, edit?: (body: any) => void) => {
  const body = structuredClone(capture(name).body);
  edit?.(body);
  return body;
};

/** The payment window of a captured order moved to `hoursAhead` from now, so "waiting for payment" does not depend on today's date. */
export const payableFor = (hoursAhead = 20) => (body: any) => {
  body.payment_expires_at = new Date(Date.now() + hoursAhead * 3_600_000).toISOString().replace("Z", "");
};

export const catalogueReply = () => ({ status: 200, body: capture("pk-001-catalogue").body });

/** `POST /packages/quote`: the REAL captured answer that matches the request (see packagesFlow.test.tsx for the matching rules). */
export const quoteReply = (call: RecordedCall) => {
  const body = call.body as { task_codes: string[]; tier?: string; term_months: number };
  // Nurse tasks: the captured nurse quote; carer tasks: the captured carer quote. Each lists all three tiers, so a chosen tier is `selected`.
  const base = structuredClone(capture(body.task_codes.includes("wound_dressing") ? "pk-004-quote-nurse-only" : "pk-003-quote-carer-only").body);
  const chosen = base.options.find((o: any) => o.plan.tier === body.tier);
  base.selected = chosen ?? null;
  base.choices_required = chosen ? chosen.plan.monthly_visits.filter((v: any) => v.choose_one) : [];
  return { status: 200, body: base };
};

export const calls = (all: RecordedCall[], method: string, path: string) => all.filter((c) => c.method === method && c.path === path);
