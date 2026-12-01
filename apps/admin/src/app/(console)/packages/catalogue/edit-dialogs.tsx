"use client";

import { useQueryClient } from "@tanstack/react-query";
import * as React from "react";

import { ChangeTable } from "@/components/change-table";
import { ConfirmActionDialog } from "@/components/confirm-action-dialog";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatNaira } from "@/lib/format";
import {
  type AddonItem,
  type ChangeRow,
  type ConditionItem,
  type DiscountsItem,
  FAMILIES,
  FAMILY_LABELS,
  type PlanItem,
  type TaskItem,
  changeRow,
  invalidateCatalogue,
  koboToInput,
  mapCatalogueError,
  nairaTextToKobo,
  planName,
  priceRow,
  putAddon,
  putCondition,
  putDiscounts,
  putPlan,
  putTask,
} from "@/lib/packages";

const MIN_REASON = 3;
const MAX_PLAN_NAIRA = 10_000_000;
const MAX_ADDON_NAIRA = 5_000_000;
const MAX_DISCOUNT_NAIRA = 5_000_000;

interface DialogProps<T> {
  item: T;
  onClose: () => void;
  onDone: (notice: string) => void;
  /** The item changed under the admin. The page has been reloaded; the dialog's numbers are old, so the page closes it and says so. */
  onStale: (message: string) => void;
}

/** Run a save, reload the catalogue on a refusal that may mean it changed (a stale version), and turn errors into a sentence. */
function useSave(onDone: (notice: string) => void, onStale: (message: string) => void) {
  const queryClient = useQueryClient();
  return async (run: () => Promise<unknown>, notice: string) => {
    try {
      await run();
    } catch (err) {
      const mapped = mapCatalogueError(err);
      if (mapped.kind === "stale" || mapped.kind === "missing") {
        await invalidateCatalogue(queryClient);
        onStale(mapped.message);
        return;
      }
      throw new Error(mapped.message);
    }
    await invalidateCatalogue(queryClient);
    onDone(notice);
  };
}

function Field({ label, help, error, children, id }: { label: string; help?: string; error?: string | null; children: React.ReactNode; id: string }) {
  return (
    <div className="grid content-start gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error || help ? <p className={error ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>{error ?? help}</p> : null}
    </div>
  );
}

function nameError(value: string, max: number): string | null {
  if (!value.trim()) return "Type a name.";
  return value.length > max ? `At most ${max} characters.` : null;
}

function sortError(value: string): string | null {
  return /^\d+$/.test(value) && Number(value) <= 1000 ? null : "A whole number from 0 to 1000.";
}

function moneyError(value: string, maxNaira: number, allowZero = false): string | null {
  const kobo = nairaTextToKobo(value, allowZero);
  if (kobo === null) return "Type an amount in naira, such as 180000 or 180000.50.";
  return kobo > maxNaira * 100 ? `At most ₦${maxNaira.toLocaleString("en-NG")}.` : null;
}

const onOff = (v: boolean) => (v ? "On" : "Off");

