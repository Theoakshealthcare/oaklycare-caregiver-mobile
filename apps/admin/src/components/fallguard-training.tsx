"use client";

import { Loader2 } from "lucide-react";
import * as React from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { errorMessage } from "@/lib/api";
import { type FallguardTraining as Training, roleLabel } from "@/lib/caregivers";
import { formatWat } from "@/lib/format";

/**
 * Why this caregiver cannot review yet, in words for the admin. The API's `blocked_message` is written to the caregiver ("Your
 * Oakly account is not approved yet."), so the console says it in the third person and falls back to it only for a reason it
 * does not know.
 */
const BLOCKED_FOR_ADMIN: Record<string, string> = {
  not_approved: "This caregiver's account is not approved yet.",
  not_a_clinician: "Only approved nurses, physiotherapists and doctors can review a FallGuard result.",
  licence_not_verified: "Their professional licence has to be verified first.",
  not_trained: "They need FallGuard training from Oakly first.",
};

/**
 * The FallGuard training switch. A trained, approved nurse, physiotherapist or doctor with a verified licence may review the
 * FallGuard risk level of the clients they are visiting. The switch writes the flag only: whether the person can review today
 * is the server's answer (`can_review_results`), and what is still missing is shown beside it so nobody thinks it took effect.
 */
export function FallguardTrainingControl({
  training,
  editable,
  onSet,
}: {
  training: Training;
  editable: boolean;
  onSet: (trained: boolean, reason: string) => Promise<void>;
}) {
  const [reason, setReason] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const next = !training.trained;

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await onSet(next, reason);
      setReason("");
    } catch (err) {
      setError(errorMessage(err instanceof Error ? { detail: err.message } : err, "We couldn't save this."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-3 text-sm" data-testid="fallguard-training">
      <p>
        <span className="font-medium">{training.trained ? "FallGuard training: done" : "FallGuard training: not done"}</span>
        {training.trained && training.trained_at ? <span className="text-muted-foreground"> · set {formatWat(training.trained_at)}</span> : null}
      </p>
      {training.can_review_results ? (
        <p data-testid="fallguard-can-review" className="text-muted-foreground">
          Can review clients&apos; FallGuard risk levels (as {training.clinical_roles.map(roleLabel).join(", ")}).
        </p>
      ) : (
        <p data-testid="fallguard-blocked" className="text-muted-foreground">
          Cannot review FallGuard results yet.{" "}
          {(training.blocked_by && BLOCKED_FOR_ADMIN[training.blocked_by]) ?? training.blocked_message ?? ""}
        </p>
      )}
      {editable ? (
        <div className="flex flex-wrap items-center gap-2">
          <Input
            aria-label="Reason (optional)"
            className="w-72"
            placeholder="Reason (optional), kept in the history"
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <Button size="sm" variant={next ? "default" : "outline"} disabled={busy} onClick={() => void submit()}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
            {next ? "Mark FallGuard training done" : "Remove FallGuard training"}
          </Button>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
