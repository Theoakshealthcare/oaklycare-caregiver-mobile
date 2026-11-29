import type { FgRedFlag } from "./types";

/**
 * What ships inside the app so the red-flag check, the Urgent screen and the safety screen work with NO network (handover SR-1 and
 * SR-5). The wording is the handover package's own (`questionnaire_v2_0.json` red_flags, Appendix C messages) and is NOT signed
 * off by the clinical lead (Appendix E is blank). A test keeps these equal to what the server sends, so a wording change on the
 * server cannot silently leave the offline copy behind.
 */
export const BUNDLED_RED_FLAGS: FgRedFlag[] = [
  { id: "R1", text: "Did you hit your head?" },
  { id: "R2", text: "Since the fall, do you have a worsening headache, repeated vomiting, or unusual sleepiness or confusion?" },
  { id: "R3", text: "Do you have severe pain, cannot put weight on a leg, or see a deformed arm or leg?" },
  { id: "R4", text: "Do you have new weakness or numbness on one side, a drooping face, or trouble speaking?" },
  { id: "R5", text: "Do you have chest pain, a racing or irregular heartbeat, or severe breathlessness?" },
  { id: "R6", text: "Did you faint or black out?" },
  { id: "R7", text: "Are you unable to get up, and is nobody with you?" },
];

export const BUNDLED_MESSAGES: Record<string, string> = {
  "urgent.message":
    "Please get medical help now. Call the emergency number or go to the nearest emergency department. Do not drive yourself. If someone is with you, ask them to stay with you.",
  "error.safety":
    "We could not calculate your result. If you have fallen recently or feel unwell, get medical help now. Your answers are saved so you can try again.",
  "referral.under60":
    "This screener is designed for people aged 60 and over. If you have fallen or feel unsteady, please speak to a nurse or doctor.",
  "prompt.message": "Please contact a nurse or doctor in the next few days.",
  "provisional.label": "Provisional result: some answers were missing. A nurse can help you complete it.",
  "result.low":
    "Lower risk right now. Your answers suggest a lower risk of falling right now. Falls can still happen, so here is how to stay steady and protect yourself.",
  "result.intermediate": "Some factors raise your risk. You have some factors that raise your risk of falling. The steps below can reduce it.",
  "result.high":
    "Several factors raise your risk. You have several factors that raise your risk of falling. A clinical assessment is recommended.",
  disclaimer:
    "This screener helps you understand your risk. It cannot examine you or replace advice from a doctor or nurse. If you feel unwell, get medical help.",
};

/** The default emergency number. The server's config replaces it; there is no per-state list yet (open item 2 of the backend SOP). */
export const DEFAULT_EMERGENCY_NUMBER = "112";
export const DEFAULT_ASSESSMENT_MINUTES = 8;
export const DEFAULT_MIN_AGE = 60;
export const RED_FLAG_IDS = ["R1", "R2", "R3", "R4", "R5", "R6", "R7"] as const;

/** The questionnaire major version this build can run. A newer one is refused ("please update the app"), never half-run. */
export const SUPPORTED_QUESTIONNAIRE_MAJOR = 2;
