import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import * as SecureStore from "expo-secure-store";
import React from "react";

import { ApiError } from "../src/api/errors";
import { session } from "../src/auth";
import PostVisitLinks from "../src/components/visit/PostVisitLinks";
import VisitDocumentation from "../src/screens/visit/VisitDocumentation";
import { carePlansService } from "../src/services/carePlans.service";
import { visitDocumentationService, type VisitDocumentList } from "../src/services/visitDocumentation.service";
import { renderWithClient, routeProps } from "../test-utils/carePlanHarness";
import { fakeAccessToken, resetOfflineQueue } from "../test-utils/offlineHarness";
import { BOOKING, PLAN_ID, visitPlan, visitSummary } from "../test-utils/carePlanFixtures";

const mockNavigate = jest.fn();
jest.mock("../src/hooks/use-navigation", () => ({
  __esModule: true,
  default: () => ({ navigation: { navigate: mockNavigate, goBack: jest.fn() } }),
}));
jest.mock("@react-navigation/native", () => ({
  ...jest.requireActual("@react-navigation/native"),
  useNavigation: () => ({ canGoBack: () => true, goBack: jest.fn() }),
  useNavigationState: (select: (state: { index: number }) => unknown) => select({ index: 1 }),
}));

beforeEach(async () => {
  await session.signIn({ accessToken: fakeAccessToken(), refreshToken: "refresh" });
});
afterEach(async () => {
  jest.restoreAllMocks();
  await resetOfflineQueue();
  mockNavigate.mockClear();
  await session.signOut();
});

const entry = (over: Partial<VisitDocumentList["items"][number]> = {}) => ({
  id: "d1",
  booking_id: BOOKING,
  plan_id: null,
  body: "Placeholder entry: client ate well.",
  created_at: "2026-11-25T10:00:00",
  client_created_at: null,
  addendum_to_id: null,
  ...over,
});
const listOf = (over: Partial<VisitDocumentList> = {}): VisitDocumentList => ({
  items: [],
  can_add: true,
  closes_at: null,
  readable_until: null,
  ...over,
});

const renderScreen = () => renderWithClient(<VisitDocumentation {...routeProps<React.ComponentProps<typeof VisitDocumentation>>({ bookingId: BOOKING })} />);

