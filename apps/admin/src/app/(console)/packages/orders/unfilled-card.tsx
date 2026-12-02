"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import * as React from "react";

import { useAuth } from "@/components/auth-provider";
import { ConfirmActionDialog } from "@/components/confirm-action-dialog";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ErrorState, Skeleton } from "@/components/ui/states";
import { errorMessage } from "@/lib/api";
import { formatNaira, formatWat, formatWatDate } from "@/lib/format";
import {
  type OrderDetail,
  ORDERS_KEY,
  PLACE_CANCEL,
  UNFILLED_BLOCKED,
  type UnfilledPosition,
  cancelUnfilledOrder,
  cancelUnfilledPlace,
  fetchUnfilled,
  invalidatePackages,
  mayHaveUnfilledPlaces,
  providerLabel,
} from "@/lib/packages";

const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;
const REFUND_NOTE = "The refund is requested as staff, so a different admin approves it in the refunds queue.";

type Pending = { kind: "place"; p: UnfilledPosition } | { kind: "whole" };

/**
 * The unfilled-place rule on an order (unfilled guide 3.2 / 3.3): how far the term moved, each month-1 place's wait, the alert, when
 * the patient may cancel it and the refund that suggests. With `bookings.cancel` an admin can cancel a place (or the whole package
 * when every place is empty) for the patient, with an audited reason. Hidden on orders where nothing was alerted or extended.
 */
