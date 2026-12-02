# SOP: patient app, FallGuard "Download PDF" and "Share" (2026-12-02)

| | |
|---|---|
| **What shipped** | Two buttons under a FallGuard result (a new one and one reopened from My assessments): **Download PDF** saves the server's PDF of that result into a folder the person picks; **Share** opens the phone's share sheet on it. Branch `feature/fallguard-pdf-share`. |
| **Why** | The handover package asks for a PDF of the result to keep or hand to a doctor. The backend built it (`GET /fallguard/assessments/{id}/pdf`, patient-only, made on demand, never stored, every download audited); the app had no way to reach it, and `todo.ts` still listed it as open. |
| **Needs** | The backend PDF endpoint (already on `develop`; the api-client schema already has it, so nothing was regenerated). No new native module: `expo-file-system` and `expo-sharing` were already in the app. |
| **Sim-verified** | See "Verification". Screenshots in [`docs/captures/fallguard-pdf/`](../captures/fallguard-pdf/). |

## What the patient sees

| State | Screen |
|---|---|
| Result with a tier (LOW / INTERMEDIATE / HIGH, reviewed or not) | Two outline buttons side by side, **Download PDF** and **Share**, under the actions and above the disclaimer. |
| A button pressed | That button shows a spinner, both are disabled, and "Preparing your PDF…" shows under them. |
| Download, folder chosen | The file is written there and the screen says, in green, "Saved oakly-fallguard-2026-12-02.pdf to Downloads." (the folder's real name). |
| Download, folder picker closed | Nothing is fetched, nothing is written, nothing is said. |
| Share | The share sheet opens on `oakly-fallguard-<date>.pdf`. When it closes the screen says **nothing**: neither iOS nor Android tells the app whether it was sent, saved or cancelled. |
| Server or network error | The server's sentence in bold red (e.g. 404 `fallguard_no_summary`: "This check has no summary to download.", offline: the app's usual "Can't reach Oakly"). |
| Earlier check from before FallGuard 2.0, under-60 referral | No buttons (the server has no summary for an earlier check; the referral screen is its own view). |

## How

| Decision | Why / alternative rejected |
|---|---|
| The PDF is fetched through the typed api-client (`api.GET(..., { parseAs: "arrayBuffer" })`), not `File.downloadFileAsync`. | The client adds the Bearer token and does the one refresh-and-retry on 401 like every other call, and an error body is read into an `ApiError` with the server's message. A native download would need its own token handling and would write a 404's JSON into a `.pdf`. |
| **Download PDF** = `Directory.pickDirectoryAsync()` then write the file there (Files on iPhone, the folder picker on Android). | It is a real save with a real success signal, so "Saved … to <folder>" is true. Rejected: the share sheet's "Save to Files" for Download (the app cannot know it happened, so it could never say "Saved"), and the app's own Documents folder (invisible to the person without Info.plist changes and a new native build). |
| The folder is picked **before** the PDF is requested. | A closed picker costs no request and leaves no audit row for a download that never happened. |
| **Share** writes a temporary file in the cache, opens the sheet, deletes the file when the sheet closes. | The share sheet needs a file; a health result should not stay in the cache. Same pattern as the vitals report. |
| No success message after Share, ever. | `Sharing.shareAsync` resolves the same way for sent, saved and cancelled (expo-sharing 57 resolves `nil` in every case), so any "shared" text would be a guess. |
| File name `oakly-fallguard-YYYY-MM-DD.pdf`, the assessment's date in Lagos (UTC+1). | Says what the file is wherever it lands; never a name, id or epoch. The backend suggests `fallguard-result-<date>.pdf`; the app adds the brand because the file leaves the app. A name already in the chosen folder gets `-2`, `-3`, ... so a second download never overwrites the first. |

## What's involved