describe("My documentation (a caregiver's own, private notes)", () => {
  it("says it is private and lists only what the server returned, newest first", async () => {
    jest.spyOn(visitDocumentationService, "list").mockResolvedValue(
      listOf({ items: [entry({ id: "d2", body: "Placeholder second entry" }), entry()] }),
    );
    await renderScreen();
    expect(await screen.findByText("Placeholder second entry")).toBeTruthy();
    expect(screen.getByText("Placeholder entry: client ate well.")).toBeTruthy();
    expect(screen.getByText(/The family does not see them/)).toBeTruthy();
    expect(visitDocumentationService.list).toHaveBeenCalledWith(BOOKING);
  });

  it("saves the trimmed text and clears the box", async () => {
    jest.spyOn(visitDocumentationService, "list").mockResolvedValue(listOf());
    const add = jest.spyOn(visitDocumentationService, "add").mockResolvedValue(entry());
    await renderScreen();
    expect(await screen.findByTestId("documentation-empty")).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId("documentation-input"), "  Walked in the garden.  ");
    await fireEvent.press(screen.getByTestId("documentation-submit"));
    await waitFor(() => expect(add).toHaveBeenCalledWith(BOOKING, "Walked in the garden.", expect.objectContaining({ clientEntryId: expect.any(String), clientCreatedAt: expect.any(String) })));
    await waitFor(() => expect(screen.getByTestId("documentation-input").props.value).toBe(""));
  });

  it("refuses an empty entry without calling the server", async () => {
    jest.spyOn(visitDocumentationService, "list").mockResolvedValue(listOf());
    const add = jest.spyOn(visitDocumentationService, "add");
    await renderScreen();
    await fireEvent.press(await screen.findByTestId("documentation-submit"));
    expect(await screen.findByTestId("documentation-error")).toHaveTextContent("Write something first.");
    expect(add).not.toHaveBeenCalled();
  });

  it("shows the 2-hour window after the visit while entries can still be added", async () => {
    jest.spyOn(visitDocumentationService, "list").mockResolvedValue(
      listOf({ closes_at: new Date(Date.now() + 3600_000).toISOString().slice(0, 19) }),
    );
    await renderScreen();
    expect(await screen.findByTestId("documentation-window")).toHaveTextContent(/You can add entries until/);
    expect(screen.getByTestId("documentation-input")).toBeTruthy();
  });

  it("shows no entry form once the window has closed, but the entries stay readable", async () => {
    jest.spyOn(visitDocumentationService, "list").mockResolvedValue(listOf({ can_add: false, items: [entry()] }));
    await renderScreen();
    expect(await screen.findByTestId("documentation-closed")).toBeTruthy();
    expect(screen.queryByTestId("documentation-input")).toBeNull();
    expect(screen.getByText("Placeholder entry: client ate well.")).toBeTruthy();
  });

  it("keeps an entry the server refused because the window closed, with the reason, and never drops it", async () => {
    jest.spyOn(visitDocumentationService, "list").mockResolvedValue(listOf());
    jest.spyOn(visitDocumentationService, "add").mockRejectedValue(
      new ApiError(409, { detail: { code: "visit_not_active", message: "Notes can be added during a visit and for a short time after it ends." } }, "x"),
    );
    await renderScreen();
    await fireEvent.changeText(await screen.findByTestId("documentation-input"), "Placeholder late entry");
    await fireEvent.press(screen.getByTestId("documentation-submit"));
    expect(await screen.findByTestId(/documentation-queue-failed-reason-/)).toHaveTextContent(/note window had already closed/);
    expect(screen.getByTestId("documentation-queue-list")).toHaveTextContent(/Placeholder late entry/);
    expect(screen.getByText("Copy or share text")).toBeTruthy();
  });

  it("saves offline: 'Saved on this phone, will sync', then syncs by itself with the same key and the list reloads", async () => {
    const list = jest.spyOn(visitDocumentationService, "list").mockResolvedValue(listOf());
    const add = jest
      .spyOn(visitDocumentationService, "add")
      .mockRejectedValueOnce(new ApiError(0, null, "offline"))
      .mockResolvedValue(entry({ id: "d9", body: "Placeholder offline entry" }));
    await renderScreen();
    await fireEvent.changeText(await screen.findByTestId("documentation-input"), "Placeholder offline entry");
    await fireEvent.press(screen.getByTestId("documentation-submit"));
    expect(await screen.findByText(/Saved on this phone/)).toBeTruthy();
    expect(screen.getByTestId("documentation-input").props.value).toBe("");
    await fireEvent.press(screen.getByTestId("documentation-queue-sync-now"));
    await waitFor(() => expect(add).toHaveBeenCalledTimes(2));
    expect(add.mock.calls[0][2]?.clientEntryId).toBe(add.mock.calls[1][2]?.clientEntryId);
    await waitFor(() => expect(screen.queryByTestId("documentation-queue-list")).toBeNull());
    await waitFor(() => expect(list.mock.calls.length).toBeGreaterThanOrEqual(2));
  });

  const DRAFT_KEY = `oakly.draft.user-1.documentation.${BOOKING}`;

  it("marks a typed text as a draft, not saved to the record, and writes it to the keychain on blur", async () => {
    jest.spyOn(visitDocumentationService, "list").mockResolvedValue(listOf());
    await renderScreen();
    expect(screen.queryByTestId("documentation-draft-badge")).toBeNull();
    await fireEvent.changeText(await screen.findByTestId("documentation-input"), "Placeholder unfinished thought");
    expect(screen.getByTestId("documentation-draft-badge")).toHaveTextContent("Draft, not saved to the record");
    await fireEvent(screen.getByTestId("documentation-input"), "blur"); // blur saves at once, not on the timer
    await waitFor(async () => expect(JSON.parse((await SecureStore.getItemAsync(DRAFT_KEY)) ?? "{}").text).toBe("Placeholder unfinished thought"));
  });

  it("puts a draft left by the previous run (a crash, an app kill) back in the box and says it is not saved", async () => {
    await SecureStore.setItemAsync(DRAFT_KEY, JSON.stringify({ text: "Placeholder text from before the kill", savedAt: Date.now() - 60_000 }));
    jest.spyOn(visitDocumentationService, "list").mockResolvedValue(listOf());
    await renderScreen();
    await waitFor(() => expect(screen.getByTestId("documentation-input").props.value).toBe("Placeholder text from before the kill"));
    expect(screen.getByTestId("documentation-draft-restored")).toHaveTextContent(/not saved to the record until you tap Save/);
    expect(screen.getByTestId("documentation-draft-badge")).toHaveTextContent("Draft, not saved to the record");
  });

  it("clears the draft once Save has put the entry on the phone's queue", async () => {
    jest.spyOn(visitDocumentationService, "list").mockResolvedValue(listOf());
    jest.spyOn(visitDocumentationService, "add").mockRejectedValue(new ApiError(0, null, "offline"));
    await renderScreen();
    await fireEvent.changeText(await screen.findByTestId("documentation-input"), "Placeholder to save");
    await fireEvent(screen.getByTestId("documentation-input"), "blur");
    await waitFor(async () => expect(await SecureStore.getItemAsync(DRAFT_KEY)).not.toBeNull());
    await fireEvent.press(screen.getByTestId("documentation-submit"));
    await waitFor(() => expect(screen.queryByTestId("documentation-draft-badge")).toBeNull());
    expect(await SecureStore.getItemAsync(DRAFT_KEY)).toBeNull();
  });

  it("autosaves a draft every few seconds while typing, with no blur and no unmount", async () => {
    jest.spyOn(visitDocumentationService, "list").mockResolvedValue(listOf());
    await renderScreen();
    await fireEvent.changeText(await screen.findByTestId("documentation-input"), "Placeholder typing, no blur");
    // Only the 3-second timer can write it: nothing blurred and nothing unmounted. The keychain is read like a restart would.
    await waitFor(
      async () => {
        const stored = await SecureStore.getItemAsync(`oakly.draft.user-1.documentation.${BOOKING}`);
        expect(JSON.parse(stored ?? "{}").text).toBe("Placeholder typing, no blur");
      },
      { timeout: 6_000, interval: 250 },
    );
  });

  it("offers a follow-up on a saved entry and sends it linked; a saved entry has no edit or delete", async () => {
    jest.spyOn(visitDocumentationService, "list").mockResolvedValue(listOf({ items: [entry({ id: "d1" })] }));
    const add = jest.spyOn(visitDocumentationService, "add").mockResolvedValue(entry({ id: "d2" }));
    await renderScreen();
    expect(screen.queryByTestId("documentation-edit-d1")).toBeNull();
    expect(screen.queryByTestId("documentation-delete-d1")).toBeNull();
    await fireEvent.press(await screen.findByTestId("documentation-follow-up-d1"));
    expect(screen.getByTestId("documentation-follow-up")).toHaveTextContent(/Follow-up to your note of/);
    await fireEvent.changeText(screen.getByTestId("documentation-input"), "Placeholder follow-up");
    await fireEvent.press(screen.getByTestId("documentation-submit"));
    await waitFor(() => expect(add).toHaveBeenCalledWith(BOOKING, "Placeholder follow-up", expect.objectContaining({ addendumToId: "d1" })));
  });

  it("shows each saved entry with its date and time, and a follow-up under the note it continues", async () => {
    jest.spyOn(visitDocumentationService, "list").mockResolvedValue(
      listOf({ items: [entry({ id: "d2", body: "Placeholder follow-up", addendum_to_id: "d1", created_at: "2026-11-25T11:30:00" }), entry({ id: "d1" })] }),
    );
    await renderScreen();
    expect(await screen.findByTestId("documentation-stamp-d1")).toHaveTextContent(/25 Nov/);
    expect(screen.getByTestId("documentation-stamp-d2")).toHaveTextContent(/11:30|12:30/); // read in the phone's zone
    expect(screen.getByTestId("documentation-link-d2")).toHaveTextContent(/Follow-up to your note of 25 Nov/);
  });

  it("can still be written when the entry list cannot load offline", async () => {
    jest.spyOn(visitDocumentationService, "list").mockRejectedValue(new ApiError(0, null, "offline"));
    const add = jest.spyOn(visitDocumentationService, "add").mockRejectedValue(new ApiError(0, null, "offline"));
    await renderScreen();
    expect(await screen.findByTestId("documentation-offline")).toHaveTextContent(/You are offline/);
    await fireEvent.changeText(screen.getByTestId("documentation-input"), "Placeholder written offline");
    await fireEvent.press(screen.getByTestId("documentation-submit"));
    expect(await screen.findByText(/Saved on this phone/)).toBeTruthy();
    expect(add).toHaveBeenCalled();
  });

  it("says the documentation is gone after the 24-hour reading window (404 not_found)", async () => {
    jest.spyOn(visitDocumentationService, "list").mockRejectedValue(new ApiError(404, { detail: { code: "not_found", message: "Visit not found." } }, "Visit not found."));
    await renderScreen();
    expect(await screen.findByTestId("documentation-gone")).toHaveTextContent("This documentation is no longer available.");
  });
});

