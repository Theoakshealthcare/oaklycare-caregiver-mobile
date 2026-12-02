import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";

/** `oakly-vitals-2026-12-02.csv`: the phone's own date (SP-15; it was the epoch milliseconds). */
export function vitalsReportFileName(now: Date = new Date()): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `oakly-vitals-${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}.csv`;
}

/**
 * Hands the vitals CSV to the phone's share sheet (save to Files, mail, WhatsApp...). The report was downloaded into memory; it
 * is written to a temporary file only because the share sheet needs one, and deleted as soon as the sheet closes, so no vitals
 * stay on the phone. Throws when the phone cannot share.
 */
export async function shareVitalsReport(csv: string): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) throw new Error("Sharing isn't available on this device.");
  const file = new File(Paths.cache, vitalsReportFileName());
  try {
    file.create({ overwrite: true });
    file.write(csv);
    await Sharing.shareAsync(file.uri, { mimeType: "text/csv", UTI: "public.comma-separated-values-text", dialogTitle: "Vitals report" });
  } finally {
    try {
      file.delete();
    } catch {
      // Nothing left to clean up if the file was never created.
    }
  }
}
