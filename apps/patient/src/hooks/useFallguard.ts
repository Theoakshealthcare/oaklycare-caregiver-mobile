import { useFocusEffect } from "@react-navigation/native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef } from "react";
import { AppState } from "react-native";

import { useSession } from "@/src/auth";
import { ApiError } from "@/src/api/errors";
import { newUuid } from "@/src/domain/ids";
import {
  fromServerDraft,
  newerDraft,
  parseAssessment,
  redFlagEvent,
  toServerDraft,
  parseConfig,
  parseConsent,
  usableDraft,
  type ConsentBody,
  type FgAssessment,
  type RedFlagAction,
  type RunnerState,
  type FgConfig,
  type FgConsent,
  type SubmitBody,
} from "@/src/domain/fallguard";
import { fallguardService } from "@/src/services/fallguard.service";
import { fallguardDraftStorage } from "@/src/services/fallguardDraft";
import { flushEvents, queueEvent } from "@/src/services/fallguardEventQueue";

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

/**
 * The saved draft of THIS person for THIS questionnaire version, or null (none, someone else's, another version, or over 30 days old).
 * There are two copies: the one on this phone (works offline) and the one on the server (follows the person to another phone). The
 * newer wins; when it is the server's it is also kept on the phone. A server that cannot be reached, or has no draft, is not an error.
 */
export function useFallguardDraft(questionnaireVersion: string | undefined) {
  const userId = useMe().data?.id;
  return useQuery({
    queryKey: [...KEY, "draft", userId, questionnaireVersion],
    enabled: Boolean(userId && questionnaireVersion),
    queryFn: async () => {
      const local = usableDraft(await fallguardDraftStorage.load(), userId as string, questionnaireVersion as string);
      let server = null;
      try {
        server = fromServerDraft(await fallguardService.draft(), userId as string, questionnaireVersion as string);
      } catch {
        // No draft on the server (404), offline, or any other failure: the phone's copy (if any) is used.
      }
      const { draft, from } = newerDraft(local, server);
      if (from === "server" && draft) await fallguardDraftStorage.save(draft);
      // An unusable draft (expired, another person's or version) is deleted from the phone, not kept around.
      if (!draft) await fallguardDraftStorage.clear();
      return draft;
    },
    staleTime: 0,
    gcTime: 0,
  });
}

/**
 * Reads the draft again each time the screen comes back into view (not on its first showing, which `useFallguardDraft` already
 * reads). The FallGuard tab stays mounted under a questionnaire, so without this, leaving a questionnaire with Back showed "Start"
 * and no "Continue my assessment" until the app was relaunched (AND-02). Invalidating, rather than refetching, leaves a query that
 * cannot run yet (no user or version) alone.
 */
export function useRefetchFallguardDraftOnFocus() {
  const queryClient = useQueryClient();
  const seen = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (!seen.current) {
        seen.current = true;
        return;
      }
      void queryClient.invalidateQueries({ queryKey: [...KEY, "draft"] });
    }, [queryClient]),
  );
}

/**
 * Keeps the server copy of the draft up to date: one save about a second and a half after the last change (so a fast run of answers is
 * one request), never blocking anything, every failure ignored (the phone has its own copy). A 403 (no consent yet) is also ignored.
 * The server deletes the draft itself when a result is stored.
 */
export function useServerDraftAutosave(state: RunnerState, questionnaireVersion: string, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return undefined;
    const body = toServerDraft(state, questionnaireVersion);
    if (!body) return undefined;
    const timer = setTimeout(() => {
      fallguardService.saveDraft(body).catch(() => undefined);
    }, 1500);
    return () => clearTimeout(timer);
  }, [state, questionnaireVersion, enabled]);
}

/** Deletes the draft on this phone and on the server ("Start a new assessment", an under-60 run). The server call never blocks or throws. */
export function useDiscardFallguardDraft() {
  const client = useQueryClient();
  return useCallback(async () => {
    await fallguardDraftStorage.clear();
    await fallguardService.discardDraft().catch(() => undefined);
    await client.invalidateQueries({ queryKey: [...KEY, "draft"] });
  }, [client]);
}

/**
 * One result by id. `initial` (the row the list already has) shows at once and is checked against the server; if the server cannot be
 * reached the person still sees it. `fresh` (a result that was just submitted) is not asked for again.
 */
export function useFallguardResult(id: string, initial: FgAssessment | undefined, fresh: boolean) {
  const signedIn = useSession((s) => s.status === "signedIn");
  return useQuery<FgAssessment>({
    queryKey: [...KEY, "result", id],
    enabled: signedIn,
    queryFn: async () => parseAssessment(await fallguardService.result(id)),
    initialData: initial,
    // A function, so the clock is read once, when the cache entry is made, not on every render (a render must be pure).
    initialDataUpdatedAt: () => (fresh ? Date.now() : 0),
    staleTime: 60_000,
    // A 404 is final (not this person's, or gone): do not ask again.
    retry: (count, error) => !(error instanceof ApiError && error.status === 404) && count < 2,
  });
}

/** Sends the answers with an `Idempotency-Key`; the server's tier comes back parsed (never computed here). */
export function useSubmitFallguard() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ body, key }: { body: SubmitBody; key: string }): Promise<FgAssessment> =>
      parseAssessment(await fallguardService.submit(body, key)),
    onSuccess: async (assessment) => {
      client.setQueryData([...KEY, "result", assessment.id], assessment);
      await fallguardDraftStorage.clear();
      await client.invalidateQueries({ queryKey: [...KEY, "history"] });
      await client.invalidateQueries({ queryKey: [...KEY, "draft"] });
    },
  });
}

/** The Idempotency-Key of a submit: the same for every retry of the SAME answers, a new one as soon as an answer changes. */
export function useSubmitKey(signature: string) {
  const ref = useRef<{ signature: string; key: string } | null>(null);
  return useCallback(() => {
    if (!ref.current || ref.current.signature !== signature) ref.current = { signature, key: newUuid() };
    return ref.current.key;
  }, [signature]);
}

/**
 * Records what the person did on the Urgent screen. The event is kept on the phone and sent when there is a connection (the screen
 * works offline). `triggered` is the red-flag item ids, `c5` only so the server can decide a lone R1. Never throws, never waits for
 * the network before returning control to the screen's own action.
 */
export function useRecordUrgentEvent(triggered: string[], c5: unknown) {
  const userId = useMe().data?.id;
  const ids = triggered.join(",");
  return useCallback(
    (action: RedFlagAction) => {
      if (!userId) return Promise.resolve();
      return queueEvent(userId, redFlagEvent({ triggered: ids ? ids.split(",") : [], c5, action, id: newUuid() })).catch(() => undefined);
    },
    [userId, ids, c5],
  );
}

/** Sends any queued events when FallGuard opens and whenever the app comes back to the foreground. */
export function useFlushFallguardEvents() {
  const userId = useMe().data?.id;
  useEffect(() => {
    if (!userId) return undefined;
    void flushEvents(userId);
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active") void flushEvents(userId);
    });
    return () => sub.remove();
  }, [userId]);
}

/** "Alert my carer": one call with one Idempotency-Key per Urgent screen (a double tap is the same alert). The caller reads a failure with `classifyAlertError`. */
export function useAlertCarer() {
  const key = useRef(newUuid());
  return useMutation({ mutationFn: async () => fallguardService.alertCarer(key.current) });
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
