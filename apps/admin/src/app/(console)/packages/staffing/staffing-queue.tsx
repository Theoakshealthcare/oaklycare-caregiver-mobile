"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import * as React from "react";

import { useAuth } from "@/components/auth-provider";
import { PatientCell } from "@/components/booking-cells";
import { Pager } from "@/components/pager";
import { PendingOfferNote } from "@/components/pending-offer";
import { SlotAssignDialog } from "@/components/slot-assign-dialog";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/states";
import { errorMessage } from "@/lib/api";
import { formatMinutes, formatNaira, formatWat, humanize } from "@/lib/format";
import {
  ASSIGNABLE_SLOT_STATUSES,
  ORDERS_PAGE_SIZE,
  OVERDUE_FILTERS,
  SLOT_ASSIGN,
  SLOT_STATUS_HINT,
  STAFFING_KEY,
  STAFFING_STATUSES,
  type StaffingItem,
  fetchStaffingQueue,
} from "@/lib/packages";

export function StaffingQueue() {
  const { can } = useAuth();
  const mayAssign = can(SLOT_ASSIGN);
  const [status, setStatus] = React.useState("");
  const [overdue, setOverdue] = React.useState("");
  const [offset, setOffset] = React.useState(0);
  const [assigning, setAssigning] = React.useState<StaffingItem | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const list = useQuery({
    queryKey: [...STAFFING_KEY, status, overdue, offset],
    queryFn: () => fetchStaffingQueue({ status: status || undefined, overdue: overdue === "" ? undefined : overdue === "true", offset }),
  });

  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-2xl font-semibold">Package staffing</h1>
        <p className="text-sm text-muted-foreground">
          Care package positions that still need a caregiver, most urgent first: slots nobody accepted come before slots being
          replaced, then slots still being offered. Overdue places (nobody took a first-month place within the grace days, and
          Oakly was alerted) are listed first. Assigning offers the whole month to one caregiver, who must accept.
        </p>
      </div>
      {notice ? (
        <p role="status" className="rounded-md border border-success/40 p-3 text-sm">
          {notice}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label htmlFor="staffing-status">Status</label>
        <Select
          id="staffing-status"
          className="w-52"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setOffset(0);
          }}
        >
          <option value="">All</option>
          {STAFFING_STATUSES.map((s) => (
            <option key={s} value={s}>
              {humanize(s)}
            </option>
          ))}
        </Select>
        <label htmlFor="staffing-overdue" className="ml-4">
          Overdue
        </label>
        <Select
          id="staffing-overdue"
          className="w-44"
          value={overdue}
          onChange={(e) => {
            setOverdue(e.target.value);
            setOffset(0);
          }}
        >
          {OVERDUE_FILTERS.map((f) => (
            <option key={f.value} value={f.value}>
              {f.label}
            </option>
          ))}
        </Select>
      </div>

      {list.isPending ? (
        <div className="grid gap-2" aria-busy="true" aria-label="Loading the staffing queue">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : list.isError ? (
        <ErrorState
          message={`We couldn't load the staffing queue. ${errorMessage({ detail: list.error.message }, "")}`.trim()}
          onRetry={() => void list.refetch()}
        />
      ) : list.data.items.length === 0 ? (
        overdue === "true" ? (
          <EmptyState title="No place is overdue" hint="Every first-month place was taken within the grace days, or is still inside them." />
        ) : status || overdue ? (
          <EmptyState title={status ? `No positions are ${status}` : "No positions match"} hint="Try another filter, or choose All." />
        ) : (
          <EmptyState title="Every package position has a caregiver" hint="Nothing needs staffing right now. New paid orders appear here until someone accepts." />
        )
      ) : (
        <>
          <div className="relative overflow-x-auto rounded-lg border bg-card">
            <table className="w-full min-w-[64rem] text-left text-sm">
              <caption className="sr-only">Package positions that need a caregiver</caption>
              <thead className="border-b bg-muted text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th scope="col" className="px-3 py-2">Status</th>
                  <th scope="col" className="px-3 py-2">Position</th>
                  <th scope="col" className="px-3 py-2">First visit</th>
                  <th scope="col" className="px-3 py-2">Waiting</th>
                  <th scope="col" className="px-3 py-2">Patient</th>
                  <th scope="col" className="px-3 py-2">Place</th>
                  <th scope="col" className="px-3 py-2 text-right">Pay for the month</th>
                  <th scope="col" className="px-3 py-2">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.data.items.map((s) => (
                  <tr key={s.slot_id} className="border-b align-top last:border-0">
                    <td className="px-3 py-2">
                      <StatusBadge value={s.status} />
                      {s.pending_offer ? (
                        <PendingOfferNote offer={s.pending_offer} />
                      ) : (
                        <p className="mt-1 max-w-[14rem] text-xs text-muted-foreground">{SLOT_STATUS_HINT[s.status]}</p>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <Link href={`/packages/orders/${s.order_id}`} className="font-mono text-primary whitespace-nowrap underline-offset-4 hover:underline">
                        {s.order_code}
                      </Link>
                      <div className="text-xs text-muted-foreground">{s.label.split(": ")[1] ?? s.label}</div>
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">{formatWat(s.first_visit_at)}</td>
                    <td className="px-3 py-2">
                      <span className="whitespace-nowrap">{formatMinutes(s.waiting_minutes)}</span>
                      {s.overdue ? (
                        <div className="mt-1">
                          <Badge tone="danger">
                            Overdue: {s.unstaffed_days} {s.unstaffed_days === 1 ? "day" : "days"} unfilled
                          </Badge>
                        </div>
                      ) : s.unstaffed_days > 0 ? (
                        <p className="mt-1 text-xs text-muted-foreground">
                          {s.unstaffed_days} {s.unstaffed_days === 1 ? "day" : "days"} unfilled
                        </p>
                      ) : null}
                      {s.refund_option_open ? <p className="mt-1 max-w-[12rem] text-xs text-muted-foreground">The patient may now cancel this place for a refund.</p> : null}
                    </td>
                    <td className="px-3 py-2">
                      <PatientCell patient={s.patient as { full_name?: string | null; phone?: string | null; masked: boolean }} />
                    </td>
                    <td className="px-3 py-2">
                      {s.city}, {s.state}
                    </td>
                    <td className="px-3 py-2 text-right whitespace-nowrap">{formatNaira(s.provider_pay_kobo)}</td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap justify-end gap-2">
                        {mayAssign && ASSIGNABLE_SLOT_STATUSES.includes(s.status) ? (
                          <Button size="sm" variant="outline" onClick={() => setAssigning(s)}>
                            Assign caregiver
                          </Button>
                        ) : null}
                        <Link href={`/bookings/${s.booking_id}`} className="self-center text-primary underline-offset-4 hover:underline">
                          Open booking
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager offset={offset} pageSize={ORDERS_PAGE_SIZE} total={list.data.total} onChange={setOffset} />
        </>
      )}

      {assigning ? (
        <SlotAssignDialog
          bookingId={assigning.booking_id}
          slotLabel={assigning.label}
          onClose={() => setAssigning(null)}
          onDone={setNotice}
        />
      ) : null}
    </div>
  );
}
