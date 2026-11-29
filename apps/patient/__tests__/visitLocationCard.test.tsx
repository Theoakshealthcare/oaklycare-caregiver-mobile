import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { useCallback, useState } from "react";
import { Linking, Platform } from "react-native";

import VisitLocationCard from "../src/components/booking/VisitLocationCard";
import { EMPTY_DRAFT } from "../src/hooks/bookingDraft";

jest.mock("expo-font", () => ({ ...jest.requireActual("expo-font"), useFonts: () => [true, null] }));
jest.mock("expo-location", () => ({
  Accuracy: { Low: 2, Balanced: 3 },
  getForegroundPermissionsAsync: jest.fn(),
  requestForegroundPermissionsAsync: jest.fn(),
  hasServicesEnabledAsync: jest.fn(),
  getLastKnownPositionAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
  reverseGeocodeAsync: jest.fn(),
  geocodeAsync: jest.fn(),
}));

const Location = jest.requireMock("expo-location") as Record<string, jest.Mock>;
const position = (latitude: number, accuracy = 20, ageMs = 0) => ({ coords: { latitude, longitude: 3.4723, accuracy }, timestamp: Date.now() - ageMs });
const PLACE = [{ streetNumber: "5", street: "Own Road", city: "Lekki", region: "Lagos" }];

/** The card inside the draft it patches, with the typed address in (as on the booking form). */
function Harness({ onDraft }: { onDraft: (d: typeof EMPTY_DRAFT) => void }) {
  const [draft, setDraft] = useState({ ...EMPTY_DRAFT, state: "Lagos", city: "Ikeja", address: "12 Sample Street" });
  const patch = useCallback((fields: Partial<typeof EMPTY_DRAFT>) => setDraft((d) => ({ ...d, ...fields })), []);
  onDraft(draft);
  return <VisitLocationCard draft={draft} patch={patch} onResolved={() => undefined} />;
}

let latest = EMPTY_DRAFT;
const show = async () => render(<Harness onDraft={(d) => (latest = d)} />);
const press = (name: string | RegExp) => fireEvent.press(screen.getByRole("button", { name }));

/** A read that stays open until the test settles it. */
const deferred = <T,>() => {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => ((resolve = res), (reject = rej)));
  return { promise, resolve, reject };
};

beforeEach(() => {
  jest.clearAllMocks();
  latest = EMPTY_DRAFT;
  Location.getForegroundPermissionsAsync.mockResolvedValue({ status: "granted", canAskAgain: true });
  Location.requestForegroundPermissionsAsync.mockResolvedValue({ status: "granted", canAskAgain: true });
  Location.hasServicesEnabledAsync.mockResolvedValue(true);
  Location.getLastKnownPositionAsync.mockResolvedValue(null);
  Location.getCurrentPositionAsync.mockResolvedValue(position(6.4474));
  Location.reverseGeocodeAsync.mockResolvedValue(PLACE);
});

