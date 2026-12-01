import { api } from "@/src/api/client";
import { unwrap, unwrapEmpty } from "@/src/api/unwrap";
import type { ConsentBody, RedFlagEventBody, ServerDraftBody, SubmitBody } from "@/src/domain/fallguard";

export const fallguardService = {
  /**
   * `GET /fallguard/config?lang=en`: the whole questionnaire (items, show_if, red-flag items R1 to R7, fixed messages, welcome text,
   * emergency number). The runner is driven by this and nothing else; no question is written in the app. A patient account only
   * (403 for any other). The OpenAPI types the body as a free object, so `parseConfig` reads it.
   */
  config(lang = "en") {
    return unwrap(api.GET("/api/v1/fallguard/config", { params: { query: { lang } } }));
  },

  /**
   * `POST /fallguard/submit`: answers by item id with the choice's `code`, `"UNKNOWN"` for an unknown Part B item, real booleans for
   * R1 to R7. The SERVER scores and decides the tier (SR-3). 422 `detail = { code, message, question_id?, fields? }`, 429
   * `fallguard_rate_limited`, 503 `SCORING_UNAVAILABLE` (no tier was stored): read with `classifySubmitError`.
   */
  submit(body: SubmitBody, idempotencyKey?: string) {
    // The same key on every retry of one submit: the server returns the first result instead of storing a second one.
    return unwrap(api.POST("/api/v1/fallguard/submit", { body, params: { header: { "Idempotency-Key": idempotencyKey } } }));
  },

  /** `GET /fallguard/assessments/{id}/result`: one of the patient's own results (the same body as a submit answer). 404 for any other id. */
  result(id: string) {
    return unwrap(api.GET("/api/v1/fallguard/assessments/{assessment_id}/result", { params: { path: { assessment_id: id } } }));
  },

  /**
   * `POST /fallguard/red-flag-events`: the record that the Urgent screen was shown and what the person did. 201 new, 200 retry of the
   * same `client_event_id`. Item ids only. The server works out `urgent` itself.
   */
  recordRedFlagEvent(body: RedFlagEventBody) {
    return unwrap(api.POST("/api/v1/fallguard/red-flag-events", { body }));
  },

  /**
   * `POST /fallguard/alert-carer`: one generic push to the carer(s) on the current or next booking. 403 `fallguard_consent_required`
   * with `fields.consent_type` SHARING, 409 `fallguard_no_carer_booking`, 429 `fallguard_alert_rate_limited`, 502
   * `fallguard_alert_not_delivered`: read with `classifyAlertError`. 200 is the only "your carer was alerted".
   */
  alertCarer(idempotencyKey: string) {
    return unwrap(api.POST("/api/v1/fallguard/alert-carer", { params: { header: { "Idempotency-Key": idempotencyKey } } }));
  },

  /** `GET /fallguard/draft`: the saved unfinished assessment. 404 `fallguard_no_draft` when there is none (not an error to show). */
  draft() {
    return unwrap(api.GET("/api/v1/fallguard/draft"));
  },

  /** `PUT /fallguard/draft`: replaces the whole draft. 403 `fallguard_consent_required` (SERVICE), 422 `fallguard_invalid_draft`. */
  saveDraft(body: ServerDraftBody) {
    return unwrap(api.PUT("/api/v1/fallguard/draft", { body }));
  },

  /** `DELETE /fallguard/draft`: 204 with no body, also when there was nothing to delete. */
  discardDraft() {
    return unwrapEmpty(api.DELETE("/api/v1/fallguard/draft"));
  },

  /** `GET /fallguard/history`: the patient's own assessments, newest first, in the shape of a submit answer. */
  history() {
    return unwrap(api.GET("/api/v1/fallguard/history"));
  },

  /**
   * `GET /fallguard/consents`: the consent text (S4) and where the patient stands on SERVICE, SHARING and RESEARCH_TRAINING. The
   * OpenAPI types the body as a free object, so `parseConsent` reads it.
   */
  consents() {
    return unwrap(api.GET("/api/v1/fallguard/consents"));
  },

  /**
   * `POST /fallguard/consents`: record or withdraw (all three decisions together, the text version shown, who answered). 409
   * `fallguard_consent_text_outdated` (fetch the text again), 422 `fallguard_proxy_confirmation_required`. A withdrawal is never refused.
   */
  recordConsents(body: ConsentBody) {
    return unwrap(api.POST("/api/v1/fallguard/consents", { body }));
  },
};