describe("Doors from a visit's notes screen", () => {
  const renderLinks = (completed: boolean) => renderWithClient(<PostVisitLinks bookingId={BOOKING} completed={completed} />);

  it("always offers My documentation, and no care plan note while the visit is not completed (no request made)", async () => {
    const summary = jest.spyOn(carePlansService, "getVisitPlan").mockResolvedValue(visitPlan({ plan: visitSummary }));
    await renderLinks(false);
    await fireEvent.press(await screen.findByTestId("open-documentation"));
    expect(mockNavigate).toHaveBeenCalledWith("VisitDocumentation", { bookingId: BOOKING });
    expect(screen.queryByTestId("open-care-plan-note")).toBeNull();
    expect(summary).not.toHaveBeenCalled();
  });

  it("offers the assigned nurse the care plan note after the visit, using the plan the server found", async () => {
    jest.spyOn(carePlansService, "getVisitPlan").mockResolvedValue(visitPlan({ can_author: false, plan: visitSummary }));
    await renderLinks(true);
    await fireEvent.press(await screen.findByTestId("open-care-plan-note"));
    expect(mockNavigate).toHaveBeenCalledWith("CarePlanDetails", { planId: PLAN_ID });
  });

  it("has no care plan note for anyone the server answers 404 (not the assigned nurse, or the 2 hours are over)", async () => {
    jest.spyOn(carePlansService, "getVisitPlan").mockRejectedValue(new ApiError(404, { detail: "Care plan not found" }, "Care plan not found"));
    await renderLinks(true);
    expect(await screen.findByTestId("open-documentation")).toBeTruthy();
    expect(screen.queryByTestId("open-care-plan-note")).toBeNull();
  });
});
