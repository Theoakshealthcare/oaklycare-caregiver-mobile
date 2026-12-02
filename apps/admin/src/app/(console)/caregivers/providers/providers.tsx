"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import * as React from "react";

import { useAuth } from "@/components/auth-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ErrorState, Skeleton } from "@/components/ui/states";
import { errorMessage } from "@/lib/api";
import { type ProviderRole, getSpecialties, listProviderRoles, roleLabel, updateProviderRole } from "@/lib/caregivers";

const SPECIALTIES_KEY = ["caregiver-specialties"] as const;
const ROLES_KEY = ["provider-roles"] as const;

/** Approved providers per specialty (each count opens the queue filtered to it) and the licence each role must show. */
export function ProvidersView() {
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const specialties = useQuery({ queryKey: SPECIALTIES_KEY, queryFn: getSpecialties });
  const roles = useQuery({ queryKey: ROLES_KEY, queryFn: listProviderRoles });
  const mayEdit = can("caregivers.approve");

  if (specialties.isPending || roles.isPending) return <Skeleton className="h-48 w-full" aria-label="Loading providers" />;
  if (specialties.isError || roles.isError) {
    const error = specialties.error ?? roles.error;
    return (
      <ErrorState
        message={`We couldn't load the providers. ${errorMessage({ detail: error?.message }, "")}`.trim()}
        onRetry={() => {
          void specialties.refetch();
          void roles.refetch();
        }}
      />
    );
  }

  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Providers</h1>
        <p className="text-sm text-muted-foreground">Who can take visits, by specialty, and what each role must show to be approved.</p>
      </div>

      <section aria-labelledby="specialties-h" className="grid gap-2">
        <h2 id="specialties-h" className="text-base font-semibold">Specialties</h2>
        <div className="relative overflow-x-auto rounded-lg border bg-card">
          <table className="w-full min-w-[36rem] text-left text-sm">
            <caption className="sr-only">Providers per specialty</caption>
            <thead className="border-b bg-muted text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th scope="col" className="px-3 py-2">Specialty</th>
                <th scope="col" className="px-3 py-2">Approved</th>
                <th scope="col" className="px-3 py-2">Available now</th>
                <th scope="col" className="px-3 py-2">Applications</th>
              </tr>
            </thead>
            <tbody>
              {specialties.data.map((s) => (
                <tr key={s.service_type} data-testid={`specialty-${s.service_type}`} className="border-b last:border-0">
                  <td className="px-3 py-2 font-medium">{s.label}</td>
                  <td className="px-3 py-2">
                    <Link className="underline-offset-4 hover:underline" href={`/caregivers/applications?status=approved&role=${s.service_type}`}>
                      {s.approved}
                    </Link>
                  </td>
                  <td className="px-3 py-2">{s.available_now}</td>
                  <td className="px-3 py-2">
                    <Link className="underline-offset-4 hover:underline" href={`/caregivers/applications?status=under_review&role=${s.service_type}`}>
                      {s.applications}
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-muted-foreground">
          Available now means switched on with a recent location, so a visit can be offered to them.
        </p>
      </section>

      <section aria-labelledby="rules-h" className="grid gap-2">
        <h2 id="rules-h" className="text-base font-semibold">Licence rules</h2>
        <p className="text-sm text-muted-foreground">
          Whether a role needs a licence before approval, and what the document is called in the app. Use a generic name; the
          caregiver types who issued it. {mayEdit ? "" : "Changing a rule needs the caregivers.approve permission."}
        </p>
        <div className="grid gap-3">
          {roles.data.map((role) => (
            <RoleRuleRow
              key={`${role.service_type}-${role.licence_required}-${role.licence_label}`}
              role={role}
              editable={mayEdit}
              onSaved={() => queryClient.invalidateQueries({ queryKey: ROLES_KEY })}
            />
          ))}
        </div>
      </section>
    </div>
  );
}

function RoleRuleRow({ role, editable, onSaved }: { role: ProviderRole; editable: boolean; onSaved: () => Promise<unknown> }) {
  const [required, setRequired] = React.useState(role.licence_required);
  const [label, setLabel] = React.useState(role.licence_label);
  const [busy, setBusy] = React.useState(false);
  const [message, setMessage] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState(false);
  const dirty = required !== role.licence_required || label.trim() !== role.licence_label;
  const id = React.useId();

  async function save() {
    setBusy(true);
    setMessage(null);
    setSaved(false);
    try {
      await updateProviderRole(role.service_type, { licence_required: required, licence_label: label.trim() });
      await onSaved();
      setSaved(true);
    } catch (error) {
      setMessage(errorMessage(error instanceof Error ? { detail: error.message } : error, "We couldn't save this rule."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div data-testid={`rule-${role.service_type}`} className="flex flex-wrap items-center gap-3 rounded-md border p-3">
      <span className="w-48 text-sm font-medium">{roleLabel(role.service_type)}</span>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={required} disabled={!editable} onChange={(e) => { setRequired(e.target.checked); setSaved(false); }} />
        Licence required
      </label>
      <label htmlFor={id} className="sr-only">
        Licence document name for {roleLabel(role.service_type)}
      </label>
      <Input id={id} className="w-80" value={label} maxLength={80} disabled={!editable} onChange={(e) => { setLabel(e.target.value); setSaved(false); }} />
      {editable ? (
        <Button size="sm" disabled={!dirty || busy || label.trim() === ""} onClick={() => void save()}>
          Save
        </Button>
      ) : null}
      {saved ? (
        <span role="status" className="text-sm text-muted-foreground">
          Saved.
        </span>
      ) : null}
      {message ? (
        <span role="alert" className="text-sm text-destructive">
          {message}
        </span>
      ) : null}
    </div>
  );
}
