import type { Schemas } from "@oakly/api-client";

import { api } from "@/src/api/client";
import { appendPickedFile } from "@/src/api/filePart";
import { unwrap } from "@/src/api/unwrap";
import { markProfileEdited } from "@/src/onboarding/reviewEdits";

export type CaregiverProfile = Schemas["CaregiverProfile"];
export type CaregiverProfileStep1 = Schemas["CaregiverProfileStep1"];
export type CaregiverProfileStep2 = Schemas["CaregiverProfileStep2"];
export type CaregiverConsent = Schemas["CaregiverConsentData"];
export type DocumentUploadResponse = Schemas["DocumentUploadResponse"];

/** `profile_status` state machine (backend guide, section 4). */
export type ProfileStatus =
  | "incomplete"
  | "under_review"
  | "changes_requested"
  | "rejected"
  | "approved"
  | "suspended";

const PROFILE_STATUSES: readonly ProfileStatus[] = [
  "incomplete",
  "under_review",
  "changes_requested",
  "rejected",
  "approved",
  "suspended",
];

export interface ChangesRequested {
  items: string[];
  note: string | null;
}

/**
 * GET /caregiver/verification-status. The OpenAPI schema types this response as a free-form object
 * (backend gap, see the SOP follow-ups), so it is narrowed here at the boundary from the shape the
 * backend guide captured. `rejection_reason` and `changes_requested` are always present, null unless
 * they apply.
 */
export interface VerificationStatus {
  profileStatus: ProfileStatus;
  profileCompletionStep: number;
  identityVerificationStatus: string;
  backgroundCheckStatus: string;
  rejectionReason: string | null;
  changesRequested: ChangesRequested | null;
}

function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

export function parseVerificationStatus(raw: unknown): VerificationStatus {
  const body = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const status = PROFILE_STATUSES.find((s) => s === body.profile_status);
  if (!status) {
    throw new Error(`Unexpected profile_status: ${String(body.profile_status)}`);
  }
  let changesRequested: ChangesRequested | null = null;
  const cr = body.changes_requested;
  if (cr && typeof cr === "object") {
    const items = (cr as { items?: unknown }).items;
    changesRequested = {
      items: Array.isArray(items) ? items.filter((i): i is string => typeof i === "string") : [],
      note: asString((cr as { note?: unknown }).note),
    };
  }
  return {
    profileStatus: status,
    profileCompletionStep: typeof body.profile_completion_step === "number" ? body.profile_completion_step : 0,
    identityVerificationStatus: asString(body.identity_verification_status) ?? "pending",
    backgroundCheckStatus: asString(body.background_check_status) ?? "pending",
    rejectionReason: asString(body.rejection_reason),
    changesRequested,
  };
}

function roleOption(value: string, label: string, extra: Partial<RoleOption> = {}): RoleOption {
  return {
    value,
    label,
    licenceRequired: false,
    licenceLabel: null,
    issuingBodyLabel: "Issuing body",
    referenceNumberLabel: "Licence number",
    ...extra,
  };
}

/** One "I apply as" choice: `value` is what step 2 sends, `label` is what the caregiver reads. */
export interface RoleOption {
  value: string;
  label: string;
  /** What this role must show to be approved. The wording is the owner's (generic; no regulator is named). */
  licenceRequired: boolean;
  /** e.g. "Physiotherapy practising licence"; null from an older backend. */
  licenceLabel: string | null;
  issuingBodyLabel: string;
  referenceNumberLabel: string;
}

/** GET /caregiver/form-options (typed loosely on purpose; shape from the backend guide, capture 013). */
export interface FormOptions {
  specializations: string[];
  service_areas: string[];
  work_hours: string[];
  states: string[];
  roles: RoleOption[];
}

/** Used only if the server sends no `roles` (an older backend): the same five values and labels the backend sends. */
export const FALLBACK_ROLES: RoleOption[] = [
  roleOption("nurse", "Nurse"),
  roleOption("doctor", "Doctor"),
  roleOption("physiotherapist", "Physiotherapist"),
  roleOption("caregiver", "Caregiver"),
  roleOption("nutritionist", "Nutritionist / Dietitian"),
];

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

