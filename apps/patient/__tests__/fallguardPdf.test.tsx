import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import { queryClient } from "../src/api/queryClient";
import { fallguardPdfName, folderLabel, freeName, isPickerCancelled } from "../src/services/fallguardPdf";
import { capture } from "../test-utils/captures";
import { disableCacheGcForTests } from "../test-utils/fakeApi";
import { renderSignedIn } from "../test-utils/renderApp";

jest.mock("expo-font", () => ({ ...jest.requireActual("expo-font"), useFonts: () => [true, null] }));
disableCacheGcForTests(queryClient);

// What the share sheet and the file system were asked to do; the native modules have no JS side under jest.
const mockShare = jest.fn(async (_uri: string, _options: unknown) => undefined);
const mockPick = jest.fn();
const mockWrites: { uri: string; bytes: Uint8Array }[] = [];
const mockDeleted: string[] = [];
jest.mock("expo-sharing", () => ({ isAvailableAsync: jest.fn(async () => true), shareAsync: (uri: string, options: unknown) => mockShare(uri, options) }));
jest.mock("expo-file-system", () => {
  class File {
    uri: string;
    name: string;
    constructor(dir: string | { uri: string }, name: string) {
      this.uri = `${typeof dir === "string" ? dir : dir.uri}${name}`;
      this.name = name;
    }
    create() {}
    write(bytes: Uint8Array) {
      mockWrites.push({ uri: this.uri, bytes });
    }
    delete() {
      mockDeleted.push(this.uri);
    }
  }
  return { Paths: { cache: "file:///cache/" }, File, Directory: { pickDirectoryAsync: () => mockPick() } };
});

/** A folder the picker hands back: named like the iOS Files folder, already holding `existing`. */
const folder = (existing: string[] = []) => ({
  uri: "file:///picked/Downloads/",
  name: "Downloads",
  list: () => existing.map((name) => ({ name })),
  createFile(name: string) {
    return {
      name,
      write: (bytes: Uint8Array) => mockWrites.push({ uri: `file:///picked/Downloads/${name}`, bytes }),
    };
  },
});

// A stand-in for the server's PDF (only its bytes travel; the real one is rendered by backend `fallguard_pdf`).
const FAKE_PDF = "%PDF-1.4 placeholder FallGuard result";
// Body copied from a real run of the backend (backend/docs/fe-captures/fallguard-override/), created 2026-12-01 20:26 UTC.
const row = () => structuredClone(capture("fg-override/055-p1-result-unreviewed").body);
const tab = (name: string) => fireEvent.press(screen.getByRole("tab", { name }));
const press = (name: string) => fireEvent.press(screen.getByRole("button", { name }));

async function openResult(pdf: () => { status: number; raw?: string; body?: unknown; headers?: Record<string, string> }) {
  const r = row();
  const rendered = await renderSignedIn({
    "GET /api/v1/fallguard/config": () => capture("fg2/002-p-config"),
    "GET /api/v1/fallguard/history": () => ({ status: 200, body: [r] }),
    [`GET /api/v1/fallguard/assessments/${r.id}/result`]: () => ({ status: 200, body: r }),
    [`GET /api/v1/fallguard/assessments/${r.id}/pdf`]: pdf,
    "GET /api/v1/fallguard/consents": () => capture("fg2/consent-p-consents-grant-service-only"),
    "GET /api/v1/fallguard/draft": () => ({ status: 404, body: { detail: { code: "fallguard_no_draft", message: "No draft." } } }),
  });
  await tab("Fall");
  await fireEvent.press(await screen.findByRole("button", { name: "Open my last result" }));
  await screen.findByRole("button", { name: "Download PDF" });
  return { ...rendered, id: r.id as string };
}

const pdfOk = () => ({ status: 200, raw: FAKE_PDF, headers: { "Content-Type": "application/pdf" } });
const pdfCalls = (calls: { path: string }[]) => calls.filter((c) => c.path.endsWith("/pdf"));

beforeEach(() => {
  mockShare.mockClear();
  mockPick.mockReset();
  mockWrites.length = 0;
  mockDeleted.length = 0;
});

describe("the PDF file name", () => {
  it("is the assessment's date in Lagos, never an epoch, a name or an id", () => {
    expect(fallguardPdfName("2026-12-01T20:26:57.850752")).toBe("oakly-fallguard-2026-12-01.pdf");
    // 23:30 UTC is already the next day in Lagos (UTC+1).
    expect(fallguardPdfName("2026-12-01T23:30:00")).toBe("oakly-fallguard-2026-12-02.pdf");
    expect(fallguardPdfName(null)).toBe("oakly-fallguard.pdf");
    expect(fallguardPdfName("not a date")).toBe("oakly-fallguard.pdf");
  });

  it("never overwrites a file of the same name in the chosen folder", () => {
    const name = "oakly-fallguard-2026-12-01.pdf";
    expect(freeName(name, new Set())).toBe(name);
    expect(freeName(name, new Set([name, "oakly-fallguard-2026-12-01-2.pdf"]))).toBe("oakly-fallguard-2026-12-01-3.pdf");
  });

  it("names the iPhone's own Files folder the way Files shows it", () => {
    // Seen on the simulator: picking "On My iPhone" gives a folder named "File Provider Storage".
    expect(folderLabel("File Provider Storage")).toBe("On My iPhone");
    expect(folderLabel("Download")).toBe("Download");
  });

  it("knows a closed folder picker on both platforms", () => {
    expect(isPickerCancelled({ code: "ERR_FILE_PICKING_CANCELLED" })).toBe(true); // iOS
    expect(isPickerCancelled({ code: "ERR_PICKER_CANCELLED" })).toBe(true); // Android
    expect(isPickerCancelled(new Error("disk full"))).toBe(false);
  });
});

