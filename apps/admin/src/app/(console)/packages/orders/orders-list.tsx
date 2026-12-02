"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import * as React from "react";

import { Pager } from "@/components/pager";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Input, Select } from "@/components/ui/input";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/states";
import { errorMessage } from "@/lib/api";
import { formatNaira, formatWatDate, humanize } from "@/lib/format";
import { ORDERS_KEY, ORDERS_PAGE_SIZE, ORDER_PAYMENT_STATUSES, ORDER_STATUSES, fetchOrders, planName } from "@/lib/packages";

export function OrdersList() {
  const [status, setStatus] = React.useState("");
  const [payment, setPayment] = React.useState("");
  const [refundOnly, setRefundOnly] = React.useState(false);
  const [code, setCode] = React.useState("");
  const [offset, setOffset] = React.useState(0);
  const list = useQuery({
    queryKey: [...ORDERS_KEY, status, payment, refundOnly, code, offset],
    queryFn: () => fetchOrders({ status, payment_status: payment, refund_required: refundOnly, q: code, offset }),
  });
  const reset = () => setOffset(0);

  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-2xl font-semibold">Package orders</h1>
        <p className="text-sm text-muted-foreground">
          Care packages patients have bought, newest first. The price on an order is the price it was sold at, whatever the
          catalogue says now.
        </p>
      </div>
      <div className="flex flex-wrap items-end gap-4 text-sm">
        <div className="grid gap-1">
          <label htmlFor="order-code">Order code</label>
          <Input
            id="order-code"
            className="w-44"
            placeholder="PKG-"
            value={code}
            maxLength={20}
            onChange={(e) => {
              setCode(e.target.value);
              reset();
            }}
          />
        </div>
        <div className="grid gap-1">
          <label htmlFor="order-status">Status</label>
          <Select
            id="order-status"
            className="w-44"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              reset();
            }}
          >
            <option value="">All</option>
            {ORDER_STATUSES.map((s) => (
              <option key={s} value={s}>
                {humanize(s)}
              </option>
            ))}
          </Select>
        </div>
        <div className="grid gap-1">
          <label htmlFor="order-payment">Payment</label>
          <Select
            id="order-payment"
            className="w-36"
            value={payment}
            onChange={(e) => {
              setPayment(e.target.value);
              reset();
            }}
          >
            <option value="">All</option>
            {ORDER_PAYMENT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {humanize(s)}
              </option>
            ))}
          </Select>
        </div>
        <label className="flex items-center gap-2 pb-2">
          <input
            type="checkbox"
            className="size-4"
            checked={refundOnly}
            onChange={(e) => {
              setRefundOnly(e.target.checked);
              reset();
            }}
          />
          Money to give back only
        </label>
      </div>

      {list.isPending ? (
        <div className="grid gap-2" aria-busy="true" aria-label="Loading package orders">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : list.isError ? (
        <ErrorState
          message={`We couldn't load the orders. ${errorMessage({ detail: list.error.message }, "")}`.trim()}
          onRetry={() => void list.refetch()}
        />
      ) : list.data.items.length === 0 ? (
        <EmptyState
          title="No package orders match"
          hint={status || payment || refundOnly || code ? "Try clearing a filter." : "Orders appear here as soon as a patient starts buying a package."}
        />
      ) : (
        <>
          <div className="relative overflow-x-auto rounded-lg border bg-card">
            <table className="w-full min-w-[56rem] text-left text-sm">
              <caption className="sr-only">Package orders</caption>
              <thead className="border-b bg-muted text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th scope="col" className="px-3 py-2">Order</th>
                  <th scope="col" className="px-3 py-2">Patient</th>
                  <th scope="col" className="px-3 py-2">Package</th>
                  <th scope="col" className="px-3 py-2">Months</th>
                  <th scope="col" className="px-3 py-2 text-right">Total</th>
                  <th scope="col" className="px-3 py-2">Status</th>
                  <th scope="col" className="px-3 py-2">Payment</th>
                  <th scope="col" className="px-3 py-2">Created</th>
                </tr>
              </thead>
              <tbody>
                {list.data.items.map((o) => (
                  <tr key={o.id} className="border-b align-top last:border-0">
                    <td className="px-3 py-2">
                      <Link href={`/packages/orders/${o.id}`} className="font-mono text-primary underline-offset-4 hover:underline">
                        {o.order_code}
                      </Link>
                    </td>
                    <td className="px-3 py-2">
                      {o.patient_name ?? "—"}
                      {o.patient_masked ? <span className="ml-1 text-xs text-muted-foreground">masked</span> : null}
                    </td>
                    <td className="px-3 py-2">{planName(o.family, o.tier)}</td>
                    <td className="px-3 py-2">{o.term_months}</td>
                    <td className="px-3 py-2 text-right whitespace-nowrap">{formatNaira(o.total_kobo)}</td>
                    <td className="px-3 py-2">
                      <StatusBadge value={o.status} />
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap gap-1">
                        <StatusBadge value={o.payment_status} />
                        {o.refund_required ? <Badge tone="danger">Money to give back</Badge> : null}
                      </div>
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">{formatWatDate(o.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager offset={offset} pageSize={ORDERS_PAGE_SIZE} total={list.data.total} onChange={setOffset} />
        </>
      )}
    </div>
  );
}
