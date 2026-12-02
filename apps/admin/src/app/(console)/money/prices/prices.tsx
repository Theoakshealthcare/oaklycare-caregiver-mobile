"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as React from "react";

import { useAuth } from "@/components/auth-provider";
import { ConfirmActionDialog } from "@/components/confirm-action-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ErrorState, Skeleton } from "@/components/ui/states";
import { errorMessage } from "@/lib/api";
import { formatWat } from "@/lib/format";
import {
  type CatalogRow,
  type PriceDraft,
  type PriceVersion,
  type PriceWrite,
  PRICES_CATALOG_KEY,
  PRICES_HISTORY_KEY,
  PRICES_LATEST_KEY,
  PRICES_WRITE,
  SERVICE_LABELS,
  SERVICE_TYPES,
  type ServiceType,
  changeRows,
  draftFrom,
  draftToBody,
  effectiveMultiplier,
  fetchCatalog,
  fetchLatestPrices,
  fetchPriceHistory,
  formatPerHour,
  invalidatePrices,
  mapPriceError,
  parseNumber,
  pricePerHour,
  publishPrices,
  setServiceEnabled,
  validateDraft,
} from "@/lib/prices";

const HISTORY_SHOWN = 10;

export function PricesView() {
  const { can } = useAuth();
  const mayEdit = can(PRICES_WRITE);
  const latest = useQuery({ queryKey: PRICES_LATEST_KEY, queryFn: fetchLatestPrices });
  const catalog = useQuery({ queryKey: PRICES_CATALOG_KEY, queryFn: fetchCatalog });
  const history = useQuery({ queryKey: PRICES_HISTORY_KEY, queryFn: fetchPriceHistory });
  // Lives here, not in the form: a saved version rebuilds the form (new key) and must not wipe the confirmation.
  const [notice, setNotice] = React.useState<string | null>(null);

  if (latest.isPending || catalog.isPending) return <Skeleton className="h-64 w-full" aria-label="Loading prices" />;
  if (latest.isError || catalog.isError) {
    const failed = latest.isError ? latest : catalog;
    return (
      <ErrorState
        message={`We couldn't load the prices. ${errorMessage({ detail: failed.error?.message }, "")}`.trim()}
        onRetry={() => {
          void latest.refetch();
          void catalog.refetch();
        }}
      />
    );
  }
  return (
    <PricesForm
      // A new version (ours, or one another admin published) rebuilds the form from it.
      key={latest.data?.id ?? "none"}
      version={latest.data}
      catalog={catalog.data}
      history={history}
      mayEdit={mayEdit}
      notice={notice}
      setNotice={setNotice}
    />
  );
}

interface Pending {
  before: PriceVersion | null;
  body: Omit<PriceWrite, "reason">;
}

