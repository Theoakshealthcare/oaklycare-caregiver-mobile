"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, RefreshCw } from "lucide-react";
import Link from "next/link";
import * as React from "react";

import { useAuth } from "@/components/auth-provider";
import { SlotAssignDialog } from "@/components/slot-assign-dialog";
import { PendingOfferNote } from "@/components/pending-offer";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ErrorState, Skeleton } from "@/components/ui/states";
import { errorMessage } from "@/lib/api";
import { formatNaira, formatWat, formatWatDate, humanize } from "@/lib/format";
import {
  ASSIGNABLE_SLOT_STATUSES,
  KIND_LABELS,
  type OrderDetail,
  type OrderSlot,
  ORDERS_KEY,
  SLOT_ASSIGN,
  SLOT_STATUS_HINT,
  STAFFING_LABELS,
  fetchOrder,
  payTermsSplit,
  planName,
  providerLabel,
  readPayTerms,
} from "@/lib/packages";

import { UnfilledCard } from "./unfilled-card";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="grid content-start gap-2 rounded-lg border p-4">
      <h2 className="text-base font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[10rem_1fr] gap-2 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export function OrderView({ id }: { id: string }) {
  const order = useQuery({ queryKey: [...ORDERS_KEY, "detail", id], queryFn: () => fetchOrder(id) });
  const [notice, setNotice] = React.useState<string | null>(null);

  if (order.isPending) return <Skeleton className="h-48 w-full" aria-label="Loading package order" />;
  if (order.isError) {
    return (
      <div className="grid gap-4">
        <BackLink />
        <ErrorState
          message={`We couldn't load this order. ${errorMessage({ detail: order.error.message }, "")}`.trim()}
          onRetry={() => void order.refetch()}
        />
      </div>
    );
  }
  const o = order.data;
  return (
    <div className="grid gap-4">
      <BackLink />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid gap-1">
          <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold">
            Order {o.order_code} <StatusBadge value={o.status} />
          </h1>
          <p className="text-sm text-muted-foreground">
            {planName(o.family, o.tier)} · {o.term_months} {o.term_months === 1 ? "month" : "months"} · created {formatWat(o.created_at)}
          </p>
        </div>
        <Button variant="outline" onClick={() => void order.refetch()} disabled={order.isFetching}>
          <RefreshCw className="size-4" aria-hidden /> Refresh
        </Button>
      </div>

      {notice ? (
        <p role="status" className="rounded-md border border-success/40 p-3 text-sm">
          {notice}
        </p>
      ) : null}
      {o.refund_required ? (
        <p role="alert" className="rounded-md border border-destructive/40 p-3 text-sm">
          <strong>Money to give back.</strong> {o.refund_required_reason ?? "Money arrived for this order but it could not take it."}{" "}
          Refund it from the refunds queue; this screen cannot refund.
        </p>
      ) : null}
      {o.refund_needs_finance_review ? (
        <p role="status" className="rounded-md border border-warning/40 p-3 text-sm">
          A caregiver has already worked or accepted a month of this order (month {o.staffed_months.join(", ")}). Ask Finance
          before any refund of it.
        </p>
      ) : null}

      {o.cancellation ? <CancellationCard cancellation={o.cancellation} /> : null}

      <UnfilledCard o={o} onDone={setNotice} />

      <StaffingCard o={o} onDone={setNotice} />

      <div className="grid gap-4 lg:grid-cols-2">
        <PriceCard o={o} />
        <PaymentCard o={o} />
        <PayTermsCard o={o} />
        <PatientCard o={o} />
      </div>
    </div>
  );
}

function BackLink() {
  return (
    <Link href="/packages/orders" className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground hover:underline">
      <ArrowLeft className="size-4" aria-hidden /> All package orders
    </Link>
  );
}

