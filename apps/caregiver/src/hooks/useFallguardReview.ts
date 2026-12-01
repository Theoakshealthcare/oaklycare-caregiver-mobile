import { useEffect, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { ApiError } from "@/src/api/errors";
import { queryKeys } from "@/src/api/keys";
import { useSession } from "@/src/auth";
import { fallguardReviewService, type ReviewBody } from "@/src/services/fallguardReview.service";

const useSignedIn = () => useSession((s) => s.status === "signedIn");

/** May this caregiver review FallGuard results? In memory only; a failed lookup simply hides the entry point. */
export function useClinicianState() {
  const enabled = useSignedIn();
  return useQuery({
    queryKey: queryKeys.fallguardClinician,
    queryFn: fallguardReviewService.me,
    enabled,
    staleTime: 60_000,
    gcTime: 5 * 60_000,
  });
}

/** The client's newest result. Health data: kept only while the screen is open. A refusal (404, 403) is final, so it is not retried. */
export function useClientResult(patientId: string) {
  const enabled = useSignedIn();
  return useQuery({
    queryKey: queryKeys.fallguardResult(patientId),
    queryFn: () => fallguardReviewService.latest(patientId),
    enabled,
    gcTime: 0, // health data: dropped from memory as soon as the screen closes
    staleTime: 0,
    retry: (count, error) => !(error instanceof ApiError && [403, 404].includes(error.status)) && count < 2,
  });
}

/**
 * Send a review. One Idempotency-Key per confirmation (made when the screen opens the dialog and kept until the review succeeds or
 * the form changes), so a double tap or a retry after a lost answer cannot review twice. Refreshes the result when it succeeds.
 */
export function useSendReview(patientId: string) {
  const client = useQueryClient();
  const key = useRef<string | null>(null);
  const mutation = useMutation({
    mutationFn: ({ assessmentId, body }: { assessmentId: string; body: ReviewBody }) => {
      key.current ??= newKey();
      return fallguardReviewService.review(assessmentId, body, key.current);
    },
    onSuccess: async () => {
      key.current = null;
      await client.invalidateQueries({ queryKey: queryKeys.fallguardResult(patientId) });
    },
  });
  // A different review is a different key.
  const forget = () => {
    key.current = null;
  };
  useEffect(() => forget, []);
  return { ...mutation, forget };
}

/** A random key for one review confirmation (8 to 128 characters). Not a secret: it only has to be unlikely to repeat. */
export function newKey(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string; getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto;
  if (c?.randomUUID) return `review-${c.randomUUID()}`;
  const bytes = new Uint8Array(16);
  if (c?.getRandomValues) c.getRandomValues(bytes);
  else for (let i = 0; i < 16; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  return `review-${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
}