describe("the visit location card: the phone's position never blocks the form", () => {
  it("says 'Getting your location…' while it waits, and 'Location saved' only once a position exists", async () => {
    const slow = deferred<unknown>();
    Location.getCurrentPositionAsync.mockReturnValueOnce(slow.promise);
    await show();
    expect(screen.queryByText("Location saved")).toBeNull();
    await press("Use my current location");
    expect(await screen.findByText("Getting your location…")).toBeTruthy();
    expect(screen.queryByText("Location saved")).toBeNull();
    expect(latest.latitude).toBeNull();
    // the other way in stays open meanwhile
    expect(screen.getByRole("button", { name: "Find this address" }).props.accessibilityState?.disabled).not.toBe(true);
    await act(async () => slow.resolve(position(6.4474)));
    expect(await screen.findByText("Location saved")).toBeTruthy();
    expect(await screen.findByText("5 Own Road, Lekki, Lagos")).toBeTruthy();
    expect(latest).toMatchObject({ latitude: 6.4474, longitude: 3.4723, locationSource: "device" });
  });

  it("uses the phone's last known position at once, then makes it more exact when the fresh reading arrives", async () => {
    const fresh = deferred<unknown>();
    Location.getLastKnownPositionAsync.mockResolvedValue(position(6.5, 300, 120_000));
    Location.getCurrentPositionAsync.mockReturnValueOnce(fresh.promise);
    await show();
    await press("Use my current location");
    // saved from the cache while the fresh read is still out
    expect(await screen.findByText("Location saved")).toBeTruthy();
    expect(latest.latitude).toBe(6.5);
    expect(await screen.findByText("Taken from your phone. Making it more exact…")).toBeTruthy();
    await act(async () => fresh.resolve(position(6.4474, 15)));
    await waitFor(() => expect(latest.latitude).toBe(6.4474));
    expect(await screen.findByText("Taken from your phone. We will look for caregivers near it.")).toBeTruthy();
  });

  it("keeps the same spot when the fresh reading is only a few metres away", async () => {
    Location.getLastKnownPositionAsync.mockResolvedValue(position(6.4474, 300, 120_000));
    Location.getCurrentPositionAsync.mockResolvedValue(position(6.44745, 10));
    await show();
    await press("Use my current location");
    await screen.findByText("Location saved");
    await waitFor(() => expect(screen.queryByText("Taken from your phone. Making it more exact…")).toBeNull());
    expect(latest.latitude).toBe(6.4474);
  });

  it("when no position can be had it says so plainly, saves nothing, and offers Try again", async () => {
    Location.getCurrentPositionAsync.mockRejectedValue(new Error("Location request failed due to unsatisfied device settings"));
    await show();
    await press("Use my current location");
    expect(await screen.findByText(/We could not get a location fix/)).toBeTruthy();
    expect(screen.queryByText("Location saved")).toBeNull();
    expect(latest.latitude).toBeNull();
    expect(screen.queryByRole("button", { name: "Open settings" })).toBeNull();
    // the retry works
    Location.getCurrentPositionAsync.mockResolvedValue(position(6.4474));
    await press("Try again");
    expect(await screen.findByText("Location saved")).toBeTruthy();
    expect(screen.queryByText(/We could not get a location fix/)).toBeNull();
  });

  it("a failed update says the saved location is still used instead of contradicting it", async () => {
    await show();
    await press("Use my current location");
    await screen.findByText("Location saved");
    Location.getCurrentPositionAsync.mockRejectedValue(new Error("no fix"));
    await press("Update my location");
    expect(await screen.findByText(/We could not get a location fix/)).toBeTruthy();
    expect(screen.getByText("Location saved")).toBeTruthy();
    expect(latest.latitude).toBe(6.4474);
  });

  it("permission denied for good: says to turn it on in Settings, with a button that opens them", async () => {
    const openSettings = jest.spyOn(Linking, "openSettings").mockResolvedValue(undefined);
    const original = Platform.OS;
    Platform.OS = "ios";
    Location.getForegroundPermissionsAsync.mockResolvedValue({ status: "denied", canAskAgain: false });
    await show();
    await press("Use my current location");
    expect(await screen.findByText(/Location is switched off for Oakly/)).toBeTruthy();
    expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
    await press("Open settings");
    expect(openSettings).toHaveBeenCalled();
    Platform.OS = original;
    openSettings.mockRestore();
  });

  it("asks for the permission once, with the reason on the card first; a 'no' can be answered again", async () => {
    Location.getForegroundPermissionsAsync.mockResolvedValue({ status: "undetermined", canAskAgain: true });
    Location.requestForegroundPermissionsAsync.mockResolvedValueOnce({ status: "denied", canAskAgain: true });
    await show();
    expect(screen.getByText(/we use your location only once, to find caregivers near the visit address/)).toBeTruthy();
    await press("Use my current location");
    expect(await screen.findByText(/Please allow it and try again/)).toBeTruthy();
    expect(Location.requestForegroundPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(Location.getCurrentPositionAsync).not.toHaveBeenCalled();
  });

  it("phone location switched off: its own sentence and the Settings button", async () => {
    Location.hasServicesEnabledAsync.mockResolvedValue(false);
    await show();
    await press("Use my current location");
    expect(await screen.findByText(/Your phone's location is switched off/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Open settings" })).toBeTruthy();
    expect(Location.getCurrentPositionAsync).not.toHaveBeenCalled();
  });

  it("a position that arrives after the person used 'Find this address' does not overwrite it", async () => {
    const slow = deferred<unknown>();
    Location.getCurrentPositionAsync.mockReturnValueOnce(slow.promise);
    Location.geocodeAsync.mockResolvedValue([{ latitude: 6.6018, longitude: 3.3515 }]);
    await show();
    await press("Use my current location");
    await screen.findByText("Getting your location…");
    await press("Find this address");
    await press("Confirm");
    await waitFor(() => expect(latest).toMatchObject({ latitude: 6.6018, locationSource: "address" }));
    await act(async () => slow.resolve(position(6.4474)));
    expect(latest).toMatchObject({ latitude: 6.6018, locationSource: "address" });
  });

  it("does not hold the form hostage to the address name: with no geocoder the position is still saved", async () => {
    Location.reverseGeocodeAsync.mockRejectedValue(new Error("no geocoder"));
    await show();
    await press("Use my current location");
    expect(await screen.findByText("Location saved")).toBeTruthy();
    expect(await screen.findByText("We saved this spot, but the phone could not name the address.")).toBeTruthy();
  });
});
