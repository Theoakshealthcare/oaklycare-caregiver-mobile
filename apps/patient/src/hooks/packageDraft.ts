import { create } from "zustand";

import { EMPTY_PACKAGE_DRAFT, type PackageDraft } from "@/src/domain/packages";

interface PackageDraftStore {
  draft: PackageDraft;
  /** Changes any field. */
  patch: (fields: Partial<PackageDraft>) => void;
  /**
   * Changes an ANSWER of the questionnaire (who, tasks, conditions). The plan, term and add-ons chosen for the old answers
   * are dropped: the family may now be a different one, and an add-on or tier of the old family could be refused.
   */
  answer: (fields: Partial<Pick<PackageDraft, "forWhom" | "taskCodes" | "conditionCodes">>) => void;
  reset: () => void;
}

/** The package questionnaire and plan choices live across their screens; they are not saved anywhere and reset when the flow starts. */
export const usePackageDraft = create<PackageDraftStore>((set) => ({
  draft: EMPTY_PACKAGE_DRAFT,
  patch: (fields) => set((s) => ({ draft: { ...s.draft, ...fields } })),
  answer: (fields) => set((s) => ({ draft: { ...s.draft, ...fields, tier: null, addonCodes: [] } })),
  reset: () => set({ draft: EMPTY_PACKAGE_DRAFT }),
}));
