import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import React from "react";
import { Alert, Linking } from "react-native";

import { ABOUT_URL, CARER_FAQ_URL } from "../src/config/contact";
import Profile from "../src/screens/account/Profile";

jest.mock("expo-web-browser", () => ({ openBrowserAsync: jest.fn(async () => ({ type: "dismiss" })) }));
jest.mock("../src/components/back/HeaderBack", () => ({ __esModule: true, default: () => null }));
jest.mock("../src/hooks/use-navigation", () => ({
  __esModule: true,
  default: () => ({ navigation: { navigate: jest.fn(), goBack: jest.fn() } }),
}));
jest.mock("../src/hooks/queries", () => ({
  useMe: () => ({ data: { full_name: "Placeholder Nurse", email: "nurse@example.test", profile_image_url: null } }),
  useCaregiverHome: () => ({ data: undefined }),
}));

const WebBrowser = jest.requireMock("expo-web-browser") as { openBrowserAsync: jest.Mock };

beforeEach(() => WebBrowser.openBrowserAsync.mockClear());
afterEach(() => jest.restoreAllMocks());

describe("Profile: About us opens in the in-app browser; FAQs is hidden until there is a carer FAQ", () => {
  it("has no FAQs row while there is no carer FAQ page, so the family FAQ never opens (L-8)", async () => {
    expect(CARER_FAQ_URL).toBeNull();
    await render(<Profile />);
    expect(screen.getByText("About Us")).toBeTruthy();
    expect(screen.queryByText("FAQs")).toBeNull();
  });

  it.each([["About Us", ABOUT_URL]])("%s opens in the in-app browser with a close button, never Safari", async (label, url) => {
    const safari = jest.spyOn(Linking, "openURL").mockResolvedValue(true);
    await render(<Profile />);
    await fireEvent.press(screen.getByText(label));
    await waitFor(() => expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(url, { dismissButtonStyle: "close" }));
    expect(safari).not.toHaveBeenCalled();
  });

  it("says so in the app's alert when the page cannot open, and does not fall back to Safari", async () => {
    WebBrowser.openBrowserAsync.mockRejectedValueOnce(new Error("no browser"));
    const safari = jest.spyOn(Linking, "openURL").mockResolvedValue(true);
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    await render(<Profile />);
    await fireEvent.press(screen.getByText("About Us"));
    await waitFor(() => expect(alert).toHaveBeenCalledWith("Couldn't open About Us", "Check your internet connection and try again."));
    expect(safari).not.toHaveBeenCalled();
  });
});
