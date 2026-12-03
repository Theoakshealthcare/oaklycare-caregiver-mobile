import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import * as SecureStore from "expo-secure-store";
import React from "react";
import { Alert } from "react-native";

import { ApiError } from "../src/api/errors";
import { session } from "../src/auth";
import AINoteTaker from "../src/screens/chat/AINoteTaker";
import { bookingService } from "../src/services/booking.service";
import { renderWithClient, routeProps } from "../test-utils/carePlanHarness";
import { fakeAccessToken, resetOfflineQueue } from "../test-utils/offlineHarness";

jest.mock("../src/hooks/use-navigation", () => ({
  __esModule: true,
  default: () => ({ navigation: { navigate: jest.fn(), goBack: jest.fn() } }),
}));
jest.mock("../src/components/back/HeaderBack", () => ({ __esModule: true, default: () => null }));

// The saved notes the screen lists; a test that needs one sets it.
const mockNotes: { value: unknown[] } = { value: [] };
jest.mock("../src/hooks/queries", () => ({
  useBooking: () => ({ data: undefined }),
  useNotes: () => ({ data: mockNotes.value }),
}));
jest.mock("expo-audio", () => ({
  useAudioRecorder: () => ({ prepareToRecordAsync: async () => {}, record: () => {}, stop: async () => {}, uri: null }),
  RecordingPresets: { HIGH_QUALITY: {} },
  requestRecordingPermissionsAsync: async () => ({ granted: true }),
  setAudioModeAsync: async () => {},
}));

const render = () => renderWithClient(<AINoteTaker {...routeProps<React.ComponentProps<typeof AINoteTaker>>({ bookingId: "b1" })} />);

