"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import * as React from "react";

import { Badge } from "@/components/ui/badge";
import { ErrorState, Skeleton } from "@/components/ui/states";
import { errorMessage } from "@/lib/api";
import {
  ACTION_LABEL,
  CARE_PLANS_KEY,
  type CarePlan,
  FREQUENCY_LABEL,
  type Medication,
  type MedicationRecord,
  type MedicationRevision,
  RISK_TONE,
  changedFieldsLabel,
  daysOfWeekLabel,
  doseLine,
  fetchCarePlan,
  fetchMedicationRecord,
  planLastDay,
} from "@/lib/care-plans";
import { formatWat, formatWatDate, humanize } from "@/lib/format";

/** Every open of a plan or its medication record is an audit entry: never polled, never refetched on focus, dropped from the
 * cache when the page is left. */
const NO_REFETCH = {
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
  refetchInterval: false,
  staleTime: 0,
  gcTime: 0,
} as const;

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[10rem_1fr] gap-2 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** The plan itself, read only: what the nurse wrote in the caregiver app. */
function PlanSummary({ p }: { p: CarePlan }) {
  const lastDay = planLastDay(p.start_date, p.duration_days);
  return (
    <section className="grid content-start gap-3 rounded-lg border p-4" aria-label="Plan">
      <h2 className="text-base font-semibold">Plan</h2>
      <dl className="grid gap-1.5">
        <Row label="Diagnosis">
          <span className="whitespace-pre-wrap">{p.diagnosis}</span>
        </Row>
        <Row label="Risk level">
          <Badge tone={RISK_TONE[p.risk_level]}>{humanize(p.risk_level)}</Badge>
        </Row>
        <Row label="Starts">{formatWatDate(p.start_date)}</Row>
        <Row label="Duration">
          {p.duration_days} day{p.duration_days === 1 ? "" : "s"}
          {lastDay ? `, to ${formatWatDate(lastDay)}` : ""}
        </Row>
        <Row label="Review due">
          {p.review_due_on ? formatWatDate(p.review_due_on) : "Not set"}
          {p.review_every_days ? ` (every ${p.review_every_days} day${p.review_every_days === 1 ? "" : "s"})` : ""}
        </Row>
        <Row label="Allergies">{p.allergies.length > 0 ? p.allergies.join(", ") : "None recorded"}</Row>
        {p.special_instructions.length > 0 ? (
          <Row label="Special instructions">
            <ul className="grid gap-0.5">
              {p.special_instructions.map((text, i) => (
                <li key={`${i}-${text}`} className="whitespace-pre-wrap">
                  {text}
                </li>
              ))}
            </ul>
          </Row>
        ) : null}
      </dl>

      <h3 className="text-sm font-medium">Goals</h3>
      {p.goals.length === 0 ? (
        <p className="text-sm text-muted-foreground">No goals recorded.</p>
      ) : (
        <ul className="grid gap-2" aria-label="Goals">
          {p.goals.map((g) => (
            <li key={g.id} className="grid gap-0.5 rounded-md border p-3 text-sm" aria-label={`Goal ${g.title}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-medium">{g.title}</span>
                <Badge tone={g.status === "achieved" ? "success" : "neutral"}>{humanize(g.status)}</Badge>
              </div>
              <span className="text-muted-foreground">
                {humanize(g.frequency)}
                {g.target ? ` · Target: ${g.target}` : ""}
              </span>
            </li>
          ))}
        </ul>
      )}

      <h3 className="text-sm font-medium">Tasks</h3>
      {p.tasks.length === 0 ? (
        <p className="text-sm text-muted-foreground">No tasks recorded.</p>
      ) : (
        <ul className="grid gap-2" aria-label="Tasks">
          {p.tasks.map((t) => (
            <li key={t.id} className="flex flex-wrap items-baseline justify-between gap-2 rounded-md border p-3 text-sm" aria-label={`Task ${t.title}`}>
              <span className="font-medium">{t.title}</span>
              <span className="text-muted-foreground">
                {humanize(t.time_slot)}
                {t.time_of_day ? `, ${t.time_of_day}` : ""} · {daysOfWeekLabel(t.days_of_week)}
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">Read only here. Nurses write and change the plan in the caregiver app.</p>
    </section>
  );
}

function MedicationRow({ m }: { m: Medication }) {
  const stopped = m.status !== "active";
  const times = m.times_of_day.join(", ");
  return (
    <li className="grid gap-1 rounded-md border p-3 text-sm" aria-label={`Medicine ${m.name}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className={stopped ? "font-medium text-muted-foreground" : "font-medium"}>{m.name}</span>
        <span className="text-muted-foreground">
          {FREQUENCY_LABEL[m.frequency]}
          {times ? ` · ${times}` : ""}
        </span>
      </div>
      {doseLine(m) ? <p className="text-muted-foreground">{doseLine(m)}</p> : null}
      {m.reason ? <p className="text-muted-foreground">For: {m.reason}</p> : null}
      {m.prescribed_by ? <p className="text-muted-foreground">Prescribed by {m.prescribed_by}</p> : null}
      {m.note ? <p className="whitespace-pre-wrap">{m.note}</p> : null}
      <p className="text-xs text-muted-foreground">
        From {formatWatDate(m.start_date)}
        {m.end_date ? ` to ${formatWatDate(m.end_date)}` : ""}
        {stopped ? ` · Stopped ${formatWat(m.stopped_at)}` : ""}
      </p>
    </li>
  );
}

function Snapshot({ label, m }: { label: string; m: Medication | null | undefined }) {
  return (
    <div className="grid gap-0.5 rounded-md bg-muted p-2 text-xs">
      <span className="font-medium">{label}</span>
      {m ? (
        <>
          <span>{m.name}</span>
          <span className="text-muted-foreground">{[doseLine(m), FREQUENCY_LABEL[m.frequency], m.times_of_day.join(", ")].filter(Boolean).join(" · ")}</span>
          {m.note ? <span className="whitespace-pre-wrap text-muted-foreground">{m.note}</span> : null}
        </>
      ) : (
        <span className="text-muted-foreground">Erased or none.</span>
      )}
    </div>
  );
}

function HistoryItem({ r }: { r: MedicationRevision }) {
  const who = r.actor.name ?? humanize(r.actor.type);
  const fields = changedFieldsLabel(r);
  return (
    <li className="grid gap-2 rounded-md border p-3 text-sm" aria-label={`${ACTION_LABEL[r.action]} by ${who}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span>
          <span className="font-medium">{ACTION_LABEL[r.action]}</span> by {who}
          <span className="text-muted-foreground"> ({humanize(r.actor.type)})</span>
        </span>
        <span className="text-muted-foreground">{formatWat(r.created_at)}</span>
      </div>
      {fields ? <p className="text-xs text-muted-foreground">Changed: {fields}</p> : null}
      {r.supervisor_confirmed ? (
        <p className="text-xs">
          <Badge tone="neutral">Caregiver states they spoke to the Clinical/Nursing Supervisor</Badge>
        </p>
      ) : null}
      <div className="grid gap-2 sm:grid-cols-2">
        {r.action === "add" ? null : <Snapshot label="Before" m={r.before} />}
        <Snapshot label={r.action === "add" ? "Recorded" : "After"} m={r.after} />
      </div>
    </li>
  );
}

function AiCheck({ record }: { record: MedicationRecord }) {
  if (!record.ai_check_enabled) {
    return (
      <p className="text-sm text-muted-foreground" data-testid="ai-check-off">
        The automatic interaction and dose check is switched off. Nothing about these medicines is sent to an AI service.
      </p>
    );
  }
  const check = record.ai_check;
  if (!check) {
    return <p className="text-sm text-muted-foreground">No automatic check has run for this plan yet.</p>;
  }
  return (
    <div className="grid gap-2" data-testid="ai-check">
      <p className="text-xs font-medium text-warning">{check.label}</p>
      {check.findings.length === 0 ? (
        <p className="text-sm">The check found no interaction or dose inconsistency in {check.medication_count} medicine(s).</p>
      ) : (
        <ul className="grid gap-2">
          {check.findings.map((f, i) => (
            <li key={`${i}-${f.text}`} className="rounded-md border border-warning/40 p-3 text-sm">
              <Badge tone="warning">{f.kind === "interaction" ? "Possible interaction" : "Possible dose inconsistency"}</Badge>
              {f.medications.length > 0 ? <span className="ml-2 font-medium">{f.medications.join(" + ")}</span> : null}
              <p className="mt-1">{f.text}</p>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">Checked {formatWat(check.checked_at)}.</p>
    </div>
  );
}

export function CarePlanView({ id }: { id: string }) {
  const plan = useQuery({ queryKey: [...CARE_PLANS_KEY, "detail", id], queryFn: () => fetchCarePlan(id), ...NO_REFETCH });
  const record = useQuery({ queryKey: [...CARE_PLANS_KEY, "medication-record", id], queryFn: () => fetchMedicationRecord(id), ...NO_REFETCH });

  const back = (
    <Link className="inline-flex items-center gap-1 text-sm underline" href="/clinical/care-plans">
      <ArrowLeft className="size-4" aria-hidden /> Care plans
    </Link>
  );
  if (plan.isPending) return <Skeleton className="h-48 w-full" aria-label="Loading care plan" />;
  if (plan.isError) {
    return (
      <div className="grid gap-4">
        {back}
        <ErrorState message={`We couldn't load this care plan. ${errorMessage(plan.error)}`.trim()} onRetry={() => void plan.refetch()} />
      </div>
    );
  }
  const p = plan.data;
  const active = p.medications.filter((m) => m.status === "active");
  const stopped = p.medications.filter((m) => m.status !== "active");

  return (
    <div className="grid gap-4">
      {back}
      <div>
        <h1 className="text-2xl font-semibold">{p.client.full_name}</h1>
        <p className="text-sm text-muted-foreground">
          <Badge tone={p.status === "active" ? "success" : "neutral"}>{humanize(p.status)}</Badge> · Plan by {p.author.name} · Updated{" "}
          {formatWat(p.updated_at)}
        </p>
      </div>

      <PlanSummary p={p} />

      <section className="grid content-start gap-3 rounded-lg border p-4" aria-label="Medications">
        <h2 className="text-base font-semibold">Medications</h2>
        {record.data ? (
          <p role="note" data-testid="medication-notice" className="rounded-md bg-muted p-3 text-sm">
            {record.data.notice}
          </p>
        ) : record.isError ? (
          <ErrorState message={`We couldn't load the medication notice and history. ${errorMessage(record.error)}`.trim()} onRetry={() => void record.refetch()} />
        ) : (
          <Skeleton className="h-12 w-full" aria-label="Loading medication notice" />
        )}
        <p className="text-xs text-muted-foreground">
          Read only here. Nurses and caregivers add and edit medicines in the caregiver app, and a nurse stops one.
        </p>

        {p.medications.length === 0 ? (
          <p className="text-sm text-muted-foreground" data-testid="medications-empty">
            No medications recorded yet.
          </p>
        ) : (
          <>
            <ul className="grid gap-2" aria-label="Active medicines">
              {active.map((m) => (
                <MedicationRow key={m.id} m={m} />
              ))}
            </ul>
            {stopped.length > 0 ? (
              <div className="grid gap-2">
                <h3 className="text-sm font-medium text-muted-foreground">Stopped</h3>
                <ul className="grid gap-2" aria-label="Stopped medicines">
                  {stopped.map((m) => (
                    <MedicationRow key={m.id} m={m} />
                  ))}
                </ul>
              </div>
            ) : null}
          </>
        )}
      </section>

      <section className="grid content-start gap-3 rounded-lg border p-4" aria-label="Automatic check">
        <h2 className="text-base font-semibold">Interaction and dose check</h2>
        {record.data ? <AiCheck record={record.data} /> : <Skeleton className="h-8 w-full" />}
      </section>

      <section className="grid content-start gap-3 rounded-lg border p-4" aria-label="Medication change history">
        <h2 className="text-base font-semibold">Change history</h2>
        {record.data ? (
          record.data.history.length === 0 ? (
            <p className="text-sm text-muted-foreground">No changes recorded since the history began.</p>
          ) : (
            <ul className="grid gap-3">
              {record.data.history.map((r) => (
                <HistoryItem key={r.id} r={r} />
              ))}
            </ul>
          )
        ) : (
          <Skeleton className="h-16 w-full" />
        )}
      </section>
    </div>
  );
}