function StaffingCard({ o, onDone }: { o: OrderDetail; onDone: (n: string) => void }) {
  const { can } = useAuth();
  const mayAssign = can(SLOT_ASSIGN);
  const [assigning, setAssigning] = React.useState<OrderSlot | null>(null);
  const months = [...new Set(o.slots.map((s) => s.month_index))].sort((a, b) => a - b);
  return (
    <Section title="Staffing">
      <p className="text-sm text-muted-foreground">
        {o.staffing ? STAFFING_LABELS[o.staffing] : "Not staffed: the order is not paid yet."} In each month, positions that
        still need a caregiver come first.
      </p>
      {o.slots.length === 0 ? (
        <p className="text-sm text-muted-foreground">There are no positions yet. They are created when the order is paid.</p>
      ) : (
        months.map((m) => (
          <div key={m} className="grid gap-1">
            <h3 className="text-sm font-medium">Month {m}</h3>
            <div className="relative overflow-x-auto rounded-md border">
              <table className="w-full min-w-[44rem] text-left text-sm">
                <caption className="sr-only">Positions in month {m}</caption>
                <thead className="border-b bg-muted text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-3 py-2">Position</th>
                    <th scope="col" className="px-3 py-2">Status</th>
                    <th scope="col" className="px-3 py-2">Caregiver</th>
                    <th scope="col" className="px-3 py-2">Unfilled rule</th>
                    <th scope="col" className="px-3 py-2 text-right">Pay</th>
                    <th scope="col" className="px-3 py-2">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {o.slots
                    .filter((s) => s.month_index === m)
                    .map((s) => (
                      <tr key={s.id} className="border-b last:border-0">
                        <td className="px-3 py-2">{providerLabel(s.provider_kind, s.ordinal)}</td>
                        <td className="px-3 py-2">
                          <StatusBadge value={s.status} />
                          {s.pending_offer ? (
                            <PendingOfferNote offer={s.pending_offer} />
                          ) : (
                            <p className="mt-1 text-xs text-muted-foreground">{SLOT_STATUS_HINT[s.status]}</p>
                          )}
                        </td>
                        <td className="px-3 py-2">{s.caregiver_name ?? "—"}</td>
                        <td className="px-3 py-2">
                          <SlotRuleNotes s={s} />
                        </td>
                        <td className="px-3 py-2 text-right whitespace-nowrap">{formatNaira(s.provider_pay_kobo)}</td>
                        <td className="px-3 py-2">
                          <div className="flex flex-wrap justify-end gap-2">
                            {mayAssign && s.booking_id && ASSIGNABLE_SLOT_STATUSES.includes(s.status) ? (
                              <Button size="sm" variant="outline" onClick={() => setAssigning(s)}>
                                Assign caregiver
                              </Button>
                            ) : null}
                            {s.booking_id ? (
                              <Link href={`/bookings/${s.booking_id}`} className="self-center text-primary underline-offset-4 hover:underline">
                                Booking {s.booking_code ?? ""}
                              </Link>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        ))
      )}
      {assigning && assigning.booking_id ? (
        <SlotAssignDialog
          bookingId={assigning.booking_id}
          slotLabel={`${o.order_code}: ${providerLabel(assigning.provider_kind, assigning.ordinal)}, month ${assigning.month_index}`}
          onClose={() => setAssigning(null)}
          onDone={onDone}
        />
      ) : null}
    </Section>
  );
}

/**
 * The unfilled rule's fields on one slot (unfilled guide 3.2): when a caregiver first took it, the days it waited and the alert,
 * the make-up days added to it (and the pay added for them on a longer package), and a place cancellation.
 */
function SlotRuleNotes({ s }: { s: OrderSlot }) {
  const lines: string[] = [];
  if (s.position_cancelled_at) lines.push(`Place cancelled ${formatWat(s.position_cancelled_at)}`);
  if (s.first_filled_at) lines.push(`First taken ${formatWat(s.first_filled_at)}`);
  else if (s.month_index === 1 && s.status !== "void") lines.push("Never taken");
  if (s.unstaffed_days > 0) lines.push(`Waited ${s.unstaffed_days} ${s.unstaffed_days === 1 ? "day" : "days"}`);
  if (s.unstaffed_alerted_at) lines.push(`Alerted ${formatWat(s.unstaffed_alerted_at)}`);
  // A voided slot's make-up will never be worked: the column keeps the number, the page does not show it.
  if (s.makeup_days > 0 && s.status !== "void") {
    lines.push(
      `Make-up: ${s.makeup_days} ${s.makeup_days === 1 ? "day" : "days"}${s.makeup_pay_kobo > 0 ? `, ${formatNaira(s.makeup_pay_kobo)} pay added` : ", no pay added"}`,
    );
  }
  if (lines.length === 0) return <span className="text-muted-foreground">—</span>;
  return (
    <ul className="grid gap-0.5 text-xs">
      {lines.map((l) => (
        <li key={l}>{l}</li>
      ))}
    </ul>
  );
}

type Cancellation = NonNullable<OrderDetail["cancellation"]>;

/**
 * Read only (cancel guide 2.3 / 3.1): when the order was cancelled and what its refund request is doing. The refund is
 * approved or rejected in the refunds queue like any other; this shape carries no refund id to link to.
 */
function CancellationCard({ cancellation: c }: { cancellation: Cancellation }) {
  const refund = c.refund;
  return (
    <section aria-label="Cancellation" className="grid content-start gap-2 rounded-lg border p-4">
      <h2 className="text-base font-semibold">Cancellation</h2>
      <dl className="grid gap-1.5">
        <Row label="Cancelled">{formatWat(c.cancelled_at)}</Row>
        <Row label="Cancelled by">{humanize(c.cancelled_by)}</Row>
        <Row label="Reason">{c.reason ?? "—"}</Row>
        <Row label="Care ends">{formatWatDate(c.effective_on)}</Row>
        <Row label="Months used">{c.months_used === null ? "—" : c.months_used}</Row>
      </dl>
      <h3 className="text-sm font-medium">Refund</h3>
      {refund ? (
        <dl className="grid gap-1.5">
          <Row label="Status">
            <StatusBadge value={refund.status} />
          </Row>
          <Row label="Suggested">{refund.suggested_kobo === null ? "—" : formatNaira(refund.suggested_kobo)}</Row>
          <Row label="Approved">{refund.approved_kobo === null ? "Not approved yet" : formatNaira(refund.approved_kobo)}</Row>
          <Row label="Refunded so far">{formatNaira(refund.refunded_kobo)}</Row>
          <Row label="Requested">{formatWat(refund.requested_at)}</Row>
          <Row label="Processed">{formatWat(refund.processed_at)}</Row>
        </dl>
      ) : (
        <p className="text-sm text-muted-foreground">Nothing was refundable, so no refund was requested.</p>
      )}
      {refund ? (
        <p className="text-xs text-muted-foreground">It is approved or rejected in the refunds queue, like any refund.</p>
      ) : null}
    </section>
  );
}

function PriceCard({ o }: { o: OrderDetail }) {
  return (
    <Section title="Price when it was sold">
      <dl className="grid gap-1.5">
        <Row label="Package">{o.plan.display_name}</Row>
        <Row label="Each month">{formatNaira(o.price.monthly_package_kobo)}</Row>
        {o.addons.length > 0 ? (
          <Row label="Add-ons">
            {o.addons.map((a) => `${a.display_name} (${formatNaira(a.monthly_price_kobo)} a month)`).join(", ")}
          </Row>
        ) : null}
        <Row label="Subtotal">
          {formatNaira(o.price.subtotal_kobo)} for {o.term_months} {o.term_months === 1 ? "month" : "months"}
        </Row>
        <Row label="Upfront discount">{o.price.discount_kobo > 0 ? `− ${formatNaira(o.price.discount_kobo)}` : "None"}</Row>
        <Row label="Total">
          <strong>{formatNaira(o.price.total_kobo)}</strong>
        </Row>
        <Row label="Term">
          {formatWatDate(o.starts_on)} to {formatWatDate(o.ends_on)}
          {o.extension_days > 0 ? (
            <span className="ml-1 text-xs text-muted-foreground">
              (extended by {o.extension_days} {o.extension_days === 1 ? "day" : "days"} for places nobody took; no charge)
            </span>
          ) : null}
        </Row>
      </dl>
      <p className="text-xs text-muted-foreground">Changing the catalogue never changes an order already sold.</p>
    </Section>
  );
}

function PaymentCard({ o }: { o: OrderDetail }) {
  return (
    <Section title="Payment">
      <dl className="grid gap-1.5">
        <Row label="Status">
          <StatusBadge value={o.payment_status} />
        </Row>
        <Row label="Paid">{o.paid_kobo !== null ? formatNaira(o.paid_kobo) : "—"}</Row>
        <Row label="Paystack fee">{o.paystack_fee_kobo !== null ? formatNaira(o.paystack_fee_kobo) : "—"}</Row>
        <Row label="Reference">
          <span className="break-all font-mono text-xs">{o.paystack_reference}</span>
        </Row>
        <Row label="Pay link expires">{formatWat(o.payment_expires_at)}</Row>
        <Row label="Paid at">{formatWat(o.paid_at)}</Row>
        {o.payment_failure_reason ? <Row label="Failure">{humanize(o.payment_failure_reason)}</Row> : null}
        <Row label="Money to give back">{o.refund_required ? <Badge tone="danger">Yes</Badge> : "No"}</Row>
      </dl>
    </Section>
  );
}

function PayTermsCard({ o }: { o: OrderDetail }) {
  const terms = readPayTerms(o.pay_terms);
  if (!terms) {
    return (
      <Section title="What providers are paid">
        <p className="text-sm text-muted-foreground">No pay terms are recorded on this order.</p>
      </Section>
    );
  }
  const split = payTermsSplit(terms);
  return (
    <Section title="What providers are paid">
      <p className="text-sm text-muted-foreground">
        Fixed when the order was sold, so a later change of the cut or the weights does not reach it. Oakly&apos;s cut was{" "}
        {terms.cut_percent}%. Each month: {formatNaira(split.providersKobo)} shared between providers, Oakly keeps{" "}
        {formatNaira(split.oaklyKobo)} of {formatNaira(split.priceKobo)}.
      </p>
      <div className="relative overflow-x-auto">
        <table className="w-full text-sm">
          <caption className="sr-only">Pay for one month, per position</caption>
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th scope="col" className="py-1 pr-3 font-medium">Position</th>
              <th scope="col" className="py-1 pr-3 font-medium">Weight</th>
              <th scope="col" className="py-1 text-right font-medium">Pay</th>
            </tr>
          </thead>
          <tbody>
            {terms.monthly.units.map((u) => (
              <tr key={`${u.unit}-${u.kind}-${u.ordinal}`} className="border-t">
                <td className="py-1 pr-3">
                  {providerLabel(u.kind, u.ordinal)} {u.unit === "visit" ? "(visit)" : ""}
                </td>
                <td className="py-1 pr-3">{u.weight}</td>
                <td className="py-1 text-right">{formatNaira(u.provider_pay_kobo)}</td>
              </tr>
            ))}
            {terms.addon_visits.map((a) => (
              <tr key={a.code} className="border-t">
                <td className="py-1 pr-3">{KIND_LABELS[a.visit_kind] ?? a.visit_kind} add-on visit</td>
                <td className="py-1 pr-3">—</td>
                <td className="py-1 text-right">{formatNaira(a.provider_pay_kobo)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Section>
  );
}

function PatientCard({ o }: { o: OrderDetail }) {
  return (
    <Section title="Patient and place">
      <dl className="grid gap-1.5">
        <Row label="Patient">
          {o.patient_name ?? "—"}
          {o.patient_masked ? <span className="ml-1 text-xs text-muted-foreground">masked: you can&apos;t see the full name</span> : null}
        </Row>
        <Row label="Booked for">{o.booking_for}</Row>
        <Row label="City">
          {o.patient_city}, {o.patient_state}
        </Row>
        <Row label="Address">{o.address_visible ? (o.patient_address ?? "—") : "Hidden: you need the address permission"}</Row>
        <Row label="Tasks">{o.task_codes.length > 0 ? o.task_codes.map(humanize).join(", ") : "—"}</Row>
      </dl>
    </Section>
  );
}