describe("Download PDF and Share on a result", () => {
  it("Download PDF asks for a folder, fetches this result's PDF with the patient's token, writes it there and says where", async () => {
    mockPick.mockResolvedValue(folder());
    const { calls, view, id } = await openResult(pdfOk);
    await press("Download PDF");
    expect(await screen.findByText("Saved oakly-fallguard-2026-12-01.pdf to Downloads.")).toBeTruthy();
    const [call] = pdfCalls(calls);
    expect(call).toMatchObject({ method: "GET", path: `/api/v1/fallguard/assessments/${id}/pdf`, authorization: "Bearer access-stored" });
    expect(mockWrites).toHaveLength(1);
    expect(mockWrites[0].uri).toBe("file:///picked/Downloads/oakly-fallguard-2026-12-01.pdf");
    expect(new TextDecoder().decode(mockWrites[0].bytes)).toBe(FAKE_PDF);
    view.unmount();
  });

  it("a second download the same day gets its own name", async () => {
    mockPick.mockResolvedValue(folder(["oakly-fallguard-2026-12-01.pdf"]));
    const { view } = await openResult(pdfOk);
    await press("Download PDF");
    expect(await screen.findByText("Saved oakly-fallguard-2026-12-01-2.pdf to Downloads.")).toBeTruthy();
    view.unmount();
  });

  it("closing the folder picker fetches nothing, writes nothing and claims nothing", async () => {
    mockPick.mockRejectedValue(Object.assign(new Error("File picking was cancelled by the user"), { code: "ERR_FILE_PICKING_CANCELLED" }));
    const { calls, view } = await openResult(pdfOk);
    await press("Download PDF");
    await waitFor(() => expect(screen.getByRole("button", { name: "Share" })).toBeEnabled());
    expect(pdfCalls(calls)).toHaveLength(0);
    expect(mockWrites).toHaveLength(0);
    expect(screen.queryByText(/saved|downloaded/i)).toBeNull();
    view.unmount();
  });

  it("Share opens the share sheet on a dated PDF, then deletes the temporary copy and claims nothing", async () => {
    const { calls, view } = await openResult(pdfOk);
    await press("Share");
    await waitFor(() => expect(mockShare).toHaveBeenCalledTimes(1));
    expect(mockShare).toHaveBeenCalledWith("file:///cache/oakly-fallguard-2026-12-01.pdf", expect.objectContaining({ mimeType: "application/pdf", UTI: "com.adobe.pdf" }));
    expect(pdfCalls(calls)).toHaveLength(1);
    await waitFor(() => expect(mockDeleted).toEqual(["file:///cache/oakly-fallguard-2026-12-01.pdf"]));
    // The share sheet does not say whether anything was sent or saved, so the screen says nothing either.
    expect(screen.queryByText(/saved|downloaded|shared|sent/i)).toBeNull();
    view.unmount();
  });

  it("shows the server's sentence when there is no summary to download, and saves nothing", async () => {
    mockPick.mockResolvedValue(folder());
    const noSummary = () => ({ status: 404, body: { detail: { code: "fallguard_no_summary", message: "This check has no summary to download." } } });
    const { view } = await openResult(() => ({ ...noSummary(), headers: { "Content-Type": "application/json" }, raw: JSON.stringify(noSummary().body) }));
    await press("Download PDF");
    expect(await screen.findByText("This check has no summary to download.")).toBeTruthy();
    expect(mockWrites).toHaveLength(0);
    view.unmount();
  });

  it("an earlier check from before FallGuard 2.0 has no PDF buttons", async () => {
    const r = { ...row(), result: null, risk_band: null };
    const { view } = await renderSignedIn({
      "GET /api/v1/fallguard/config": () => capture("fg2/002-p-config"),
      "GET /api/v1/fallguard/history": () => ({ status: 200, body: [r] }),
      [`GET /api/v1/fallguard/assessments/${r.id}/result`]: () => ({ status: 200, body: r }),
      "GET /api/v1/fallguard/consents": () => capture("fg2/consent-p-consents-grant-service-only"),
    });
    await tab("Fall");
    await fireEvent.press(await screen.findByRole("button", { name: "Open my last result" }));
    expect(await screen.findByText(/earlier check from before FallGuard 2.0/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Download PDF" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Share" })).toBeNull();
    view.unmount();
  });
});
