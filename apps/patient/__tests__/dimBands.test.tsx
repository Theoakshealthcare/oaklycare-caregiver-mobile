import { act, renderHook } from "@testing-library/react-native";

import { useDimBands, useScreenChrome } from "../src/components/StatusBar/screenChrome";

/** The strips over the status bar and under the home indicator are dimmed by the overlay that is on screen. */
describe("useDimBands", () => {
  afterEach(() => act(() => useScreenChrome.getState().setDim(null)));

  it("dims while mounted and clears when the last overlay goes", async () => {
    const a = await renderHook(() => useDimBands("rgba(0,0,0,0.5)"));
    expect(useScreenChrome.getState().dim).toBe("rgba(0,0,0,0.5)");
    await act(async () => a.unmount());
    expect(useScreenChrome.getState().dim).toBeNull();
  });

  it("keeps the dim when one overlay replaces another (the new one mounts before the old one's cleanup runs)", async () => {
    const first = await renderHook(() => useDimBands("rgba(0,0,0,0.5)"));
    const second = await renderHook(() => useDimBands("rgba(0,0,0,0.5)")); // the sheet gives way to the next dialog
    await act(async () => first.unmount()); // the old screen's cleanup must NOT undim the strips under the new one
    expect(useScreenChrome.getState().dim).toBe("rgba(0,0,0,0.5)");
    await act(async () => second.unmount());
    expect(useScreenChrome.getState().dim).toBeNull();
  });
});
