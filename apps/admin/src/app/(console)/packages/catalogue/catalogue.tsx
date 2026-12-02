"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import * as React from "react";

import { useAuth } from "@/components/auth-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ErrorState, Skeleton } from "@/components/ui/states";
import { errorMessage } from "@/lib/api";
import { formatNaira, formatWat } from "@/lib/format";
import {
  type AddonItem,
  CATALOGUE_KEY,
  type Catalogue,
  type ConditionItem,
  FAMILIES,
  FAMILY_LABELS,
  PACKAGES_WRITE,
  type PlanItem,
  TIER_LABELS,
  type TaskItem,
  fetchCatalogue,
  planName,
} from "@/lib/packages";

import { AddonEditDialog, ConditionEditDialog, DiscountsEditDialog, PlanEditDialog, TaskEditDialog } from "./edit-dialogs";

const TABS = [
  { id: "plans", label: "Plans" },
  { id: "addons", label: "Add-ons" },
  { id: "discounts", label: "Discounts" },
  { id: "tasks", label: "Tasks" },
  { id: "conditions", label: "Conditions" },
] as const;
type TabId = (typeof TABS)[number]["id"];

type Editing =
  | { kind: "plan"; item: PlanItem }
  | { kind: "addon"; item: AddonItem }
  | { kind: "discounts" }
  | { kind: "task"; item: TaskItem }
  | { kind: "condition"; item: ConditionItem };

export function CatalogueView() {
  const { can } = useAuth();
  const mayEdit = can(PACKAGES_WRITE);
  const query = useQuery({ queryKey: CATALOGUE_KEY, queryFn: fetchCatalogue });
  const [tab, setTab] = React.useState<TabId>("plans");
  const [editing, setEditing] = React.useState<Editing | null>(null);
  const [notice, setNotice] = React.useState<{ tone: "success" | "warning"; text: string } | null>(null);

  if (query.isPending) return <Skeleton className="h-64 w-full" aria-label="Loading the package catalogue" />;
  if (query.isError) {
    return (
      <ErrorState
        message={`We couldn't load the package catalogue. ${errorMessage({ detail: query.error.message }, "")}`.trim()}
        onRetry={() => void query.refetch()}
      />
    );
  }
  const cat = query.data;
  const close = () => setEditing(null);
  const done = (message: string) => {
    setNotice({ tone: "success", text: message });
    close();
  };
  const stale = (message: string) => {
    setNotice({ tone: "warning", text: message });
    close();
  };

  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-2xl font-semibold">Package catalogue</h1>
        <p className="text-sm text-muted-foreground">
          What patients can buy and what it costs. A change reaches the next quote and the next order; an order already bought
          keeps the price it was sold at. What each package contains can&apos;t be changed here. What providers are paid is on the{" "}
          <Link href="/packages/pay-weights" className="text-primary underline-offset-4 hover:underline">
            pay weights
          </Link>{" "}
          page.
        </p>
      </div>
      {!mayEdit ? (
        <p className="text-xs text-muted-foreground">Changing the catalogue needs the pricing.write permission. You can read it here.</p>
      ) : null}
      {notice ? (
        <p role="status" className={`rounded-md border p-3 text-sm ${notice.tone === "warning" ? "border-warning/40" : "border-success/40"}`}>
          {notice.text}
        </p>
      ) : null}

      <div role="tablist" aria-label="Catalogue sections" className="flex flex-wrap gap-1 border-b">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`panel-${t.id}`}
            type="button"
            onClick={() => setTab(t.id)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${tab === t.id ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="grid gap-3">
        {tab === "plans" ? <Plans cat={cat} mayEdit={mayEdit} onEdit={(item) => setEditing({ kind: "plan", item })} /> : null}
        {tab === "addons" ? <Addons cat={cat} mayEdit={mayEdit} onEdit={(item) => setEditing({ kind: "addon", item })} /> : null}
        {tab === "discounts" ? <Discounts cat={cat} mayEdit={mayEdit} onEdit={() => setEditing({ kind: "discounts" })} /> : null}
        {tab === "tasks" ? <Tasks cat={cat} mayEdit={mayEdit} onEdit={(item) => setEditing({ kind: "task", item })} /> : null}
        {tab === "conditions" ? <Conditions cat={cat} mayEdit={mayEdit} onEdit={(item) => setEditing({ kind: "condition", item })} /> : null}
      </div>

      {editing?.kind === "plan" ? <PlanEditDialog item={editing.item} onClose={close} onDone={done} onStale={stale} /> : null}
      {editing?.kind === "addon" ? <AddonEditDialog item={editing.item} onClose={close} onDone={done} onStale={stale} /> : null}
      {editing?.kind === "discounts" ? (
        <DiscountsEditDialog item={cat.discounts} maxTerm={cat.max_term_months} onClose={close} onDone={done} onStale={stale} />
      ) : null}
      {editing?.kind === "task" ? <TaskEditDialog item={editing.item} onClose={close} onDone={done} onStale={stale} /> : null}
      {editing?.kind === "condition" ? <ConditionEditDialog item={editing.item} onClose={close} onDone={done} onStale={stale} /> : null}
    </div>
  );
}

