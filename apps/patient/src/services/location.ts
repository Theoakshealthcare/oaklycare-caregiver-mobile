import * as Location from "expo-location";
import { Linking, Platform } from "react-native";

import { locate, type LocateOptions, type LocateResult, type LocationPort } from "@/src/domain/locationFix";
import { formatPlace } from "@/src/domain/visitLocation";

/** How long the phone gets to name an address before the card goes on without one. */
const ADDRESS_TIMEOUT_MS = 5_000;

export interface Coordinates {
  latitude: number;
  longitude: number;
}

export { LocationError } from "@/src/domain/locationFix";

/** The phone's location, through expo-location, as the port `locate` works against. */
export const expoPort: LocationPort = {
  async permission() {
    const p = await Location.getForegroundPermissionsAsync();
    return { granted: p.status === "granted", canAskAgain: p.canAskAgain };
  },
  async requestPermission() {
    const p = await Location.requestForegroundPermissionsAsync();
    return { granted: p.status === "granted", canAskAgain: p.canAskAgain };
  },
  servicesEnabled: () => Location.hasServicesEnabledAsync(),
  async lastKnown(maxAgeMs) {
    const p = await Location.getLastKnownPositionAsync({ maxAge: maxAgeMs });
    return p ? { latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: p.coords.accuracy, timestamp: p.timestamp } : null;
  },
  async current(accuracy) {
    const p = await Location.getCurrentPositionAsync({ accuracy: accuracy === "low" ? Location.Accuracy.Low : Location.Accuracy.Balanced });
    return { latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: p.coords.accuracy, timestamp: p.timestamp };
  },
};

/**
 * The phone's location (foreground permission only, nothing runs in the background), asked only when the person taps "Use my current
 * location" or "Update my location". The booking API needs coordinates, and the backend has no address lookup route. The decision
 * logic (cached position first, then Balanced, then Low, with timeouts) is `locate` in `domain/locationFix.ts`.
 */
export const locateDevice = (options?: LocateOptions): Promise<LocateResult> => locate(expoPort, options);

/** Opens the phone's Settings where the person can switch location back on (the location page on Android, the app's page otherwise). */
export async function openLocationSettings(): Promise<void> {
  try {
    if (Platform.OS === "android") await Linking.sendIntent("android.settings.LOCATION_SOURCE_SETTINGS");
    else await Linking.openSettings();
  } catch {
    await Linking.openSettings().catch(() => undefined);
  }
}

/**
 * The address text for a position, read with the phone's own geocoder (Apple's on iOS, Android's `Geocoder`): no Google key and no
 * server call. Null when the phone has none, is offline, or knows nothing about that spot: the caller then says only that the
 * location is saved.
 */
export async function addressOf(coords: Coordinates): Promise<string | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    // An Android phone with no geocoder service can leave this unanswered: after a few seconds the card carries on without a name.
    const places = await Promise.race([
      Location.reverseGeocodeAsync(coords),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("geocoder timeout")), ADDRESS_TIMEOUT_MS);
      }),
    ]);
    return formatPlace(places[0]);
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** A typed address found on the map: where it is, and the address text the geocoder gives for that spot (null when it gives none). */
export interface FoundAddress extends Coordinates {
  label: string | null;
}

/** Thrown by `findAddress` when the phone's geocoder could not be asked at all (offline, no geocoder service), as opposed to "no match". */
export class GeocoderUnavailable extends Error {
  constructor() {
    super("We could not look the address up right now.");
    this.name = "GeocoderUnavailable";
  }
}

/**
 * The typed address looked up on the phone (forward geocoding, `Location.geocodeAsync`), for a visit at somebody else's home. Needs
 * no location permission. Null when the geocoder found nothing; `GeocoderUnavailable` when it could not be asked. The first match is
 * used, and its address text is read back so the person can see what was understood.
 */
export async function findAddress(query: string): Promise<FoundAddress | null> {
  let matches: Location.LocationGeocodedLocation[];
  try {
    matches = await Location.geocodeAsync(query);
  } catch {
    throw new GeocoderUnavailable();
  }
  const first = matches[0];
  if (!first || !Number.isFinite(first.latitude) || !Number.isFinite(first.longitude)) return null;
  const coords = { latitude: first.latitude, longitude: first.longitude };
  return { ...coords, label: await addressOf(coords) };
}
