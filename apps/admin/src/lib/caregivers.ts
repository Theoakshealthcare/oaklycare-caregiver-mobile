import type { Schemas } from "@oakly/api-client";

import { ApiError, getApi, unwrap } from "./api";

/**
 * Caregiver applications API. Request bodies use the generated schema types. The generated
 * response types for these routes are `unknown` (the backend returns plain dicts), so the response
 * shapes below are written from `app/services/caregiver_approval.py` (`list_applications`,
 * `get_detail`) and the approval SOP. TODO: replace once the backend declares response models.
 */

export type ProfileStatus =
  | "incomplete"
  | "under_review"
  | "changes_requested"
  | "approved"
  | "rejected"
  | "suspended";

export const PROFILE_STATUSES: ProfileStatus[] = [
  "under_review",
  "changes_requested",
  "approved",
  "suspended",
  "rejected",
  "incomplete",
];

export interface ApplicationRow {
  id: string;
  full_name: string;
  state: string | null;
  specialization: string | null;
  years_of_experience: number | null;
  submitted_at: string | null;
  age_in_days: number | null;
  document_count: number;
  identity_verification_status: string;
  background_check_status: string;
  profile_status: ProfileStatus;
  /** "I apply as": a request only. */
  requested_skills: readonly Role[];
  /** The roles an admin has granted. */
  skills: readonly Role[];
}

export interface ApplicationList {
  items: ApplicationRow[];
  total: number;
  limit: number;
  offset: number;
  /** Badge counts: per profile-status tab and independent of the `identity` filter (K5). */
  needs_review_count: number;
  stuck_count: number;
}

/** The `identity` query filter on the queue; `null` means everyone on the tab. */
export type IdentityFilter = "needs_review" | "stuck" | "failed";
export const IDENTITY_FILTERS: IdentityFilter[] = ["needs_review", "stuck", "failed"];

export type Role = "nurse" | "doctor" | "physiotherapist" | "caregiver" | "nutritionist";
export const ROLES: Role[] = ["nurse", "doctor", "physiotherapist", "caregiver", "nutritionist"];

export type IdentityBlock = Schemas["IdentityOut"];
export type IdentityAttempt = Schemas["IdentityAttemptOut"];

export interface DocumentRow {
  id: string;
  document_type: string;
  document_name: string;
  mime_type: string | null;
  file_size: number | null;
  verification_status: string;
  rejection_reason: string | null;
  expires_on: string | null;
  uploaded_at: string | null;
  verified_at: string | null;
  reviewed_by: string | null;
  download_url: string;
  /** The role a licence is for; null = unspecified (counts for every role). */
  service_type: Role | null;
  issuing_body: string | null;
  reference_number: string | null;
}

const ROLE_LABELS: Record<string, string> = {
  nurse: "Nurse",
  doctor: "Doctor",
  physiotherapist: "Physiotherapist",
  caregiver: "Caregiver",
  nutritionist: "Nutritionist / Dietitian",
};

/** A role as an admin reads it ("nurse" -> "Nurse"; "nutritionist" covers dietitians too). */
export function roleLabel(serviceType: string): string {
  return ROLE_LABELS[serviceType] ?? serviceType.charAt(0).toUpperCase() + serviceType.slice(1);
}

/** One line of the licence checklist: a requested or granted role, the licence it needs and where that stands. */
export interface LicenceChecklistItem {
  service_type: Role;
  label: string;
  granted: boolean;
  licence_required: boolean;
  licence_label: string;
  status: "verified" | "pending" | "rejected" | "missing" | "not_required";
  document_ids: string[];
}

export interface SpecialtyCount {
  service_type: Role;
  label: string;
  approved: number;
  available_now: number;
  applications: number;
}

export interface ProviderRole {
  service_type: Role;
  label: string;
  licence_required: boolean;
  licence_label: string;
}

export interface SkillRow {
  service_type: Schemas["SkillIn"]["service_type"];
  sub_specialty: string | null;
}

export interface AuditEntry {
  id: string;
  /** The raw key ("caregiver.view"): show `action_label`. */
  action: string;
  /** What the admin did, in words (ADM-14). Optional so an older API still renders (see `adminActionLabel`). */
  action_label?: string | null;
  admin_user_id: string | null;
  /** The admin's full name; null only if the admin row is gone. */
  admin_name?: string | null;
  entity_type: string;
  entity_id: string;
  reason: string | null;
  created_at: string;
}

