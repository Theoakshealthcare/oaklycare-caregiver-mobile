import { api } from "@/src/api/client";
import { unwrap } from "@/src/api/unwrap";
import { parseClientResult, parseClinicianState, type Tier } from "@/src/fallguard/reviewModel";

export interface ReviewBody {
  newTier: Tier;
  reasonCode: string;
  note: string;
}

export const fallguardReviewService = {
  /** May this caregiver review FallGuard results? */
  async me() {
    return parseClinicianState(await unwrap(api.GET("/api/v1/fallguard/clinician/me")));
  },
  /** The client's newest result with the reviews so far. 404 `fallguard_patient_not_available`, 403 `fallguard_consent_required`. Audited by the server. */
  async latest(patientId: string) {
    return parseClientResult(
      await unwrap(api.GET("/api/v1/fallguard/clinician/patients/{patient_id}/latest", { params: { path: { patient_id: patientId } } })),
    );
  },
  /** Send the review. `key` is one per confirmation: a retry or a double tap with the same key returns the first review. */
  review(assessmentId: string, body: ReviewBody, key: string) {
    return unwrap(
      api.POST("/api/v1/fallguard/assessments/{assessment_id}/override", {
        params: { path: { assessment_id: assessmentId }, header: { "Idempotency-Key": key } },
        body: { new_tier: body.newTier, reason_code: body.reasonCode, note: body.note },
      }),
    );
  },
};