function Changed({ name, at }: { name?: string | null; at: string }) {
  return <span className="text-xs text-muted-foreground">{name ? `${name}, ${formatWat(at)}` : "Never edited"}</span>;
}

function OnOff({ on }: { on: boolean }) {
  return <Badge tone={on ? "success" : "neutral"}>{on ? "Offered" : "Switched off"}</Badge>;
}

function EditButton({ label, mayEdit, onClick }: { label: string; mayEdit: boolean; onClick: () => void }) {
  if (!mayEdit) return null;
  return (
    <Button size="sm" variant="outline" aria-label={label} onClick={onClick}>
      Edit
    </Button>
  );
}

const th = "px-3 py-2";
const tableWrap = "relative overflow-x-auto rounded-lg border bg-card";
const thead = "border-b bg-muted text-xs uppercase tracking-wide text-muted-foreground";

function Plans({ cat, mayEdit, onEdit }: { cat: Catalogue; mayEdit: boolean; onEdit: (p: PlanItem) => void }) {
  return (
    <>
      {FAMILIES.map((family) => (
        <section key={family} aria-labelledby={`fam-${family}`} className="grid gap-2">
          <h2 id={`fam-${family}`} className="text-base font-semibold">
            {FAMILY_LABELS[family]}
          </h2>
          <div className={tableWrap}>
            <table className="w-full min-w-[44rem] text-left text-sm">
              <caption className="sr-only">{FAMILY_LABELS[family]} plans</caption>
              <thead className={thead}>
                <tr>
                  <th scope="col" className={th}>Tier</th>
                  <th scope="col" className={th}>Contains</th>
                  <th scope="col" className={`${th} text-right`}>Price each month</th>
                  <th scope="col" className={th}>Status</th>
                  <th scope="col" className={th}>Last changed</th>
                  <th scope="col" className={th}>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {cat.plans
                  .filter((p) => p.family === family)
                  .map((p) => (
                    <tr key={p.id} className="border-b align-top last:border-0" data-testid={`plan-${p.family}-${p.tier}`}>
                      <td className="px-3 py-2 font-medium">{TIER_LABELS[p.tier] ?? p.tier}</td>
                      <td className="px-3 py-2">{p.summary}</td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">{formatNaira(p.monthly_price_kobo)}</td>
                      <td className="px-3 py-2">
                        <OnOff on={p.enabled} />
                      </td>
                      <td className="px-3 py-2">
                        <Changed name={p.updated_by_name} at={p.updated_at} />
                      </td>
                      <td className="px-3 py-2 text-right">
                        <EditButton label={`Edit ${planName(p.family, p.tier)}`} mayEdit={mayEdit} onClick={() => onEdit(p)} />
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </>
  );
}

function Addons({ cat, mayEdit, onEdit }: { cat: Catalogue; mayEdit: boolean; onEdit: (a: AddonItem) => void }) {
  return (
    <div className={tableWrap}>
      <table className="w-full min-w-[44rem] text-left text-sm">
        <caption className="sr-only">Add-ons</caption>
        <thead className={thead}>
          <tr>
            <th scope="col" className={th}>Add-on</th>
            <th scope="col" className={th}>Who can buy it</th>
            <th scope="col" className={`${th} text-right`}>Price each month</th>
            <th scope="col" className={th}>Status</th>
            <th scope="col" className={th}>Last changed</th>
            <th scope="col" className={th}>
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {cat.addons.map((a) => (
            <tr key={a.code} className="border-b align-top last:border-0" data-testid={`addon-${a.code}`}>
              <td className="px-3 py-2 font-medium">{a.display_name}</td>
              <td className="px-3 py-2">{a.families.map((f) => FAMILY_LABELS[f] ?? f).join(", ")}</td>
              <td className="px-3 py-2 text-right whitespace-nowrap">{formatNaira(a.monthly_price_kobo)}</td>
              <td className="px-3 py-2">
                <OnOff on={a.enabled} />
              </td>
              <td className="px-3 py-2">
                <Changed name={a.updated_by_name} at={a.updated_at} />
              </td>
              <td className="px-3 py-2 text-right">
                <EditButton label={`Edit ${a.display_name}`} mayEdit={mayEdit} onClick={() => onEdit(a)} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Discounts({ cat, mayEdit, onEdit }: { cat: Catalogue; mayEdit: boolean; onEdit: () => void }) {
  const d = cat.discounts;
  return (
    <section aria-labelledby="disc" className="grid gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="disc" className="text-base font-semibold">
            Upfront-payment discount
          </h2>
          <p className="text-sm text-muted-foreground">
            A flat amount off the whole order, once, for paying a term of at least this many months at checkout. The largest
            step the term reaches applies.
          </p>
        </div>
        {mayEdit ? (
          <Button variant="outline" onClick={onEdit}>
            Edit discounts
          </Button>
        ) : null}
      </div>
      {d.tiers.length === 0 ? (
        <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">There are no discount steps. No order gets an upfront discount.</p>
      ) : (
        <div className={tableWrap}>
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Discount steps</caption>
            <thead className={thead}>
              <tr>
                <th scope="col" className={th}>Term of at least</th>
                <th scope="col" className={`${th} text-right`}>Discount on the order</th>
              </tr>
            </thead>
            <tbody>
              {d.tiers.map((t) => (
                <tr key={t.min_months} className="border-b last:border-0">
                  <td className="px-3 py-2">
                    {t.min_months} {t.min_months === 1 ? "month" : "months"}
                  </td>
                  <td className="px-3 py-2 text-right">{formatNaira(t.discount_kobo)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        <Changed name={d.updated_by_name} at={d.updated_at ?? ""} />
      </p>
    </section>
  );
}

function Tasks({ cat, mayEdit, onEdit }: { cat: Catalogue; mayEdit: boolean; onEdit: (t: TaskItem) => void }) {
  return (
    <>
      {(["carer", "nurse"] as const).map((category) => (
        <section key={category} aria-labelledby={`tasks-${category}`} className="grid gap-2">
          <h2 id={`tasks-${category}`} className="text-base font-semibold">
            {category === "carer" ? "Carer tasks" : "Nurse tasks"}
          </h2>
          <div className={tableWrap}>
            <table className="w-full min-w-[36rem] text-left text-sm">
              <caption className="sr-only">{category === "carer" ? "Carer" : "Nurse"} tasks</caption>
              <thead className={thead}>
                <tr>
                  <th scope="col" className={th}>Task</th>
                  <th scope="col" className={th}>Status</th>
                  <th scope="col" className={th}>Last changed</th>
                  <th scope="col" className={th}>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {cat.tasks
                  .filter((t) => t.category === category)
                  .map((t) => (
                    <tr key={t.code} className="border-b last:border-0">
                      <td className="px-3 py-2">{t.label}</td>
                      <td className="px-3 py-2">
                        <OnOff on={t.enabled} />
                      </td>
                      <td className="px-3 py-2">
                        <Changed name={t.updated_by_name} at={t.updated_at} />
                      </td>
                      <td className="px-3 py-2 text-right">
                        <EditButton label={`Edit task ${t.label}`} mayEdit={mayEdit} onClick={() => onEdit(t)} />
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </>
  );
}

function Conditions({ cat, mayEdit, onEdit }: { cat: Catalogue; mayEdit: boolean; onEdit: (c: ConditionItem) => void }) {
  return (
    <div className={tableWrap}>
      <table className="w-full min-w-[40rem] text-left text-sm">
        <caption className="sr-only">Conditions</caption>
        <thead className={thead}>
          <tr>
            <th scope="col" className={th}>Condition</th>
            <th scope="col" className={th}>Sends to the Combo</th>
            <th scope="col" className={th}>Status</th>
            <th scope="col" className={th}>Last changed</th>
            <th scope="col" className={th}>
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {cat.conditions.map((c) => (
            <tr key={c.code} className="border-b last:border-0">
              <td className="px-3 py-2">{c.label}</td>
              <td className="px-3 py-2">{c.triggers_combo ? <Badge tone="warning">Yes</Badge> : "No"}</td>
              <td className="px-3 py-2">
                <OnOff on={c.enabled} />
              </td>
              <td className="px-3 py-2">
                <Changed name={c.updated_by_name} at={c.updated_at} />
              </td>
              <td className="px-3 py-2 text-right">
                <EditButton label={`Edit condition ${c.label}`} mayEdit={mayEdit} onClick={() => onEdit(c)} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
