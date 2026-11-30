import type { LicenceChecklistItem } from "@/lib/caregivers";

const STATUS_WORDS: Record<LicenceChecklistItem["status"], string> = {
  verified: "Verified",
  pending: "Waiting for review",
  rejected: "Rejected",
  missing: "Not uploaded",
  not_required: "Not required",
};

const STATUS_TONE: Record<LicenceChecklistItem["status"], string> = {
  verified: "text-success",
  pending: "text-foreground",
  rejected: "text-destructive",
  missing: "text-muted-foreground",
  not_required: "text-muted-foreground",
};

/**
 * One row per role the caregiver asked for or was granted: the licence that role needs (the owner's wording) and where it
 * stands. A request grants nothing, so a row says whether an admin has confirmed the skill.
 */
export function LicenceChecklist({ items }: { items: LicenceChecklistItem[] }) {
  if (items.length === 0) return null;
  return (
    <ul data-testid="licence-checklist" className="grid gap-2 text-sm">
      {items.map((item) => (
        <li key={item.service_type} data-testid={`licence-${item.service_type}`} className="flex flex-wrap items-baseline justify-between gap-2 rounded-md border p-2">
          <span>
            <span className="font-medium">{item.label}</span>
            <span className="text-muted-foreground">
              {" · "}
              {item.licence_label}
              {item.granted ? "" : " · skill not confirmed yet"}
            </span>
          </span>
          <span className={STATUS_TONE[item.status]}>{STATUS_WORDS[item.status]}</span>
        </li>
      ))}
    </ul>
  );
}
