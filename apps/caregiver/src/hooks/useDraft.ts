import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

import { AUTOSAVE_MS, type Draft } from "@/src/offline/drafts";
import { currentOwnerId, draftStore } from "@/src/offline";

/**
 * The text the caregiver is typing, autosaved to the keychain: every few seconds while it changes, on blur, and when the app goes
 * to the background, so a crash or an app kill loses at most the last few seconds. The saved draft comes back when the screen
 * opens again. A draft is NOT in the record until the caregiver taps Save; the screen says so.
 */
export function useDraft(key: string) {
  const [text, setTextState] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [restored, setRestored] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const latest = useRef("");
  const dirty = useRef(false);

  const flush = useCallback(async () => {
    const owner = currentOwnerId();
    if (!owner || !dirty.current) return;
    dirty.current = false;
    try {
      const saved: Draft | null = await draftStore.save(owner, key, latest.current);
      setSavedAt(saved ? saved.savedAt : null);
    } catch {
      dirty.current = true; // the keychain refused: try again on the next tick
    }
  }, [key]);

  useEffect(() => {
    let alive = true;
    const owner = currentOwnerId();
    (owner ? draftStore.load(owner, key) : Promise.resolve(null))
      .then((draft) => {
        if (!alive || !draft) return;
        latest.current = draft.text;
        setTextState(draft.text);
        setSavedAt(draft.savedAt);
        setRestored(true);
      })
      .finally(() => {
        if (alive) setLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, [key]);

  useEffect(() => {
    const timer = setInterval(() => void flush(), AUTOSAVE_MS);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") void flush();
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
      void flush();
    };
  }, [flush]);

  const setText = useCallback((value: string) => {
    latest.current = value;
    dirty.current = true;
    setTextState(value);
  }, []);

  /** After a successful Save: the draft is in the queue now, so the draft itself goes. */
  const clear = useCallback(async () => {
    latest.current = "";
    dirty.current = false;
    setTextState("");
    setSavedAt(null);
    setRestored(false);
    const owner = currentOwnerId();
    if (owner) await draftStore.clear(owner, key).catch(() => undefined);
  }, [key]);

  return { text, setText, loaded, restored, savedAt, flush, clear };
}