function Toggle({ label, checked, onChange, id }: { label: string; checked: boolean; onChange: (v: boolean) => void; id: string }) {
  return (
    <label htmlFor={id} className="flex items-center gap-2 text-sm">
      <input id={id} type="checkbox" className="size-4" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

export function PlanEditDialog({ item, onClose, onDone, onStale }: DialogProps<PlanItem>) {
  const save = useSave(onDone, onStale);
  const [name, setName] = React.useState(item.display_name);
  const [desc, setDesc] = React.useState(item.description ?? "");
  const [price, setPrice] = React.useState(koboToInput(item.monthly_price_kobo));
  const [enabled, setEnabled] = React.useState(item.enabled);
  const [sort, setSort] = React.useState(String(item.sort_order));
  const ids = [React.useId(), React.useId(), React.useId(), React.useId(), React.useId()];
  const errors = {
    name: nameError(name, 60),
    price: moneyError(price, MAX_PLAN_NAIRA),
    sort: sortError(sort),
    desc: desc.length > 500 ? "At most 500 characters." : null,
  };
  const valid = !errors.name && !errors.price && !errors.sort && !errors.desc;
  const kobo = nairaTextToKobo(price) ?? item.monthly_price_kobo;
  const rows: ChangeRow[] = [
    priceRow("Price", item.monthly_price_kobo, kobo),
    changeRow("name", "Name", item.display_name, name.trim()),
    changeRow("on", "Offered to patients", onOff(item.enabled), onOff(enabled)),
    changeRow("sort", "Order in the list", String(item.sort_order), sort),
    changeRow("desc", "Description", item.description ?? "None", desc.trim() || "None"),
  ];
  const changed = rows.some((r) => r.changed);
  return (
    <ConfirmActionDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={`Change ${planName(item.family, item.tier)}?`}
      sideEffects="Patients see the new price in their next quote, and orders made from now on use it. Orders already bought keep the price they were sold at. A higher tier must cost more, and Carers cost less than Nurses, which cost less than the Combo."
      confirmLabel="Save change"
      reasonLabel="Why is it changing?"
      minReasonLength={MIN_REASON}
      extraValid={valid && changed}
      onConfirm={(reason) =>
        save(
          () =>
            putPlan(item, {
              display_name: name.trim(),
              description: desc.trim() || null,
              monthly_price_kobo: kobo,
              enabled,
              sort_order: Number(sort),
              version: item.version,
              reason,
            }),
          `${planName(item.family, item.tier)} is saved. New quotes and orders use it.`,
        )
      }
    >
      <p className="text-xs text-muted-foreground">What the package contains ({item.summary}) is fixed and can&apos;t be changed here.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id={ids[0]!} label="Name" error={errors.name}>
          <Input id={ids[0]} value={name} onChange={(e) => setName(e.target.value)} aria-invalid={errors.name !== null} />
        </Field>
        <Field id={ids[1]!} label="Price each month (naira)" error={errors.price} help="Whole kobo at most, for example 180000.">
          <Input id={ids[1]} inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} aria-invalid={errors.price !== null} />
        </Field>
        <Field id={ids[2]!} label="Order in the list" error={errors.sort}>
          <Input id={ids[2]} inputMode="numeric" value={sort} onChange={(e) => setSort(e.target.value)} aria-invalid={errors.sort !== null} />
        </Field>
        <div className="flex items-end pb-1">
          <Toggle id={ids[3]!} label="Offered to patients" checked={enabled} onChange={setEnabled} />
        </div>
      </div>
      <Field id={ids[4]!} label="Description (optional)" error={errors.desc}>
        <Textarea id={ids[4]} rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} />
      </Field>
      <ChangeTable rows={rows} label="Old and new plan values" />
    </ConfirmActionDialog>
  );
}

