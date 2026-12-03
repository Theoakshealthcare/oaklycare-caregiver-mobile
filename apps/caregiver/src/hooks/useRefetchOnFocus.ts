import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useEffect, useRef } from "react";

/**
 * Reads a screen's data again each time the screen comes back into view (not on its first showing, which the queries already
 * fetch). Used where a decision made elsewhere must show without leaving and re-entering: Finance approving or rejecting a payout
 * account changed nothing on an open wallet or bank screen (I-1). Coming back to the app from the background is covered by the
 * queries themselves (`refetchOnWindowFocus: "always"`, with the AppState focus wiring in `api/queryClient.ts`).
 */
export function useRefetchOnFocus(refetch: () => unknown) {
  const seen = useRef(false);
  // The newest refetch, kept outside render (a screen passes a new function each render), so the focus callback below stays the same
  // and React Navigation does not run it again on every render.
  const latest = useRef(refetch);
  useEffect(() => {
    latest.current = refetch;
  });
  useFocusEffect(
    useCallback(() => {
      if (!seen.current) {
        seen.current = true;
        return;
      }
      void latest.current();
    }, []),
  );
}