describe("Typed visit note form", () => {
  let createNote: jest.SpyInstance;
  beforeEach(async () => {
    await session.signIn({ accessToken: fakeAccessToken(), refreshToken: "refresh" });
    createNote = jest.spyOn(bookingService, "createNote").mockResolvedValue({} as never);
    jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  });
  afterEach(async () => {
    mockNotes.value = [];
    jest.restoreAllMocks();
    await resetOfflineQueue();
    await session.signOut();
  });

  it("labels both fields and gives each a placeholder, so neither looks like plain text", async () => {
    await render();
    expect(screen.getByText("Title")).toBeTruthy();
    expect(screen.getByText("Note")).toBeTruthy();
    expect(screen.getByPlaceholderText("Note title")).toBeTruthy();
    expect(screen.getByPlaceholderText("Write your note here")).toBeTruthy();
  });

  it("draws both fields with the shared outlined field style", async () => {
    await render();
    for (const placeholder of ["Note title", "Write your note here"]) {
      expect(screen.getByPlaceholderText(placeholder).parent).toHaveStyle({ borderWidth: 1, borderRadius: 16 });
    }
  });

  it("the body is a multiline field with a real minimum height, top aligned", async () => {
    await render();
    const body = screen.getByPlaceholderText("Write your note here");
    expect(body.props.multiline).toBe(true);
    expect(body).toHaveStyle({ minHeight: 140, textAlignVertical: "top" });
    expect(screen.getByPlaceholderText("Note title").props.multiline).toBeFalsy();
  });

  it("Save Note sits in the pinned bar and saves the trimmed title and body", async () => {
    await render();
    expect(screen.getByTestId("note-save-bar")).toBeTruthy();
    await fireEvent.changeText(screen.getByPlaceholderText("Note title"), "  Morning visit ");
    await fireEvent.changeText(screen.getByPlaceholderText("Write your note here"), "  Took breakfast well.  ");
    await fireEvent.press(screen.getByText("Save Note"));
    await waitFor(() =>
      expect(createNote).toHaveBeenCalledWith("b1", "Morning visit", "Took breakfast well.", expect.objectContaining({ clientEntryId: expect.any(String), clientCreatedAt: expect.any(String) })),
    );
    await waitFor(() => expect(screen.getByPlaceholderText("Write your note here").props.value).toBe("")); // the text is on the queue, the box is clear
  });

  it("Save Note with an empty field says what is missing and saves nothing", async () => {
    await render();
    await fireEvent.press(screen.getByText("Save Note"));
    expect(createNote).not.toHaveBeenCalled();
    expect(Alert.alert).toHaveBeenCalledWith("Error", expect.stringContaining("title"));
  });

  it("saves offline as 'Saved on this phone', keeps the same key for the retry, and clears the draft", async () => {
    createNote.mockRejectedValueOnce(new ApiError(0, null, "offline")).mockResolvedValue({} as never);
    await render();
    await fireEvent.changeText(screen.getByPlaceholderText("Note title"), "Evening");
    await fireEvent.changeText(screen.getByPlaceholderText("Write your note here"), "Slept well.");
    expect(screen.getByTestId("note-draft-badge")).toHaveTextContent("Draft, not saved to the record");
    await fireEvent.press(screen.getByText("Save Note"));
    expect(await screen.findByText(/Saved on this phone/)).toBeTruthy();
    expect(screen.queryByTestId("note-draft-badge")).toBeNull();
    await fireEvent.press(screen.getByTestId("note-queue-sync-now"));
    await waitFor(() => expect(createNote).toHaveBeenCalledTimes(2));
    expect(createNote.mock.calls[0][3]?.clientEntryId).toBe(createNote.mock.calls[1][3]?.clientEntryId);
    await waitFor(() => expect(screen.queryByTestId("note-queue-list")).toBeNull());
  });

  it("a follow-up prefills the note's title, the title is optional, and an emptied title keeps the note's (CG-S)", async () => {
    mockNotes.value = [{ id: "n1", title: "Morning visit", content: "Took breakfast well.", created_at: "2026-11-08T09:00:00", addendum_to_id: null }];
    await render();
    await fireEvent.press(await screen.findByTestId("booking-note-follow-up-n1"));
    expect(screen.getByPlaceholderText("Note title").props.value).toBe("Morning visit");
    expect(screen.getByText("Title (optional)")).toBeTruthy();
    await fireEvent.changeText(screen.getByPlaceholderText("Note title"), "");
    await fireEvent.changeText(screen.getByPlaceholderText("Write your note here"), "Placeholder follow-up");
    await fireEvent.press(screen.getByText("Save Note"));
    await waitFor(() =>
      expect(createNote).toHaveBeenCalledWith("b1", "Morning visit", "Placeholder follow-up", expect.objectContaining({ addendumToId: "n1" })),
    );
    expect(Alert.alert).not.toHaveBeenCalled();
  });

  it("Cancel follow-up takes the prefilled title away again", async () => {
    mockNotes.value = [{ id: "n1", title: "Morning visit", content: "Took breakfast well.", created_at: "2026-11-08T09:00:00", addendum_to_id: null }];
    await render();
    await fireEvent.press(await screen.findByTestId("booking-note-follow-up-n1"));
    await fireEvent.press(screen.getByTestId("note-follow-up-cancel"));
    expect(screen.getByPlaceholderText("Note title").props.value).toBe("");
    expect(screen.getByText("Title")).toBeTruthy();
  });

  it("restores a title and note left by the previous run and says they are not saved", async () => {
    await SecureStore.setItemAsync("oakly.draft.user-1.booking-note-title.b1", JSON.stringify({ text: "Placeholder title from before", savedAt: Date.now() }));
    await SecureStore.setItemAsync("oakly.draft.user-1.booking-note.b1", JSON.stringify({ text: "Placeholder body from before", savedAt: Date.now() }));
    await render();
    await waitFor(() => expect(screen.getByPlaceholderText("Note title").props.value).toBe("Placeholder title from before"));
    expect(screen.getByPlaceholderText("Write your note here").props.value).toBe("Placeholder body from before");
    expect(screen.getByTestId("note-draft-restored")).toHaveTextContent(/not saved to the record until you tap Save/);
  });
});