export function AddonEditDialog({ item, onClose, onDone, onStale }: DialogProps<AddonItem>) {
  const save = useSave(onDone, onStale);
  const [name, setName] = React.useState(item.display_name);
  const [desc, setDesc] = React.useState(item.description ?? "");
  const [price, setPrice] = React.useState(koboToInput(item.monthly_price_kobo));
  const [families, setFamilies] = React.useState<string[]>(item.families);
  const [enabled, setEnabled] = React.useState(item.enabled);
  const [sort, setSort] = React.useState(String(item.sort_order));
  const ids = [React.useId(), React.useId(), React.useId(), React.useId(), React.useId()];
  const errors = {
    name: nameError(name, 60),
    price: moneyError(price, MAX_ADDON_NAIRA),
    sort: sortError(sort),
    families: families.length === 0 ? "Choose at least one package family." : null,
    desc: desc.length > 500 ? "At most 500 characters." : null,
  };
  const valid = Object.values(errors).every((e) => e === null);
  const kobo = nairaTextToKobo(price) ?? item.monthly_price_kobo;
  const ordered = FAMILIES.filter((f) => families.includes(f));
  const familyText = (list: readonly string[]) => (list.length ? list.map((f) => FAMILY_LABELS[f]).join(", ") : "None");
  const rows: ChangeRow[] = [
    priceRow("Price", item.monthly_price_kobo, kobo),
    changeRow("name", "Name", item.display_name, name.trim()),
    changeRow("fam", "Who can buy it", familyText(item.families), familyText(ordered)),
    changeRow("on", "Offered to patients", onOff(item.enabled), onOff(enabled)),
    changeRow("sort", "Order in the list", String(item.sort_order), sort),
    changeRow("desc", "Description", item.description ?? "None", desc.trim() || "None"),
  ];
  return (
    <ConfirmActionDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={`Change ${item.display_name}?`}
      sideEffects="Patients see the new price in their next quote, and orders made from now on use it. Orders already bought keep the price they were sold at."
      confirmLabel="Save change"
      reasonLabel="Why is it changing?"
      minReasonLength={MIN_REASON}
      extraValid={valid && rows.some((r) => r.changed)}
      onConfirm={(reason) =>
        save(
          () =>
            putAddon(item.code, {
              display_name: name.trim(),
              description: desc.trim() || null,
              monthly_price_kobo: kobo,
              families: ordered,
              enabled,
              sort_order: Number(sort),
              version: item.version,
              reason,
            }),
          `${item.display_name} is saved. New quotes and orders use it.`,
        )
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id={ids[0]!} label="Name" error={errors.name}>
          <Input id={ids[0]} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field id={ids[1]!} label="Price each month (naira)" error={errors.price}>
          <Input id={ids[1]} inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} aria-invalid={errors.price !== null} />
        </Field>
        <Field id={ids[2]!} label="Order in the list" error={errors.sort}>
          <Input id={ids[2]} inputMode="numeric" value={sort} onChange={(e) => setSort(e.target.value)} />
        </Field>
        <div className="flex items-end pb-1">
          <Toggle id={ids[3]!} label="Offered to patients" checked={enabled} onChange={setEnabled} />
        </div>
      </div>
      <fieldset className="grid gap-1.5">
        <legend className="text-sm font-medium">Who can buy it</legend>
        {FAMILIES.map((f) => (
          <label key={f} className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-4"
              checked={families.includes(f)}
              onChange={(e) => setFamilies((cur) => (e.target.checked ? [...cur, f] : cur.filter((x) => x !== f)))}
            />
            {FAMILY_LABELS[f]}
          </label>
        ))}
        {errors.families ? <p className="text-xs text-destructive">{errors.families}</p> : null}
      </fieldset>
      <Field id={ids[4]!} label="Description (optional)" error={errors.desc}>
        <Textarea id={ids[4]} rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} />
      </Field>
      <ChangeTable rows={rows} label="Old and new add-on values" />
    </ConfirmActionDialog>
  );
}

interface TierDraft {
  months: string;
  amount: string;
}

