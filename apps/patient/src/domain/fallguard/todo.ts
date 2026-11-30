/**
 * What the handover PDF or the backend leaves open (`backend/docs/sop/2026-11-25-fallguard-v2-backend.md`, "Still open", and the
 * monorepo SOP `docs/sop/2026-11-29-fallguard-v2-patient-app.md`). Nothing here is clinical text invented by the app: an empty entry
 * means the screen shows nothing for it. Fill an entry in only with wording the clinical lead supplies.
 */

/**
 * FALLBACK ONLY. The server serves one sentence per gate-reason code in `GET /config` (`gate_reasons`) and the result screen uses
 * those first (`gateReasonSentences`). This copy is the owner's DRAFT wording (`PENDING_CLINICIAN_REVIEW`, backend
 * `content_v2_0.json`), kept so a result opened before the config loads still reads in words. Each sentence only restates the
 * person's own answer. TODO(clinical lead): approve or replace them on the server; keep this copy equal (a test checks it). A code
 * missing from both shows nothing, and a raw code is never shown.
 */
export const GATE_REASON_SENTENCES: Readonly<Record<string, string>> = {
  GATE_H_FALLS_2PLUS: "You told us you have fallen two or more times in the last 12 months.",
  GATE_H_INJURY: "You told us a fall caused an injury that needed medical care.",
  GATE_H_COULD_NOT_GET_UP: "You told us you could not get up after a fall without help, or lay on the floor for a long time.",
  GATE_H_FAINTING: "You told us you have fainted, blacked out, or nearly done so in the last 12 months.",
  GATE_H_FALL_PLUS_OFTEN_UNSTEADY: "You told us you have fallen and often feel unsteady when standing or walking.",
  GATE_I_ONE_FALL: "You told us you have fallen once in the last 12 months.",
  GATE_I_UNSTEADY: "You told us you sometimes or often feel unsteady when standing or walking.",
  GATE_I_WORRY: "You told us you worry a lot about falling.",
};

/** The sentence for each gate-reason code to show: the server's, with the bundled draft filling any code it did not send. */
export const gateReasonSentences = (fromServer?: Readonly<Record<string, string>>): Record<string, string> => ({ ...GATE_REASON_SENTENCES, ...fromServer });

/**
 * Labels for the C8 codes (sex, education). The package gives the codes only. These are the plain-language labels of the app, not
 * clinical wording; C8 is optional and used only to check the tool works fairly. TODO: confirm with the clinical lead.
 */
export const DEMOGRAPHIC_LABELS: Readonly<Record<string, Record<string, string>>> = {
  sex: { F: "Female", M: "Male", OTHER: "Other", NO_ANSWER: "I would rather not say" },
  education: { NONE: "No schooling", PRIMARY: "Primary", SECONDARY: "Secondary", TERTIARY: "Tertiary", NO_ANSWER: "I would rather not say" },
};
export const DEMOGRAPHIC_TITLES: Readonly<Record<string, string>> = { sex: "Sex", education: "Highest level of education" };

/** Open items the app does not build yet. Kept as data so a test and the SOP can point at one list. */
export const FALLGUARD_OPEN_ITEMS = [
  "final consent text (S4 shows the server's DRAFT text; legal approves the final wording and the retention period)",
  "state emergency numbers (only the default 112 exists)",
  "final gate-reason sentences (the server serves a DRAFT; the clinical lead approves or replaces it)",
  "red-flag event queue (no POST /red-flag-events yet)",
  "'Alert my carer' (the SHARING consent exists; there is no alert endpoint yet)",
  "server-side drafts (the draft is on this device only)",
  "PDF download, Share and Set reminders (no endpoints)",
  "audio read-aloud for each question",
  "Yoruba, Hausa, Igbo and Pidgin strings (English only)",
  "pharmacist review offer (no wording or service; REC-MEDS covers the advice)",
  "tier override and overridden.label (no endpoint)",
] as const;
