import { useQuery } from "@tanstack/react-query";

import { queryKeys } from "@/src/api/keys";
import { useSession } from "@/src/auth";
import { canQuote, quoteBody, type PackageDraft } from "@/src/domain/packages";
import { packagesService } from "@/src/services/packages.service";

/** The package catalogue. Read again each time the questionnaire opens: an admin can change prices, tasks and add-ons. */
export function usePackageCatalogue() {
  const enabled = useSession((s) => s.status === "signedIn");
  return useQuery({ queryKey: queryKeys.packageCatalogue, queryFn: packagesService.catalogue, enabled, staleTime: 0 });
}

/**
 * The quote for what is chosen so far (`POST /packages/quote`, a pure read). The previous answer stays on screen while a new
 * one loads (for the same questionnaire answers), so the prices do not blink when the term, an add-on or the plan changes.
 * Nothing is computed on the phone.
 */
export function usePackageQuote(draft: PackageDraft) {
  const enabled = useSession((s) => s.status === "signedIn") && canQuote(draft);
  return useQuery({
    queryKey: queryKeys.packageQuote(quoteBody(draft)),
    queryFn: () => packagesService.quote(draft),
    enabled,
    // Keep the last answer only while the questionnaire answers are the same: another family's prices must never stand in.
    placeholderData: (previous, previousQuery) => {
      const before = previousQuery?.queryKey[2] as ReturnType<typeof quoteBody> | undefined;
      const now = quoteBody(draft);
      const same = before && before.task_codes.join() === now.task_codes.join() && (before.condition_codes ?? []).join() === (now.condition_codes ?? []).join();
      return same ? previous : undefined;
    },
    staleTime: 0,
  });
}