export function DiscountsEditDialog({ item, maxTerm, onClose, onDone, onStale }: DialogProps<DiscountsItem> & { maxTerm: number }) {
  const save = useSave(onDone, onStale);
  const [tiers, setTiers] = React.useState<TierDraft[]>(item.tiers.map((t) => ({ months: String(t.min_months), amount: koboToInput(t.discount_kobo) })));
  const parsed = tiers.map((t) => ({
    months: /^\d+$/.test(t.months) ? Number(t.months) : null,
    kobo: nairaTextToKobo(t.amount, true),
  }));
  const rowErrors = tiers.map((t, i) => {
    const p = parsed[i]!;
    if (p.months === null || p.months < 1) return "Months: a whole number of 1 or more.";
    if (p.months > maxTerm) return `No package is sold for more than ${maxTerm} months.`;
    if (p.kobo === null || p.kobo > MAX_DISCOUNT_NAIRA * 100) return "Discount: an amount in naira, such as 5000, up to ₦5,000,000.";
    if (parsed.some((q, j) => j < i && q.months === p.months)) return "Two steps start at the same number of months.";
    return null;
  });
  const sorted = parsed
    .filter((p): p is { months: number; kobo: number } => p.months !== null && p.kobo !== null)
    .sort((a, b) => a.months - b.months);
  const orderError = sorted.some((s, i) => i > 0 && s.kobo < sorted[i - 1]!.kobo)
    ? "A longer term can't get a smaller discount than a shorter one."
    : null;
  const valid = rowErrors.every((e) => e === null) && !orderError && tiers.length <= 12;
  const before = new Map(item.tiers.map((t) => [t.min_months, t.discount_kobo]));
  const after = new Map(sorted.map((s) => [s.months, s.kobo]));
  const months = [...new Set([...before.keys(), ...after.keys()])].sort((a, b) => a - b);
  const rows: ChangeRow[] = months.map((m) =>
    changeRow(
      String(m),
      `From ${m} ${m === 1 ? "month" : "months"}`,
      before.has(m) ? formatNaira(before.get(m)) : "No discount",
      after.has(m) ? formatNaira(after.get(m)) : "No discount",
    ),
  );
  const changed = rows.some((r) => r.changed);
  return (
    <ConfirmActionDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Change the upfront discount?"
      sideEffects="Each step is a flat amount off the whole order, once, for a term of at least that many months; the largest step the term reaches applies. It applies to quotes and orders made from now on. Orders already bought keep their discount."
      confirmLabel="Save discounts"
      reasonLabel="Why are the discounts changing?"
      minReasonLength={MIN_REASON}
      extraValid={valid && changed}
      onConfirm={(reason) =>
        save(
          () =>
            putDiscounts({
              tiers: sorted.map((s) => ({ min_months: s.months, discount_kobo: s.kobo })),
              version: item.version,
              reason,
            }),
          "The discounts are saved. New quotes and orders use them.",
        )
      }
    >
      <div className="grid gap-2">
        {tiers.map((t, i) => (
          <div key={i} className="grid gap-1" data-testid={`tier-${i}`}>
            <div className="flex flex-wrap items-end gap-2">
              <div className="grid gap-1">
                <Label htmlFor={`months-${i}`}>From (months)</Label>
                <Input
                  id={`months-${i}`}
                  className="w-28"
                  inputMode="numeric"
                  value={t.months}
                  onChange={(e) => setTiers((cur) => cur.map((x, j) => (j === i ? { ...x, months: e.target.value } : x)))}
                  aria-invalid={rowErrors[i] !== null}
                />
              </div>
              <div className="grid gap-1">
                <Label htmlFor={`amount-${i}`}>Discount (naira)</Label>
                <Input
                  id={`amount-${i}`}
                  className="w-40"
                  inputMode="decimal"
                  value={t.amount}
                  onChange={(e) => setTiers((cur) => cur.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))}
                  aria-invalid={rowErrors[i] !== null}
                />
              </div>
              <Button type="button" variant="ghost" size="sm" onClick={() => setTiers((cur) => cur.filter((_, j) => j !== i))}>
                Remove step {i + 1}
              </Button>
            </div>
            {rowErrors[i] ? <p className="text-xs text-destructive">{rowErrors[i]}</p> : null}
          </div>
        ))}
        {orderError ? <p className="text-xs text-destructive">{orderError}</p> : null}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="justify-self-start"
          disabled={tiers.length >= 12}
          onClick={() => setTiers((cur) => [...cur, { months: "", amount: "" }])}
        >
          Add a step
        </Button>
        {tiers.length === 0 ? <p className="text-xs text-muted-foreground">With no steps, no order gets an upfront discount.</p> : null}
      </div>
      <ChangeTable rows={rows} label="Old and new discounts" />
    </ConfirmActionDialog>
  );
}

