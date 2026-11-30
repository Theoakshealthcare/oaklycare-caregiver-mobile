import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useSession } from "@/src/auth";
import {
  parseAssessment,
  parseConfig,
  parseConsent,
  usableDraft,
  type ConsentBody,
  type FgAssessment,
  type FgConfig,
  type FgConsent,
  type SubmitBody,
} from "@/src/domain/fallguard";
import { fallguardService } from "@/src/services/fallguard.service";
import { fallguardDraftStorage } from "@/src/services/fallguardDraft";

import { useMe } from "./queries";

const KEY = ["fallguard"] as const;

/** The questionnaire config. Kept for ten minutes and not refetched on focus, so it cannot change under a half-done assessment. */
export function useFallguardConfig() {
  const signedIn = useSession((s) => s.status === "signedIn");
  return useQuery<FgConfig>({
    queryKey: [...KEY, "config"],
    enabled: signedIn,
    queryFn: async () => parseConfig(await fallguardService.config()),
    staleTime: 10 * 60_000,
    refetchOnWindowFocus: false,
    // A config the app cannot run (FgConfigError) will not get better by asking again; a network failure may.
    retry: (count, error) => error.name !== "FgConfigError" && count < 2,
  });
}

/** The patient's past assessments, newest first. A row the app cannot read is left out rather than breaking the list. */
export function useFallguardHistory() {
  const signedIn = useSession((s) => s.status === "signedIn");
  return useQuery<FgAssessment[]>({
    queryKey: [...KEY, "history"],
    enabled: signedIn,
    queryFn: async () =>
      (await fallguardService.history()).flatMap((row) => {
        try {
          return [parseAssessment(row)];
        } catch {
          return [];
        }
      }),
  });
}

/** The saved draft of THIS person for THIS questionnaire version, or null (none, someone else's, another version, or over 30 days old). */
export function useFallguardDraft(questionnaireVersion: string | undefined) {
  const userId = useMe().data?.id;
  return useQuery({
    queryKey: [...KEY, "draft", userId, questionnaireVersion],
    enabled: Boolean(userId && questionnaireVersion),
    queryFn: async () => {
      const draft = usableDraft(await fallguardDraftStorage.load(), userId as string, questionnaireVersion as string);
      // An unusable draft (expired, another person's or version) is deleted, not kept around.
      if (!draft) await fallguardDraftStorage.clear();
      return draft;
    },
    staleTime: 0,
    gcTime: 0,
  });
}

/** Sends the answers; the server's tier comes back parsed (never computed here). */
export function useSubmitFallguard() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (body: SubmitBody): Promise<FgAssessment> => parseAssessment(await fallguardService.submit(body)),
    onSuccess: async () => {
      await fallguardDraftStorage.clear();
      await client.invalidateQueries({ queryKey: [...KEY, "history"] });
      await client.invalidateQueries({ queryKey: [...KEY, "draft"] });
    },
  });
}

/**
 * Where the patient stands on the three consents and the text to show. Always fresh (never served from the cache) because another
 * device may have withdrawn or the text may have changed; a failure is not retried so the screens can carry on and let the server decide.
 */
export function useFallguardConsent() {
  const signedIn = useSession((s) => s.status === "signedIn");
  return useQuery<FgConsent>({
    queryKey: [...KEY, "consent"],
    enabled: signedIn,
    queryFn: async () => parseConsent(await fallguardService.consents()),
    staleTime: 0,
    retry: false,
  });
}

/** Records or withdraws consents. The answer is the same view as the GET, so the cache is updated from it. */
export function useRecordFallguardConsent() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (body: ConsentBody): Promise<FgConsent> => parseConsent(await fallguardService.recordConsents(body)),
    onSuccess: (consent) => client.setQueryData([...KEY, "consent"], consent),
    // A stale text version means the cached text is old: fetch it again.
    onError: () => void client.invalidateQueries({ queryKey: [...KEY, "consent"] }),
  });
}
