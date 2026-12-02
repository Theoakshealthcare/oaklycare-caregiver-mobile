import { Badge } from "@/components/ui/badge";
import { humanize } from "@/lib/format";

type Tone = "neutral" | "success" | "warning" | "danger";

const TONES: Record<string, Tone> = {
  approved: "success",
  verified: "success",
  cleared: "success",
  under_review: "warning",
  pending: "warning",
  in_progress: "warning",
  changes_requested: "warning",
  rejected: "danger",
  suspended: "danger",
  failed: "danger",
  reversed: "danger",
  needs_attention: "danger",
  success: "success",
  processing: "warning",
  pending_approval: "warning",
  accepted: "success",
  en_route: "success",
  completed: "success",
  paid: "success",
  declined: "danger",
  unmatched: "danger",
  address_check: "warning",
  sla_breached: "warning",
  succeeded: "success",
  passed: "success",
  needs_review: "danger",
  missed: "danger",
};

/** Values whose plain humanized form reads wrong (an acronym, say). */
const LABELS: Record<string, string> = {
  sla_breached: "SLA breached",
};

/** The text a status value is shown as, in a badge or a filter option. */
export function statusLabel(value: string | null | undefined): string {
  return (value && LABELS[value]) || humanize(value);
}

/**
 * Status as text plus a tone, so state is never conveyed by colour alone. `label` overrides the text when the tone is borrowed
 * from another status (an admin account is "Active" with the tone of "approved").
 */
export function StatusBadge({ value, label }: { value: string | null | undefined; label?: string }) {
  return <Badge tone={(value && TONES[value]) || "neutral"}>{label ?? statusLabel(value)}</Badge>;
}