/** `GET /admin/caregivers/{id}` `.fallguard` and the answer of `PUT .../fallguard-training`. `blocked_by` is the first thing missing. */
export interface FallguardTraining {
  trained: boolean;
  trained_at: string | null;
  trained_by: string | null;
  can_review_results: boolean;
  clinical_roles: Role[];
  blocked_by: "not_approved" | "not_a_clinician" | "licence_not_verified" | "not_trained" | null;
  blocked_message: string | null;
}

export interface ApplicationDetail {
  profile: {
    id: string;
    email: string;
    full_name: string;
    phone_number: string | null;
    date_of_birth: string | null;
    gender: string | null;
    state: string | null;
    address: string | null;
    emergency_contact_phone: string | null;
    specialization: string | null;
    years_of_experience: number | null;
    preferred_work_hours: string | null;
    service_areas: string[] | null;
    profile_status: ProfileStatus;
    identity_verification_status: string;
    background_check_status: string;
    created_at: string;
  };
  consents: {
    terms_accepted: boolean;
    privacy_policy_accepted: boolean;
    background_check_consent: boolean;
    consent_date: string | null;
  };
  documents: DocumentRow[];
  identity: IdentityBlock;
  background_check: {
    status: string;
    evidence: unknown;
    decided_by: string | null;
    decided_at: string | null;
  };
  decision: {
    approved_by: string | null;
    approved_at: string | null;
    suspended_at: string | null;
    suspension_reason: string | null;
    rejection_reason: string | null;
    changes_requested: unknown;
  };
  skills: SkillRow[];
  /** What the caregiver asked for ("I apply as"): a request only, `[]` when none. Only `skills` are confirmed. */
  requested_skills: SkillRow["service_type"][];
  /** One line per requested or granted role. Absent from an older backend. */
  licence_checklist?: LicenceChecklistItem[];
  /** FallGuard training flag and whether this person can review results today. Absent from an older backend. */
  fallguard?: FallguardTraining;
  audit_history: AuditEntry[];
}

export interface Unmet {
  code: string;
  message: string;
}

/** The 409 from approve/reinstate, and from the identity routes (`IDENTITY_CASE_CHANGED`, `IDENTITY_RESET_NOT_ALLOWED`): `{"detail": {"message", "unmet": [{"code","message"}]}}`. */
export function unmetFromError(error: unknown): { message: string; unmet: Unmet[] } | null {
  if (!(error instanceof ApiError) || error.status !== 409) return null;
  const detail = (error.body as { detail?: unknown } | null)?.detail;
  if (!detail || typeof detail !== "object") return null;
  const { message, unmet } = detail as { message?: unknown; unmet?: unknown };
  if (!Array.isArray(unmet) || unmet.length === 0) return null;
  return {
    message: typeof message === "string" ? message : "This can't be done yet.",
    unmet: unmet.filter((u): u is Unmet => !!u && typeof (u as Unmet).message === "string"),
  };
}

/** Role filter of the queue: `requested` = applied as, `granted` = an admin confirmed it (the approved providers of a specialty). */
export interface RoleFilter {
  role: Role;
  kind: "requested" | "granted";
}

/** On the tabs that hold people with confirmed skills the role filter means "approved as"; elsewhere "applied as". */
export function roleFilterKind(status: ProfileStatus): RoleFilter["kind"] {
  return status === "approved" || status === "suspended" ? "granted" : "requested";
}

export async function listApplications(
  profile_status: ProfileStatus,
  limit: number,
  offset: number,
  identity: IdentityFilter | null = null,
  role: RoleFilter | null = null,
): Promise<ApplicationList> {
  const result = await getApi().GET("/api/v1/admin/caregivers", {
    params: {
      query: {
        profile_status,
        limit,
        offset,
        ...(identity ? { identity } : {}),
        ...(role ? (role.kind === "granted" ? { skill: role.role } : { requested_role: role.role }) : {}),
      },
    },
  });
  return unwrap(result) as ApplicationList;
}

export async function getSpecialties(): Promise<SpecialtyCount[]> {
  const result = await getApi().GET("/api/v1/admin/caregivers/specialties");
  return (unwrap(result) as { specialties: SpecialtyCount[] }).specialties;
}

