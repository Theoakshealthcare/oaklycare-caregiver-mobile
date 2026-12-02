"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import * as React from "react";

import { useAuth } from "@/components/auth-provider";
import { ChangeTable } from "@/components/change-table";
import { ConfirmActionDialog } from "@/components/confirm-action-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ErrorState, Skeleton } from "@/components/ui/states";
import { errorMessage } from "@/lib/api";
import { formatNaira, formatWat } from "@/lib/format";
import {
  CATALOGUE_KEY,
  type ChangeRow,
  KIND_LABELS,
  PACKAGES_WRITE,
  type PayItem,
  type PlanShare,
  changeRow,
  fetchCatalogue,
  invalidateCatalogue,
  mapCatalogueError,
  parseWeight,
  previewPayWeights,
  putPayWeights,
} from "@/lib/packages";

type Notice = { tone: "success" | "warning"; text: string };

export function PayWeightsView() {
  const query = useQuery({ queryKey: CATALOGUE_KEY, queryFn: fetchCatalogue });
  const [notice, setNotice] = React.useState<Notice | null>(null);
  if (query.isPending) return <Skeleton className="h-64 w-full" aria-label="Loading the pay weights" />;
  if (query.isError) {
    return (
      <ErrorState
        message={`We couldn't load the pay weights. ${errorMessage({ detail: query.error.message }, "")}`.trim()}
        onRetry={() => void query.refetch()}
      />
    );
  }
  // A new version (ours, or another admin's) rebuilds the form from it.
  return <PayForm key={query.data.pay.version} pay={query.data.pay} notice={notice} setNotice={setNotice} />;
}

const shareText = (s: PlanShare) =>
  s.shares.map((x) => `${x.count} × ${KIND_LABELS[x.kind] ?? x.kind} ${formatNaira(x.each_kobo)}`).join(", ");