function roleList(value: unknown): RoleOption[] {
  if (!Array.isArray(value)) return [];
  const roles: RoleOption[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const raw = item as Record<string, unknown>;
    const { value: v, label } = raw;
    if (typeof v === "string" && typeof label === "string") {
      roles.push(
        roleOption(v, label, {
          licenceRequired: raw.licence_required === true,
          licenceLabel: asString(raw.licence_label),
          ...(typeof raw.issuing_body_label === "string" ? { issuingBodyLabel: raw.issuing_body_label } : {}),
          ...(typeof raw.reference_number_label === "string" ? { referenceNumberLabel: raw.reference_number_label } : {}),
        }),
      );
    }
  }
  return roles;
}

export function parseFormOptions(raw: unknown): FormOptions {
  const body = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const roles = roleList(body.roles);
  return {
    specializations: stringList(body.specializations),
    service_areas: stringList(body.service_areas),
    work_hours: stringList(body.work_hours),
    states: stringList(body.states),
    roles: roles.length > 0 ? roles : FALLBACK_ROLES,
  };
}

/** A picked file as expo-document-picker reports it. */
export interface PickedFile {
  uri: string;
  name: string;
  mimeType?: string | null;
}

export const caregiverService = {
  getProfile() {
    return unwrap(api.GET("/api/v1/caregiver/profile"));
  },

  async updateProfileStep1(data: CaregiverProfileStep1) {
    const result = await unwrap(api.PUT("/api/v1/caregiver/profile/step1", { body: data }));
    markProfileEdited();
    return result;
  },

  async updateProfileStep2(data: CaregiverProfileStep2) {
    const result = await unwrap(api.PUT("/api/v1/caregiver/profile/step2", { body: data }));
    markProfileEdited();
    return result;
  },

  /**
   * Multipart upload, sent by the client's plain-`fetch` multipart path (never `api.POST`, whose
   * `Request` wrapper cannot carry a React Native file part: DP1-02). React Native's FormData takes
   * `{ uri, name, type }` for a file. Content-Type is deliberately NOT set: fetch adds
   * `multipart/form-data` with the boundary (a hand-written header would omit it).
   */
  async uploadDocument(file: PickedFile, documentType: string, about: DocumentAbout = {}) {
    const result = await unwrap(
      api.uploadMultipart<DocumentUploadResponse>(
        "/api/v1/caregiver/documents/upload",
        buildDocumentForm(file, documentType, about),
      ),
    );
    markProfileEdited();
    return result;
  },

  /** The caregiver's own uploads and, per role they apply as, the licence asked for and where it stands. */
  getMyDocuments() {
    return unwrap(api.GET("/api/v1/caregiver/documents"));
  },

  /** Submits consent, which moves `incomplete` and `changes_requested` to `under_review`. */
  updateConsent(data: CaregiverConsent = ALL_CONSENTS) {
    return unwrap(api.PUT("/api/v1/caregiver/consent", { body: data }));
  },

  async getVerificationStatus(): Promise<VerificationStatus> {
    return parseVerificationStatus(await unwrap(api.GET("/api/v1/caregiver/verification-status")));
  },

  async getFormOptions(): Promise<FormOptions> {
    return parseFormOptions(await unwrap(api.GET("/api/v1/caregiver/form-options")));
  },
};

export const ALL_CONSENTS: CaregiverConsent = {
  terms_accepted: true,
  privacy_policy_accepted: true,
  background_check_consent: true,
};

/** What a licence upload says about itself: the role it is for, who issued it and its number (all optional, as typed). */
export interface DocumentAbout {
  serviceType?: string;
  issuingBody?: string;
  referenceNumber?: string;
}

export function buildDocumentForm(file: PickedFile, documentType: string, about: DocumentAbout = {}): FormData {
  const form = new FormData();
  form.append("document_type", documentType);
  if (about.serviceType) form.append("service_type", about.serviceType);
  if (about.issuingBody?.trim()) form.append("issuing_body", about.issuingBody.trim());
  if (about.referenceNumber?.trim()) form.append("reference_number", about.referenceNumber.trim());
  appendPickedFile(form, "file", { uri: file.uri, name: file.name, type: file.mimeType ?? "application/octet-stream" });
  return form;
}
