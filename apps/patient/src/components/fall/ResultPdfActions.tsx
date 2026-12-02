import type React from "react";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { ApiError, messageForError } from "@/src/api/errors";
import Button from "@/src/components/ui/button";
import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";
import { downloadFallguardPdf, shareFallguardPdf } from "@/src/services/fallguardPdf";

type Busy = "download" | "share" | null;
type Note = { tone: "ok" | "error"; text: string } | null;

/** A server or network failure in the server's words; anything else (no folder access, no share sheet) in one plain sentence. */
function problemText(error: unknown, what: "save" | "share"): string {
  if (error instanceof ApiError) return messageForError(error);
  if (error instanceof Error && /sharing isn't available/i.test(error.message)) return error.message;
  return what === "save" ? "We couldn't save the PDF there. Please try again or choose another folder." : "We couldn't open the share options. Please try again.";
}

/**
 * "Download PDF" and "Share" under a FallGuard result (new or reopened from My assessments). Both ask the server for the PDF of this
 * result only when pressed (it is made on demand and the download is audited). Download says "Saved" only after the file was written
 * to the folder the person chose; closing the folder picker says nothing. Share never says anything on its own: the share sheet does
 * not tell the app whether the person sent, saved or cancelled, so claiming any of those would be a guess.
 */
const ResultPdfActions: React.FC<{ assessmentId: string; createdAt: string | null | undefined }> = ({ assessmentId, createdAt }) => {
  const [busy, setBusy] = useState<Busy>(null);
  const [note, setNote] = useState<Note>(null);

  const download = async () => {
    setBusy("download");
    setNote(null);
    try {
      const saved = await downloadFallguardPdf(assessmentId, createdAt);
      if (saved) setNote({ tone: "ok", text: `Saved ${saved.fileName} to ${saved.folder}.` });
    } catch (error) {
      setNote({ tone: "error", text: problemText(error, "save") });
    } finally {
      setBusy(null);
    }
  };

  const share = async () => {
    setBusy("share");
    setNote(null);
    try {
      await shareFallguardPdf(assessmentId, createdAt);
    } catch (error) {
      setNote({ tone: "error", text: problemText(error, "share") });
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <Button
          title="Download PDF"
          variant="outline"
          style={styles.button}
          loading={busy === "download"}
          disabled={busy !== null}
          onPress={() => void download()}
        />
        <Button
          title="Share"
          variant="outline"
          style={styles.button}
          loading={busy === "share"}
          disabled={busy !== null}
          onPress={() => void share()}
        />
      </View>
      {busy ? (
        <Text variant="small" color={theme.colors.textLight} accessibilityLiveRegion="polite">
          Preparing your PDF…
        </Text>
      ) : null}
      {note ? (
        <Text
          variant="small"
          weight={note.tone === "error" ? "bold" : undefined}
          color={note.tone === "ok" ? theme.colors.successTitle : theme.colors.errorText}
          accessibilityRole={note.tone === "error" ? "alert" : undefined}
          accessibilityLiveRegion="polite"
          maxFontSizeMultiplier={2}
        >
          {note.text}
        </Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { gap: theme.spacing.sm },
  row: { flexDirection: "row", gap: theme.spacing.sm },
  button: { flex: 1 },
});

export default ResultPdfActions;
