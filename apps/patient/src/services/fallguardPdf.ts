import { Directory, File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";

import { api } from "@/src/api/client";
import { unwrap } from "@/src/api/unwrap";
import { utcIso } from "@/src/domain/dates";

const LAGOS_OFFSET_MS = 60 * 60 * 1000; // Nigeria is UTC+1 all year (no daylight saving), as the backend's file name uses.

/**
 * The file name for one result: `oakly-fallguard-2026-12-02.pdf`, the assessment's date in Lagos. Never the person's name, an id or
 * an epoch, so the name says what the file is when it lands in Files, WhatsApp or mail. No date (should not happen) gives the bare name.
 */
export function fallguardPdfName(createdAt: string | null | undefined): string {
  const ms = createdAt ? Date.parse(utcIso(createdAt)) : NaN;
  if (!Number.isFinite(ms)) return "oakly-fallguard.pdf";
  return `oakly-fallguard-${new Date(ms + LAGOS_OFFSET_MS).toISOString().slice(0, 10)}.pdf`;
}

/** The first of `name`, `name-2`, `name-3`... that is not already in `taken`, so a second download the same day never overwrites the first. */
export function freeName(name: string, taken: ReadonlySet<string>): string {
  if (!taken.has(name)) return name;
  const stem = name.replace(/\.pdf$/, "");
  for (let n = 2; ; n += 1) {
    const candidate = `${stem}-${n}.pdf`;
    if (!taken.has(candidate)) return candidate;
  }
}

/**
 * `GET /fallguard/assessments/{id}/pdf`: the patient's own result as a PDF, made on the server on demand (never stored there) and
 * audited. Goes through the typed client, so it carries the Bearer token and gets the one refresh-and-retry on 401 like every other
 * call. 404 `fallguard_assessment_not_found` (not theirs) or `fallguard_no_summary` (a check from before FallGuard 2.0): an ApiError
 * whose message is the server's.
 */
export async function fetchFallguardPdf(assessmentId: string): Promise<Uint8Array> {
  const body = await unwrap(
    api.GET("/api/v1/fallguard/assessments/{assessment_id}/pdf", { params: { path: { assessment_id: assessmentId } }, parseAs: "arrayBuffer" }),
  );
  return new Uint8Array(body as ArrayBuffer);
}

/** True for the error a file picker throws when the person closes it without choosing (iOS and Android name it differently). */
export function isPickerCancelled(error: unknown): boolean {
  const e = error as { code?: unknown; message?: unknown } | null;
  return /CANCEL/i.test(String(e?.code ?? "")) || /cancel/i.test(String(e?.message ?? ""));
}

export type SavedPdf = { fileName: string; folder: string };

/** iOS names the root of "On My iPhone" by its internal folder; the person knows it by the name Files shows. */
const FOLDER_LABELS: Readonly<Record<string, string>> = { "File Provider Storage": "On My iPhone" };
export const folderLabel = (name: string): string => FOLDER_LABELS[name] ?? name;

/**
 * "Download PDF": asks the person for a folder (Files on iPhone, the folder picker on Android), then fetches the PDF and writes it
 * there. Resolves with where it went, or null when the person closed the picker: only a resolved `SavedPdf` may be called "saved".
 * The PDF is fetched after the folder is chosen, so a cancel costs no request and leaves no audit entry of a download that never was.
 */
export async function downloadFallguardPdf(assessmentId: string, createdAt: string | null | undefined): Promise<SavedPdf | null> {
  let folder: Directory;
  try {
    folder = await Directory.pickDirectoryAsync();
  } catch (error) {
    if (isPickerCancelled(error)) return null;
    throw error;
  }
  const bytes = await fetchFallguardPdf(assessmentId);
  let taken = new Set<string>();
  try {
    taken = new Set(folder.list().map((entry) => entry.name));
  } catch {
    // A folder we may write to but not list: Android's picker gives each new file a free name itself.
  }
  const file = folder.createFile(freeName(fallguardPdfName(createdAt), taken), "application/pdf");
  file.write(bytes);
  return { fileName: file.name, folder: folderLabel(folder.name) };
}

/**
 * "Share": fetches the PDF, writes it to a temporary file (the share sheet needs one) and opens the phone's share sheet. Resolves when
 * the sheet closes; neither platform says whether the person sent or saved it, so the caller must never report success from this.
 * The temporary copy is deleted once the sheet closes, so the result does not stay in the app's cache.
 */
export async function shareFallguardPdf(assessmentId: string, createdAt: string | null | undefined): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) throw new Error("Sharing isn't available on this device.");
  const bytes = await fetchFallguardPdf(assessmentId);
  const file = new File(Paths.cache, fallguardPdfName(createdAt));
  try {
    file.create({ overwrite: true });
    file.write(bytes);
    await Sharing.shareAsync(file.uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf", dialogTitle: "My FallGuard result" });
  } finally {
    try {
      file.delete();
    } catch {
      // Nothing left to clean up if the file was never created.
    }
  }
}