export function TaskEditDialog({ item, onClose, onDone, onStale }: DialogProps<TaskItem>) {
  const save = useSave(onDone, onStale);
  const [label, setLabel] = React.useState(item.label);
  const [enabled, setEnabled] = React.useState(item.enabled);
  const [sort, setSort] = React.useState(String(item.sort_order));
  const ids = [React.useId(), React.useId(), React.useId()];
  const errors = { label: nameError(label, 120), sort: sortError(sort) };
  const rows = [
    changeRow("label", "Wording", item.label, label.trim()),
    changeRow("on", "Shown to patients", onOff(item.enabled), onOff(enabled)),
    changeRow("sort", "Order in the list", String(item.sort_order), sort),
  ];
  return (
    <ConfirmActionDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={`Change the task "${item.label}"?`}
      sideEffects="Patients see the change straight away. A task that is switched off disappears from the list they choose from; orders already bought keep it. At least one task of each kind must stay on."
      confirmLabel="Save change"
      reasonLabel="Why is it changing?"
      minReasonLength={MIN_REASON}
      extraValid={!errors.label && !errors.sort && rows.some((r) => r.changed)}
      onConfirm={(reason) =>
        save(
          () => putTask(item.code, { label: label.trim(), enabled, sort_order: Number(sort), version: item.version, reason }),
          `"${label.trim()}" is saved.`,
        )
      }
    >
      <Field id={ids[0]!} label="Wording" error={errors.label}>
        <Input id={ids[0]} value={label} onChange={(e) => setLabel(e.target.value)} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id={ids[1]!} label="Order in the list" error={errors.sort}>
          <Input id={ids[1]} inputMode="numeric" value={sort} onChange={(e) => setSort(e.target.value)} />
        </Field>
        <div className="flex items-end pb-1">
          <Toggle id={ids[2]!} label="Shown to patients" checked={enabled} onChange={setEnabled} />
        </div>
      </div>
      <ChangeTable rows={rows} label="Old and new task values" />
    </ConfirmActionDialog>
  );
}

export function ConditionEditDialog({ item, onClose, onDone, onStale }: DialogProps<ConditionItem>) {
  const save = useSave(onDone, onStale);
  const [label, setLabel] = React.useState(item.label);
  const [combo, setCombo] = React.useState(item.triggers_combo);
  const [enabled, setEnabled] = React.useState(item.enabled);
  const [sort, setSort] = React.useState(String(item.sort_order));
  const ids = [React.useId(), React.useId(), React.useId(), React.useId()];
  const errors = { label: nameError(label, 120), sort: sortError(sort) };
  const yes = (v: boolean) => (v ? "Yes" : "No");
  const rows = [
    changeRow("label", "Wording", item.label, label.trim()),
    changeRow("combo", "Sends to the Combo", yes(item.triggers_combo), yes(combo)),
    changeRow("on", "Shown to patients", onOff(item.enabled), onOff(enabled)),
    changeRow("sort", "Order in the list", String(item.sort_order), sort),
  ];
  return (
    <ConfirmActionDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={`Change the condition "${item.label}"?`}
      sideEffects="Patients see the change straight away. When a patient picks both carer and nurse tasks and a condition that sends to the Combo, the server offers the Combo package, which costs more."
      confirmLabel="Save change"
      reasonLabel="Why is it changing?"
      minReasonLength={MIN_REASON}
      extraValid={!errors.label && !errors.sort && rows.some((r) => r.changed)}
      onConfirm={(reason) =>
        save(
          () =>
            putCondition(item.code, {
              label: label.trim(),
              triggers_combo: combo,
              enabled,
              sort_order: Number(sort),
              version: item.version,
              reason,
            }),
          `"${label.trim()}" is saved.`,
        )
      }
    >
      <Field id={ids[0]!} label="Wording" error={errors.label}>
        <Input id={ids[0]} value={label} onChange={(e) => setLabel(e.target.value)} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id={ids[1]!} label="Order in the list" error={errors.sort}>
          <Input id={ids[1]} inputMode="numeric" value={sort} onChange={(e) => setSort(e.target.value)} />
        </Field>
        <div className="grid content-end gap-2 pb-1">
          <Toggle id={ids[2]!} label="Sends to the Combo" checked={combo} onChange={setCombo} />
          <Toggle id={ids[3]!} label="Shown to patients" checked={enabled} onChange={setEnabled} />
        </div>
      </div>
      <ChangeTable rows={rows} label="Old and new condition values" />
    </ConfirmActionDialog>
  );
}