function PricesForm({
  version,
  catalog,
  history,
  mayEdit,
  notice,
  setNotice,
}: {
  version: PriceVersion | null;
  catalog: CatalogRow[];
  history: { isPending: boolean; isError: boolean; data?: PriceVersion[]; refetch: () => unknown };
  mayEdit: boolean;
  notice: string | null;
  setNotice: (message: string | null) => void;
}) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = React.useState<PriceDraft>(() => draftFrom(version));
  const [pending, setPending] = React.useState<Pending | null>(null);
  const [toggle, setToggle] = React.useState<{ row: CatalogRow; enable: boolean } | null>(null);

  const { errors, valid } = validateDraft(draft);
  const body = valid ? draftToBody(draft) : null;
  const changed = body ? version === null || changeRows(version, body).some((r) => r.changed) : false;
  const baseFee = parseNumber(draft.baseFee);
  const catalogByType = new Map(catalog.map((r) => [r.service_type, r]));

  const set = (patch: Partial<PriceDraft>) => setDraft((d) => ({ ...d, ...patch }));

  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Prices</h1>
        <p className="text-sm text-muted-foreground">
          {version
            ? `Current version published ${formatWat(version.created_at)}.`
            : "No prices have been published yet. Nothing can be booked until you publish the first version."}{" "}
          Every save publishes a new version; old versions are kept and bookings keep the price they were made at. A
          service&apos;s price per hour is the base fee times its multiplier.
        </p>
      </div>
      {notice ? (
        <p role="status" className="rounded-md border border-success/40 p-3 text-sm">
          {notice}
        </p>
      ) : null}
      {!mayEdit ? (
        <p className="text-xs text-muted-foreground">Changing prices needs the pricing.write permission. You can read them here.</p>
      ) : null}

      <form
        className="grid gap-6"
        onSubmit={(e) => {
          e.preventDefault();
          if (body && changed) setPending({ before: version, body });
        }}
        noValidate
      >
        <section aria-labelledby="g-base" className="grid gap-3 rounded-lg border p-4">
          <h2 id="g-base" className="text-base font-semibold">
            Base pricing
          </h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <NumberField
              label="Base fee per hour (naira)"
              help="1 kobo to ₦1,000,000, at most 2 decimals."
              value={draft.baseFee}
              error={errors.baseFee}
              disabled={!mayEdit}
              onChange={(baseFee) => set({ baseFee })}
            />
            <NumberField
              label="Platform fee (percent)"
              help="Added on top of the service fee. 0 to 100."
              value={draft.platformFeePercent}
              error={errors.platformFeePercent}
              disabled={!mayEdit}
              onChange={(platformFeePercent) => set({ platformFeePercent })}
            />
            <NumberField
              label="Discount (percent)"
              help="Taken off the service fee. 0 to 100."
              value={draft.discount}
              error={errors.discount}
              disabled={!mayEdit}
              onChange={(discount) => set({ discount })}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-3 sm:items-start">
            <label className="flex items-center gap-2 text-sm sm:pt-7">
              <input
                type="checkbox"
                className="size-4"
                checked={draft.surgeOn}
                disabled={!mayEdit}
                onChange={(e) => set({ surgeOn: e.target.checked })}
              />
              Surge pricing on
            </label>
            <NumberField
              label="Surge multiplier"
              help="1 to 5. Used only while surge pricing is on."
              value={draft.surgeMultiplier}
              error={errors.surgeMultiplier}
              disabled={!mayEdit || !draft.surgeOn}
              onChange={(surgeMultiplier) => set({ surgeMultiplier })}
            />
          </div>
        </section>

        <section aria-labelledby="g-services" className="grid gap-3 rounded-lg border p-4">
          <div>
            <h2 id="g-services" className="text-base font-semibold">
              Services
            </h2>
            <p className="text-xs text-muted-foreground">
              A multiplier of 10 or less gives a service its price. Leave it blank for no price (the nurse is then sold at
              1.0). A service is bookable only when it is switched on <em>and</em> priced in the saved version.
            </p>
          </div>
          <div className="grid gap-3">
            {SERVICE_TYPES.map((service) => (
              <ServiceRow
                key={service}
                service={service}
                typed={draft.multipliers[service]}
                error={errors.multipliers[service] ?? null}
                baseFee={baseFee}
                row={catalogByType.get(service)}
                mayEdit={mayEdit}
                onChange={(value) => set({ multipliers: { ...draft.multipliers, [service]: value } })}
                onToggle={(row, enable) => setToggle({ row, enable })}
              />
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            The price per hour is the service fee before surge, discount and the platform fee. Switching a service on or
            off acts on the saved version straight away; save your price changes first.
          </p>
        </section>

        {mayEdit ? (
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={!valid || !changed}>
              {version ? "Review and save new version" : "Review and publish first version"}
            </Button>
            {!valid ? <span className="text-xs text-destructive">Fix the highlighted fields first.</span> : null}
            {valid && !changed ? <span className="text-xs text-muted-foreground">No changes to save.</span> : null}
            {changed ? (
              <Button type="button" variant="ghost" onClick={() => setDraft(draftFrom(version))}>
                Discard changes
              </Button>
            ) : null}
          </div>
        ) : null}
      </form>

      <History query={history} />

      {pending ? (
        <ConfirmActionDialog
          open
          onOpenChange={(open) => !open && setPending(null)}
          title={pending.before ? "Publish a new price version?" : "Publish the first price version?"}
          sideEffects="This becomes the live price for everything booked or quoted from now on. Existing bookings keep the price they were made at. The old version stays in the history."
          confirmLabel="Publish prices"
          reasonLabel="Why are the prices changing?"
          onConfirm={async (reason) => {
            try {
              await publishPrices({ ...pending.body, reason }, pending.before?.id ?? null);
            } catch (err) {
              const mapped = mapPriceError(err);
              // Someone published in between: fetch their version so the page is no longer stale.
              if (mapped.kind === "superseded") await invalidatePrices(queryClient);
              throw new Error(mapped.message);
            }
            await invalidatePrices(queryClient);
            setNotice("The new prices are live. They apply to bookings and quotes made from now on.");
          }}
        >
          <ChangeTable rows={changeRows(pending.before, pending.body)} />
        </ConfirmActionDialog>
      ) : null}

      {toggle ? (
        <ConfirmActionDialog
          open
          onOpenChange={(open) => !open && setToggle(null)}
          title={`Switch ${toggle.enable ? "on" : "off"} ${toggle.row.display_name}?`}
          sideEffects={
            toggle.enable
              ? "Patients can book this service as soon as it is switched on, if it has a price in the saved version."
              : "Patients can no longer book this service. Bookings already made are not affected."
          }
          confirmLabel={toggle.enable ? "Switch on" : "Switch off"}
          destructive={!toggle.enable}
          reasonLabel="Why are you changing it?"
          onConfirm={async (reason) => {
            try {
              await setServiceEnabled(toggle.row, toggle.enable, reason);
            } catch (err) {
              throw new Error(mapPriceError(err).message);
            }
            await invalidatePrices(queryClient);
            setNotice(`${toggle.row.display_name} is now switched ${toggle.enable ? "on" : "off"}.`);
          }}
        />
      ) : null}
    </div>
  );
}

function NumberField({
  label,
  help,
  value,
  error,
  disabled,
  onChange,
}: {
  label: string;
  help: string;
  value: string;
  error: string | null;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const id = React.useId();
  return (
    <div className="grid content-start gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        inputMode="decimal"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error !== null}
        aria-describedby={`${id}-help`}
      />
      <p id={`${id}-help`} className={error ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
        {error ?? help}
      </p>
    </div>
  );
}

function ServiceRow({
  service,
  typed,
  error,
  baseFee,
  row,
  mayEdit,
  onChange,
  onToggle,
}: {
  service: ServiceType;
  typed: string;
  error: string | null;
  baseFee: number | null;
  row: CatalogRow | undefined;
  mayEdit: boolean;
  onChange: (value: string) => void;
  onToggle: (row: CatalogRow, enable: boolean) => void;
}) {
  const id = React.useId();
  const label = SERVICE_LABELS[service];
  const perHour = error ? null : pricePerHour(baseFee, effectiveMultiplier(service, typed));
  return (
    <div className="grid gap-3 rounded-md border p-3 sm:grid-cols-[10rem_9rem_1fr_auto] sm:items-start" data-testid={`service-${service}`}>
      <div className="text-sm font-medium sm:pt-2">{label}</div>
      <div className="grid gap-1">
        <Label htmlFor={id} className="sr-only">
          {label} multiplier
        </Label>
        <Input
          id={id}
          inputMode="decimal"
          value={typed}
          disabled={!mayEdit}
          placeholder={service === "nurse" ? "1.0 if blank" : "No price"}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={error !== null}
          aria-describedby={error ? `${id}-err` : undefined}
        />
        {error ? (
          <p id={`${id}-err`} className="text-xs text-destructive">
            {error}
          </p>
        ) : null}
      </div>
      <div className="text-sm sm:pt-2" aria-label={`${label} price per hour`}>
        <span className="font-medium">{formatPerHour(perHour)}</span>
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:pt-1">
        {row ? (
          <>
            <Badge tone={row.priced ? "success" : "neutral"}>{row.priced ? "Priced" : "Not priced"}</Badge>
            <Badge tone={row.bookable ? "success" : "neutral"}>{row.bookable ? "Bookable" : "Not bookable"}</Badge>
            <ServiceSwitch row={row} label={label} mayEdit={mayEdit} onToggle={onToggle} />
          </>
        ) : (
          <Badge>Not in the catalogue</Badge>
        )}
      </div>
    </div>
  );
}

function ServiceSwitch({
  row,
  label,
  mayEdit,
  onToggle,
}: {
  row: CatalogRow;
  label: string;
  mayEdit: boolean;
  onToggle: (row: CatalogRow, enable: boolean) => void;
}) {
  if (!mayEdit) return <span className="text-sm text-muted-foreground">{row.enabled ? "Switched on" : "Switched off"}</span>;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={row.enabled}
      aria-label={`${label} switched on`}
      onClick={() => onToggle(row, !row.enabled)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${row.enabled ? "bg-primary" : "bg-muted"}`}
    >
      <span
        className={`inline-block size-4 rounded-full bg-card shadow transition-transform ${row.enabled ? "translate-x-6" : "translate-x-1"}`}
      />
    </button>
  );
}

function ChangeTable({ rows }: { rows: ReturnType<typeof changeRows> }) {
  return (
    <table className="w-full text-sm" aria-label="Old and new prices">
      <thead>
        <tr className="text-left text-xs text-muted-foreground">
          <th className="py-1 pr-2 font-medium">Setting</th>
          <th className="py-1 pr-2 font-medium">Now</th>
          <th className="py-1 font-medium">New</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.key} className={r.changed ? "font-medium" : "text-muted-foreground"} data-changed={r.changed}>
            <th scope="row" className="py-1 pr-2 text-left font-normal">
              {r.label}
            </th>
            <td className="py-1 pr-2">{r.before}</td>
            <td className="py-1">{r.changed ? r.after : "No change"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function History({ query }: { query: { isPending: boolean; isError: boolean; data?: PriceVersion[]; refetch: () => unknown } }) {
  const [all, setAll] = React.useState(false);
  if (query.isPending) return <Skeleton className="h-24 w-full" aria-label="Loading price history" />;
  if (query.isError) {
    return <ErrorState message="We couldn't load the version history." onRetry={() => void query.refetch()} />;
  }
  const versions = query.data ?? [];
  const shown = all ? versions : versions.slice(0, HISTORY_SHOWN);
  return (
    <section aria-labelledby="g-history" className="grid gap-2 rounded-lg border p-4">
      <h2 id="g-history" className="text-base font-semibold">
        Version history
      </h2>
      {versions.length === 0 ? (
        <p className="text-sm text-muted-foreground">No versions yet.</p>
      ) : (
        <div className="relative overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="py-1 pr-3 font-medium">Published</th>
                <th className="py-1 pr-3 font-medium">Base fee</th>
                <th className="py-1 pr-3 font-medium">Platform</th>
                <th className="py-1 pr-3 font-medium">Discount</th>
                <th className="py-1 pr-3 font-medium">Surge</th>
                <th className="py-1 font-medium">Multipliers</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((v, i) => (
                <tr key={v.id} className="border-t align-top">
                  <td className="py-1.5 pr-3">
                    {formatWat(v.created_at)} {i === 0 ? <Badge tone="success">Current</Badge> : null}
                  </td>
                  <td className="py-1.5 pr-3">{formatPerHour(v.base_fee).replace(" / hour", "")}</td>
                  <td className="py-1.5 pr-3">{v.platform_fee_percent}%</td>
                  <td className="py-1.5 pr-3">{v.discount ?? 0}%</td>
                  <td className="py-1.5 pr-3">{v.surge_pricing ? `On, ${v.surge_multiplier ?? 1}x` : "Off"}</td>
                  <td className="py-1.5">
                    {SERVICE_TYPES.filter((s) => v.multipliers?.[s] !== undefined)
                      .map((s) => `${SERVICE_LABELS[s]} ${v.multipliers?.[s]}x`)
                      .join(", ") || "None"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {versions.length > HISTORY_SHOWN && !all ? (
        <Button variant="ghost" size="sm" className="justify-self-start" onClick={() => setAll(true)}>
          Show all {versions.length} versions
        </Button>
      ) : null}
      <p className="text-xs text-muted-foreground">Who changed it and why is in the audit log.</p>
    </section>
  );
}
