/**
 * What the handover PDF or the backend leaves open (`backend/docs/sop/2026-11-25-fallguard-v2-backend.md`, "Still open", and the
 * monorepo SOP `docs/sop/2026-11-29-fallguard-v2-patient-app.md`). Nothing here is clinical text invented by the app: an empty entry
 * means the screen shows nothing for it. Fill an entry in only with wording the clinical lead supplies.
 */

/**
 * A plain sentence for each gate-reason code (`GATE_H_FAINTING`, ...). The PDF's result screen says the gate reasons are shown "in
 * words", but the package supplies no sentences (open item 3). TODO(clinical lead): supply one per code. Until then a gate reason
 * is NOT shown (a raw code is never shown either).
 */
export const GATE_REASON_SENTENCES: Readonly<Record<string, string>> = {};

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
  "S4 consent and mode (no consent endpoint; the consent text is for legal to approve)",
  "state emergency numbers (only the default 112 exists)",
  "gate-reason sentences (GATE_REASON_SENTENCES is empty)",
  "red-flag event queue (no POST /red-flag-events yet)",
  "'Alert my carer' (no sharing consent or alert endpoint)",
  "server-side drafts (the draft is on this device only)",
  "PDF download, Share and Set reminders (no endpoints)",
  "audio read-aloud for each question",
  "Yoruba, Hausa, Igbo and Pidgin strings (English only)",
  "pharmacist review offer (no wording or service; REC-MEDS covers the advice)",
  "tier override and overridden.label (no endpoint)",
] as const;