export function UnfilledCard({ o, onDone }: { o: OrderDetail; onDone: (notice: string) => void }) {
  const { can } = useAuth();
  const mayCancel = can(PLACE_CANCEL);
  const queryClient = useQueryClient();
  const show = mayHaveUnfilledPlaces(o);
  const unfilled = useQuery({ queryKey: [...ORDERS_KEY, "unfilled", o.id], queryFn: () => fetchUnfilled(o.id), enabled: show });
  const [pending, setPending] = React.useState<Pending | null>(null);

  if (!show) return null;
  const body = unfilled.isPending ? (
    <Skeleton className="h-24 w-full" aria-label="Loading the unfilled places" />
  ) : unfilled.isError ? (
    <ErrorState
      message={`We couldn't load the unfilled places. ${errorMessage({ detail: unfilled.error.message }, "")}`.trim()}
      onRetry={() => void unfilled.refetch()}
    />
  ) : null;

  const u = unfilled.data;
  const whole = u?.whole_order;

  async function confirm(reason: string) {
    if (!pending) return;
    if (pending.kind === "place") {
      const r = await cancelUnfilledPlace(o.id, pending.p.slot_id, reason);
      onDone(
        r.outcome === "already_cancelled"
          ? `${providerLabel(pending.p.provider_kind, pending.p.ordinal)} was already cancelled. Nothing changed.`
          : `${providerLabel(pending.p.provider_kind, pending.p.ordinal)} is cancelled for the rest of the term. Refund of up to ${formatNaira(r.suggested_refund_kobo ?? 0)} requested. ${REFUND_NOTE}`,
      );
    } else {
      const r = await cancelUnfilledOrder(o.id, reason);
      onDone(
        r.outcome === "already_cancelled"
          ? "The package was already cancelled. Nothing changed."
          : `The package is cancelled. Refund of up to ${formatNaira(whole?.refund_kobo ?? 0)} requested. ${REFUND_NOTE}`,
      );
    }
    await invalidatePackages(queryClient);
  }

  return (
    <section aria-label="Places nobody has taken" className="grid content-start gap-2 rounded-lg border border-warning/40 p-4">
      <h2 className="text-base font-semibold">Places nobody has taken</h2>
      {body}
      {u ? (
        <>
          <p className="text-sm">
            {u.extension_days > 0 ? (
              <>
                The term was extended by <strong>{days(u.extension_days)}</strong>: it now ends {formatWatDate(u.ends_on)} instead of{" "}
                {formatWatDate(u.sold_ends_on)}. Each place gets back only the days it waited, as make-up care in its last month.
              </>
            ) : (
              <>The term is as sold: it ends {formatWatDate(u.ends_on)}.</>
            )}{" "}
            Oakly is alerted after {days(u.grace_days)}; the patient may cancel a place nobody ever took after {days(u.refund_after_days)}.
          </p>
          <div className="relative overflow-x-auto rounded-md border">
            <table className="w-full min-w-[44rem] text-left text-sm">
              <caption className="sr-only">Month-1 places and the unfilled rule</caption>
              <thead className="border-b bg-muted text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th scope="col" className="px-3 py-2">Place</th>
                  <th scope="col" className="px-3 py-2">Status</th>
                  <th scope="col" className="px-3 py-2">Waited</th>
                  <th scope="col" className="px-3 py-2">Alerted</th>
                  <th scope="col" className="px-3 py-2">Patient may cancel</th>
                  <th scope="col" className="px-3 py-2 text-right">Refund if cancelled</th>
                  <th scope="col" className="px-3 py-2">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {u.positions.map((p) => (
                  <tr key={p.slot_id} className="border-b align-top last:border-0">
                    <td className="px-3 py-2 whitespace-nowrap">{providerLabel(p.provider_kind, p.ordinal)}</td>
                    <td className="px-3 py-2">
                      <StatusBadge value={p.status} />
                      {p.position_cancelled_at ? (
                        <p className="mt-1 text-xs text-muted-foreground">Place cancelled {formatWat(p.position_cancelled_at)}</p>
                      ) : !p.never_filled ? (
                        <p className="mt-1 text-xs text-muted-foreground">A caregiver took it</p>
                      ) : null}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">{p.unstaffed_days > 0 ? days(p.unstaffed_days) : "—"}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{p.alerted_at ? formatWat(p.alerted_at) : "—"}</td>
                    <td className="px-3 py-2">
                      {p.can_cancel ? (
                        <>
                          <Badge tone="warning">Open</Badge>
                          <p className="mt-1 text-xs text-muted-foreground whitespace-nowrap">since {formatWatDate(p.cancel_opens_on)}</p>
                        </>
                      ) : (
                        <span className="text-xs text-muted-foreground">
                          {p.blocked_code === "option_not_open" ? `From ${formatWatDate(p.cancel_opens_on)}` : (UNFILLED_BLOCKED[p.blocked_code ?? ""] ?? "—")}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right whitespace-nowrap">{p.refund_kobo != null ? formatNaira(p.refund_kobo) : "—"}</td>
                    <td className="px-3 py-2">
                      {mayCancel && p.can_cancel ? (
                        <div className="flex justify-end">
                          <Button size="sm" variant="outline" onClick={() => setPending({ kind: "place", p })}>
                            Cancel {providerLabel(p.provider_kind, p.ordinal).toLowerCase()}
                          </Button>
                        </div>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {whole?.can_cancel ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/40 p-3 text-sm">
              <p>
                Nobody ever took any place. Cancelling the whole package suggests a refund of{" "}
                <strong>{formatNaira(whole.refund_kobo ?? 0)}</strong>{" "}
                {(whole.monthly_list_kobo ?? 0) > 0
                  ? `(Oakly keeps ${formatNaira(whole.monthly_list_kobo ?? 0)} a month for the ${whole.months_used ?? 0} started ${whole.months_used === 1 ? "month" : "months"}: the visits and extras that are not these places; care ends ${formatWatDate(whole.effective_on)}).`
                  : `(nothing is kept: the package is only these places; care ends ${formatWatDate(whole.effective_on)}).`}
              </p>
              {mayCancel ? (
                <Button size="sm" variant="destructive" onClick={() => setPending({ kind: "whole" })}>
                  Cancel the whole package
                </Button>
              ) : null}
            </div>
          ) : null}
          {whole && !whole.can_cancel && whole.blocked_code && whole.blocked_code !== "slot_filled" ? (
            <p className="text-sm text-muted-foreground">
              The whole package can&apos;t be cancelled under this rule now: {(UNFILLED_BLOCKED[whole.blocked_code] ?? whole.blocked_code).toLowerCase()}.
            </p>
          ) : null}
          {!mayCancel && (whole?.can_cancel || u.positions.some((p) => p.can_cancel)) ? (
            <p className="text-xs text-muted-foreground">Cancelling a place for the patient needs the bookings.cancel permission.</p>
          ) : null}
          <p className="text-xs text-muted-foreground">
            Refunds raised here are in the <Link href="/queues/refunds" className="text-primary underline-offset-4 hover:underline">refunds queue</Link>{" "}
            with the reason &quot;no caregiver found&quot;.
          </p>
        </>
      ) : null}

      <ConfirmActionDialog
        open={pending !== null}
        onOpenChange={(open) => (open ? undefined : setPending(null))}
        title={
          pending?.kind === "place"
            ? `Cancel ${providerLabel(pending.p.provider_kind, pending.p.ordinal).toLowerCase()} for the patient?`
            : "Cancel the whole package for the patient?"
        }
        sideEffects={
          pending?.kind === "place"
            ? `The place is cancelled for the rest of the term and does not come back; later months are made without it. A refund of up to ${formatNaira(pending.p.refund_kobo ?? 0)} is requested. ${REFUND_NOTE} The patient gets an in-app notice.`
            : `Every place is voided for the whole term and the package is cancelled. A refund of up to ${formatNaira(whole?.refund_kobo ?? 0)} is requested. ${REFUND_NOTE} The patient gets an in-app notice.`
        }
        confirmLabel={pending?.kind === "place" ? "Cancel the place" : "Cancel the package"}
        destructive
        reasonLabel="Why? (the patient's words, or what happened)"
        minReasonLength={3}
        onConfirm={confirm}
      />
    </section>
  );
}
