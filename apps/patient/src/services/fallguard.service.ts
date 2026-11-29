import { api } from "@/src/api/client";
import { unwrap } from "@/src/api/unwrap";
import type { SubmitBody } from "@/src/domain/fallguard";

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
  submit(body: SubmitBody) {
    return unwrap(api.POST("/api/v1/fallguard/submit", { body }));
  },

  /** `GET /fallguard/history`: the patient's own assessments, newest first, in the shape of a submit answer. */
  history() {
    return unwrap(api.GET("/api/v1/fallguard/history"));
  },
};
