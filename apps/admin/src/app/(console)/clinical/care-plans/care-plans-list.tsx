"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import * as React from "react";

import { Pager } from "@/components/pager";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/states";
import { errorMessage } from "@/lib/api";
import {
  CARE_PLANS_KEY,
  EMPTY_FILTERS,
  PAGE_SIZE,
  PLAN_STATUSES,
  type CarePlanFilters,
  fetchCarePlans,
} from "@/lib/care-plans";
import { formatWat, humanize } from "@/lib/format";

/** Plans across all clients, newest change first. The rows carry no plan text; open a plan for its medicines. */
export function CarePlansList() {
  const [filters, setFilters] = React.useState<CarePlanFilters>(EMPTY_FILTERS);
  const [qDraft, setQDraft] = React.useState("");
  const [offset, setOffset] = React.useState(0);
  const query = useQuery({
    queryKey: [...CARE_PLANS_KEY, "list", filters, offset],
    queryFn: () => fetchCarePlans(filters, offset),
  });
  const filtered = filters.status !== "" || filters.q !== "";

  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-2xl font-semibold">Care plans</h1>
        <p className="text-sm text-muted-foreground">
          Newest change first. Open a plan to read its medicines, the medication notice and who changed what. Opening a plan is
          recorded in the audit log.
        </p>
      </div>

      <form
        className="flex flex-wrap items-end gap-3 rounded-lg border bg-card p-3 text-sm"
        onSubmit={(e) => {
          e.preventDefault();
          setFilters((f) => ({ ...f, q: qDraft }));
          setOffset(0);
        }}
      >
        <div className="grid gap-1">
          <label htmlFor="plan-q">Client name</label>
          <Input id="plan-q" className="w-64" value={qDraft} onChange={(e) => setQDraft(e.target.value)} />
        </div>
        <div className="grid gap-1">
          <label htmlFor="plan-status">Status</label>
          <Select
            id="plan-status"
            className="w-40"
            value={filters.status}
            onChange={(e) => {
              setFilters((f) => ({ ...f, status: e.target.value as CarePlanFilters["status"] }));
              setOffset(0);
            }}
          >
            <option value="">All</option>
            {PLAN_STATUSES.map((s) => (
              <option key={s} value={s}>
                {humanize(s)}
              </option>
            ))}
          </Select>
        </div>
        <Button type="submit">Search</Button>
      </form>

      {query.isError ? (
        <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
      ) : !query.data ? (
        <Skeleton className="h-32 w-full" />
      ) : query.data.items.length === 0 ? (
        <EmptyState
          title={filtered ? "No care plan matches." : "No care plans yet."}
          hint={filtered ? "Check the name, or clear the filters." : "Plans appear once a nurse or caregiver starts one."}
        />
      ) : (
        <div className="relative overflow-x-auto rounded-lg border">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Client</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Active medicines</th>
                <th className="px-3 py-2">Author</th>
                <th className="px-3 py-2">Updated</th>
              </tr>
            </thead>
            <tbody>
              {query.data.items.map((p) => (
                <tr key={p.id} className="border-t">
                  <td className="px-3 py-2">
                    <Link className="font-medium underline" href={`/clinical/care-plans/${p.id}`}>
                      {p.client.full_name}
                    </Link>
                  </td>
                  <td className="px-3 py-2">
                    <Badge tone={p.status === "active" ? "success" : "neutral"}>{humanize(p.status)}</Badge>
                  </td>
                  <td className="px-3 py-2">{p.medication_count}</td>
                  <td className="px-3 py-2">{p.author.name}</td>
                  <td className="px-3 py-2">{formatWat(p.updated_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {query.data ? <Pager offset={offset} pageSize={PAGE_SIZE} total={query.data.total} onChange={setOffset} /> : null}
    </div>
  );
}