| File | Change |
|---|---|
| `apps/patient/src/services/fallguardPdf.ts` | New: `fetchFallguardPdf`, `downloadFallguardPdf` (picker, write, returns where or null), `shareFallguardPdf`, `fallguardPdfName`, `freeName`, `isPickerCancelled` (iOS `ERR_FILE_PICKING_CANCELLED`, Android `ERR_PICKER_CANCELLED`). |
| `apps/patient/src/components/fall/ResultPdfActions.tsx` | New: the two buttons, busy and error states, the "Saved" line. |
| `apps/patient/src/screens/fall/FallResult.tsx` | Renders `ResultPdfActions` when the result has a tier; doc comment updated. |
| `apps/patient/src/domain/fallguard/todo.ts` | "PDF download, Share" removed from the open items (Set reminders stays). |
| `apps/patient/test-utils/fakeApi.ts` | A reply may carry a `raw` body (a PDF) instead of JSON. |
| `apps/patient/__tests__/fallguardPdf.test.tsx` | New: 10 tests (the iOS folder label too) (file name, free name, picker cancel, download writes the bytes with the patient's token, second download, cancel claims nothing, share deletes the temp file and claims nothing, 404 message, no buttons on an earlier check). |
| `docs/captures/fallguard-pdf/` | Live capture of the endpoint (`pdf-endpoint-live.json`) and the simulator screenshots `01` to `09`. |

## Verification

| Check | Result |
|---|---|
| Jest | `fallguardPdf`, `fallguard`, `fallguardOverride`, `vitals` (the touched area and the shared fake API): 80 passed. |
| Typecheck, lint | `tsc --noEmit` clean; eslint clean on every touched file. (`expo lint` locally reports two `react-hooks` errors in `useFallguard.ts`, a file this change does not touch, identical on `main`; CI is green on `main`, so this is a local tool difference.) |
| Endpoint, live | Scratch stack (backend `develop` `682c6d3`): 200 `application/pdf`, `Content-Disposition: attachment; filename="fallguard-result-2026-12-02.pdf"`, `Cache-Control: no-store`, body starts `%PDF-1.4`; someone else's id 404 `fallguard_assessment_not_found`; no token 401. `docs/captures/fallguard-pdf/pdf-endpoint-live.json`. |
| Simulator (iPhone 17 Pro, iOS 26.2) | Against a local API (backend `develop` `682c6d3`, scratch DB). A reopened HIGH result shows both buttons (`01`). Download: busy state (`02`); closing the folder picker sends no request (the API log count stayed the same) and says nothing (`03`); choosing On My iPhone writes a real 24,686-byte `%PDF-1.4` file (`05`, checked on the simulator's disk); a second download is saved as `-2` (`06`). Share: the sheet opens on `oakly-fallguard-2026-12-02`, PDF, 25 KB (`07`); closing it says nothing and leaves no PDF in the app's container (`08`). With the API stopped: "Can't reach Oakly. Check your internet connection and try again." (`09`). |
| Found on the simulator, fixed | The save line said "File Provider Storage" (iOS's internal name for On My iPhone) (`04`); it now says "On My iPhone" (`folderLabel`, test added). |
| 375 pt phone (iPhone 13 mini, iOS 26.2) | After the merge, on `main` `2d8b143`: the two buttons fit side by side with no truncation (`10`); Download to On My iPhone shows "Saved oakly-fallguard-2026-12-02.pdf to On My iPhone." wrapped on two lines (`11`); the share sheet opens on the 25 KB PDF and closing it says nothing (`12`). Nothing to fix. |
| Not seen | Android, the 404 `fallguard_no_summary` on a device (an earlier check cannot be made through the API; Jest covers it). |

## Operate / roll back

Nothing to deploy beyond the app. Revert the PR to remove the buttons; the backend endpoint is unaffected.

## Follow-ups

- Android not seen on a device or emulator (the folder picker there is the system's; `createFile` may rename on a clash itself).
- Under-60 referral has no PDF button: decide whether the referral should be downloadable (the backend may have a summary for it).
- "Set reminders" is still not built (no endpoint).
