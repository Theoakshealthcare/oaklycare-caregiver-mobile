import { screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { ART_BOTTOM_CLEARANCE, FIGMA_HEIGHT } from "../src/components/home/book-banner-art";
import { renderSignedIn } from "../test-utils/renderApp";

jest.mock("expo-font", () => ({ ...jest.requireActual("expo-font"), useFonts: () => [true, null] }));

/**
 * AND-03: at 1.5x text size (Android) the banner copy ran out of its card and "My Packages" was cut at the right edge. Jest has
 * no text measurement, so this pins the layout rules that let both grow. The iOS analog (accessibility-large on a 375 pt
 * simulator) also showed the grown copy running under the bottom-left art, so the padding keeps it clear; Android was not run.
 */
describe("Home at a large text size (AND-03)", () => {
  it("the banner has a minimum height, not a fixed one, and its bottom art stays pinned to the bottom corner", async () => {
    const { view } = await renderSignedIn();
    const banner = StyleSheet.flatten(screen.getByTestId("home-banner").props.style);
    expect(banner.minHeight).toBe(FIGMA_HEIGHT);
    expect(banner.height).toBeUndefined();
    // The copy keeps clear of the bottom-left art when the card grows: the padding is as tall as the art's reach, and the
    // art's band (FIGMA_HEIGHT) starts that far above the bottom of its own pieces.
    expect(banner.paddingVertical).toBe(ART_BOTTOM_CLEARANCE);
    expect(ART_BOTTOM_CLEARANCE).toBe(30);
    const art = StyleSheet.flatten(screen.getByTestId("banner-art-bottom").props.style);
    expect(art).toMatchObject({ position: "absolute", bottom: 0, height: FIGMA_HEIGHT });
    expect(art.top).toBeUndefined();
    view.unmount();
  });

  it("the quick-service row wraps, so all three tiles (My Packages last) stay on screen", async () => {
    const { view } = await renderSignedIn();
    const row = screen.getByTestId("quick-service-row");
    expect(StyleSheet.flatten(row.props.style).flexWrap).toBe("wrap");
    for (const tile of ["Book a Nurse", "Care Packages", "My Packages"]) expect(screen.getByRole("button", { name: tile })).toBeTruthy();
    view.unmount();
  });
});