function PayForm({ pay, notice, setNotice }: { pay: PayItem; notice: Notice | null; setNotice: (m: Notice | null) => void }) {
  const { can } = useAuth();
  const mayEdit = can(PACKAGES_WRITE);
  const queryClient = useQueryClient();
  const [draft, setDraft] = React.useState<Record<string, string>>(() => Object.fromEntries(pay.weights.map((w) => [w.kind, w.weight])));
  const [confirming, setConfirming] = React.useState(false);

  const parsed = Object.fromEntries(pay.weights.map((w) => [w.kind, parseWeight(draft[w.kind] ?? "")]));
  const valid = Object.values(parsed).every((v) => v !== null);
  const proposed = valid ? (parsed as Record<string, string>) : null;
  const changed = proposed ? pay.weights.some((w) => proposed[w.kind] !== w.weight) : false;
  const key = proposed ? JSON.stringify(proposed) : "";
  const preview = useQuery({
    queryKey: [...CATALOGUE_KEY, "pay-preview", key],
    queryFn: () => previewPayWeights(proposed as Record<string, string>),
    enabled: changed,
  });
  const proposedShares = changed ? preview.data?.plan_shares : undefined;

  const weightRows: ChangeRow[] = pay.weights.map((w) =>
    changeRow(w.kind, w.label, w.weight, proposed?.[w.kind] ?? w.weight),
  );
  const shareRows: ChangeRow[] = pay.plan_shares.map((s, i) =>
    changeRow(
      `${s.plan_id}-${i}`,
      s.choice ? `${s.display_name} with ${s.choice}` : s.display_name,
      shareText(s),
      proposedShares?.[i] ? shareText(proposedShares[i]!) : shareText(s),
    ),
  );

  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-2xl font-semibold">Provider pay weights</h1>
        <p className="text-sm text-muted-foreground">
          Each package month pays its providers a share of the plan price after Oakly&apos;s cut ({pay.cut_percent}%, set in{" "}
          <Link href="/settings/booking-policy" className="text-primary underline-offset-4 hover:underline">
            booking policy
          </Link>
          ). The share is split by these weights: with every weight equal, every position of the month is paid the same. A change
          applies to orders made from now on; an order already bought keeps the weights it was sold with.
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          {pay.updated_by_name ? `Last changed by ${pay.updated_by_name}, ${formatWat(pay.updated_at)}.` : "Never edited: every weight is the starting value."}
        </p>
      </div>
      {notice ? (
        <p role="status" className={`rounded-md border p-3 text-sm ${notice.tone === "warning" ? "border-warning/40" : "border-success/40"}`}>
          {notice.text}
        </p>
      ) : null}
      {!mayEdit ? (
        <p className="text-xs text-muted-foreground">Changing the weights needs the pricing.write permission. You can read them here.</p>
      ) : null}

      <form
        className="grid gap-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (proposed && changed && preview.data) setConfirming(true);
        }}
      >
        <section aria-labelledby="weights" className="grid gap-3 rounded-lg border p-4">
          <h2 id="weights" className="text-base font-semibold">
            Weights
          </h2>
          <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-5">
            {pay.weights.map((w) => {
              const bad = parsed[w.kind] === null;
              return (
                <div key={w.kind} className="grid content-start gap-1.5">
                  <Label htmlFor={`w-${w.kind}`}>{w.label}</Label>
                  <Input
                    id={`w-${w.kind}`}
                    inputMode="decimal"
                    value={draft[w.kind] ?? ""}
                    disabled={!mayEdit}
                    aria-invalid={bad}
                    onChange={(e) => setDraft((d) => ({ ...d, [w.kind]: e.target.value }))}
                  />
                  <p className={bad ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
                    {bad ? "More than 0, at most 100, up to 3 decimals." : `Now ${w.weight}`}
                  </p>
                </div>
              );
            })}
          </div>
          {mayEdit ? (
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" disabled={!valid || !changed || !preview.data}>
                Review and save
              </Button>
              {!valid ? <span className="text-xs text-destructive">Fix the highlighted weights first.</span> : null}
              {valid && !changed ? <span className="text-xs text-muted-foreground">No changes to save.</span> : null}
              {changed && preview.isPending ? <span className="text-xs text-muted-foreground">Working out the new pay…</span> : null}
              {changed ? (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setDraft(Object.fromEntries(pay.weights.map((w) => [w.kind, w.weight])))}
                >
                  Discard changes
                </Button>
              ) : null}
            </div>
          ) : null}
          {changed && preview.isError ? (
            <p role="alert" className="text-sm text-destructive">
              We couldn&apos;t work out the new pay. {mapCatalogueError(preview.error).message}
            </p>
          ) : null}
        </section>
      </form>

      <section aria-labelledby="shares" className="grid gap-2 rounded-lg border p-4">
        <h2 id="shares" className="text-base font-semibold">
          What providers get in one month
        </h2>
        <p className="text-xs text-muted-foreground">
          For each plan, each position is paid this per month. {changed ? "The column on the right shows your new weights." : "Change a weight to see the new pay beside the current pay."}
        </p>
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <caption className="sr-only">Provider pay per plan</caption>
            <thead>
              <tr className="text-xs text-muted-foreground">
                <th scope="col" className="py-1 pr-3 font-medium">Plan</th>
                <th scope="col" className="py-1 pr-3 font-medium">Plan price</th>
                <th scope="col" className="py-1 pr-3 font-medium">Pay now</th>
                {changed ? <th scope="col" className="py-1 font-medium">Pay with the new weights</th> : null}
              </tr>
            </thead>
            <tbody>
              {pay.plan_shares.map((s, i) => (
                <tr key={`${s.plan_id}-${i}`} className="border-t align-top">
                  <th scope="row" className="py-1.5 pr-3 text-left font-normal">
                    {s.display_name}
                    {s.choice ? <span className="block text-xs text-muted-foreground">with {s.choice}</span> : null}
                  </th>
                  <td className="py-1.5 pr-3 whitespace-nowrap">{formatNaira(s.monthly_price_kobo)}</td>
                  <td className="py-1.5 pr-3">{shareText(s)}</td>
                  {changed ? (
                    <td className="py-1.5 font-medium">{proposedShares?.[i] ? shareText(proposedShares[i]!) : "…"}</td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {confirming && proposed ? (
        <ConfirmActionDialog
          open
          wide
          onOpenChange={(o) => !o && setConfirming(false)}
          title="Change the provider pay weights?"
          sideEffects="This changes what carers, nurses and specialists will be paid on package orders made from now on. Orders already bought keep the weights they were sold with."
          confirmLabel="Save weights"
          reasonLabel="Why are the weights changing?"
          minReasonLength={3}
          onConfirm={async (reason) => {
            try {
              await putPayWeights({ weights: proposed, version: pay.version, reason });
            } catch (err) {
              const mapped = mapCatalogueError(err);
              if (mapped.kind === "stale") {
                // The weights were reloaded under us: the form below is rebuilt from them, so say so and stop.
                setNotice({ tone: "warning", text: mapped.message });
                await invalidateCatalogue(queryClient);
                return;
              }
              throw new Error(mapped.message);
            }
            await invalidateCatalogue(queryClient);
            setNotice({ tone: "success", text: "The new weights are saved. They apply to package orders made from now on." });
          }}
        >
          <ChangeTable rows={weightRows} label="Old and new weights" />
          <ChangeTable rows={shareRows.filter((r) => r.changed)} label="Old and new pay per plan" />
        </ConfirmActionDialog>
      ) : null}
    </div>
  );
}