export async function listProviderRoles(): Promise<ProviderRole[]> {
  return unwrap(await getApi().GET("/api/v1/admin/provider-roles")) as ProviderRole[];
}

export async function updateProviderRole(
  role: Role,
  body: { licence_required: boolean; licence_label: string; reason?: string },
): Promise<ProviderRole> {
  return unwrap(
    await getApi().PUT("/api/v1/admin/provider-roles/{service_type}", { params: { path: { service_type: role } }, body }),
  ) as ProviderRole;
}

export async function getApplication(id: string): Promise<ApplicationDetail> {
  const result = await getApi().GET("/api/v1/admin/caregivers/{caregiver_id}", {
    params: { path: { caregiver_id: id } },
  });
  return unwrap(result) as ApplicationDetail;
}

export async function decideDocument(docId: string, body: Schemas["DocumentDecision"]) {
  return unwrap(
    await getApi().POST("/api/v1/admin/caregivers/documents/{doc_id}/decision", {
      params: { path: { doc_id: docId } },
      body,
    }),
  );
}

export async function decideIdentity(id: string, body: Schemas["IdentityDecision"]) {
  return unwrap(
    await getApi().POST("/api/v1/admin/caregivers/{caregiver_id}/identity-decision", {
      params: { path: { caregiver_id: id } },
      body,
    }),
  );
}

export async function resetIdentity(id: string, body: Schemas["IdentityReset"]) {
  return unwrap(
    await getApi().POST("/api/v1/admin/caregivers/{caregiver_id}/identity-reset", {
      params: { path: { caregiver_id: id } },
      body,
    }),
  ) as { attempts_used: number; attempts_max: number } | null;
}

export async function decideBackgroundCheck(id: string, body: Schemas["BackgroundCheckDecision"]) {
  return unwrap(
    await getApi().POST("/api/v1/admin/caregivers/{caregiver_id}/background-check-decision", {
      params: { path: { caregiver_id: id } },
      body,
    }),
  );
}

export async function saveSkills(id: string, skills: Schemas["SkillIn"][]) {
  return unwrap(
    await getApi().PUT("/api/v1/admin/caregivers/{caregiver_id}/skills", {
      params: { path: { caregiver_id: id } },
      body: { skills },
    }),
  );
}

/** Set or clear FallGuard training (`caregivers.approve`). Idempotent; each real change is audited with the reason. */
export async function setFallguardTraining(id: string, trained: boolean, reason?: string): Promise<FallguardTraining> {
  const result = await unwrap(
    await getApi().PUT("/api/v1/admin/caregivers/{caregiver_id}/fallguard-training", {
      params: { path: { caregiver_id: id } },
      body: { trained, reason: reason?.trim() || null },
    }),
  );
  return result as FallguardTraining;
}

export async function approveCaregiver(id: string) {
  return unwrap(
    await getApi().POST("/api/v1/admin/caregivers/{caregiver_id}/approve", {
      params: { path: { caregiver_id: id } },
    }),
  );
}

export async function rejectCaregiver(id: string, reason: string) {
  return unwrap(
    await getApi().POST("/api/v1/admin/caregivers/{caregiver_id}/reject", {
      params: { path: { caregiver_id: id } },
      body: { reason },
    }),
  );
}

export async function requestChanges(id: string, items: string[], note: string) {
  return unwrap(
    await getApi().POST("/api/v1/admin/caregivers/{caregiver_id}/request-changes", {
      params: { path: { caregiver_id: id } },
      body: { items, note },
    }),
  );
}

export async function suspendCaregiver(id: string, reason: string) {
  return unwrap(
    await getApi().POST("/api/v1/admin/caregivers/{caregiver_id}/suspend", {
      params: { path: { caregiver_id: id } },
      body: { reason },
    }),
  );
}

export async function reinstateCaregiver(id: string) {
  return unwrap(
    await getApi().POST("/api/v1/admin/caregivers/{caregiver_id}/reinstate", {
      params: { path: { caregiver_id: id } },
    }),
  );
}

/** Fetch a document through the authorized download route and return a blob for inline viewing. */
export async function fetchDocumentBlob(documentId: string): Promise<Blob> {
  const result = await getApi().GET("/api/v1/caregiver/documents/{document_id}/file", {
    params: { path: { document_id: documentId } },
    parseAs: "blob",
  });
  return unwrap(result) as Blob;
}
