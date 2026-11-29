/**
 * How the booking form gets the phone's position without ever making the person wait on a satellite.
 *
 * What went wrong before: one `getCurrentPositionAsync` at Balanced accuracy with a 20 s race and a single catch that turned every
 * failure (permission, location services off, no fix indoors, a phone with no fused provider) into the same "We could not read your
 * location". A cold fix indoors can take well over 20 s, and nothing was shown meanwhile except a spinner.
 *
 * The order here (the phone is behind a `LocationPort`, so every branch can be tested without a phone):
 *  1. permission: asked only when it has not been decided (a granted answer is never asked again);
 *  2. location services must be on;
 *  3. the phone's last known position, when it is recent and good enough, is handed over AT ONCE (`onQuickFix`), so the form has a
 *     location in a moment;
 *  4. a fresh position at Balanced accuracy (10 s), and when that fails or times out, one at Low accuracy (10 s: network and cell,
 *     which works indoors). If a quick fix was already handed over, a failed refinement is not an error: that fix stands.
 */

export interface Fix {
  latitude: number;
  longitude: number;
  /** Metres, when the phone says. */
  accuracy?: number | null;
  /** Epoch ms of the reading, when the phone says. */
  timestamp?: number | null;
}

export type FixSource = "last_known" | "balanced" | "low";

export type LocationFailureKind = "permission" | "blocked" | "services_off" | "timeout";

/** What the person is told for each failure (a sentence for them, never a status code or an exception text). */
export const LOCATION_MESSAGES: Record<LocationFailureKind, string> = {
  permission: "Oakly needs your location to find caregivers near the visit address. Please allow it and try again.",
  blocked: "Location is switched off for Oakly. Turn it on in your phone's Settings, then try again.",
  services_off: "Your phone's location is switched off. Turn it on in Settings, then try again.",
  timeout: "We could not get a location fix. Move near a window or outside, then try again, or tap “Find this address” instead.",
};

/** Why the phone's location could not be read, in words for the person (a message, not a status code). */
export class LocationError extends Error {
  readonly kind: LocationFailureKind;
  constructor(kind: LocationFailureKind) {
    super(LOCATION_MESSAGES[kind]);
    this.name = "LocationError";
    this.kind = kind;
  }
  /** True when the person can fix it in the phone's Settings (the card then offers "Open settings"). */
  get needsSettings(): boolean {
    return this.kind === "blocked" || this.kind === "services_off";
  }
  /** Kept from the first version: the person refused or switched off the permission. */
  get denied(): boolean {
    return this.kind === "permission" || this.kind === "blocked";
  }
}

export interface PermissionState {
  granted: boolean;
  /** False once the phone will not show its prompt again (the person chose "Don't ask again" or denied twice). */
  canAskAgain: boolean;
}

/** The phone, as far as this logic uses it. `services/location.ts` implements it with expo-location. */
export interface LocationPort {
  permission(): Promise<PermissionState>;
  requestPermission(): Promise<PermissionState>;
  servicesEnabled(): Promise<boolean>;
  /** The phone's cached position no older than `maxAgeMs`, or null. Fast: it never waits for a fix. */
  lastKnown(maxAgeMs: number): Promise<Fix | null>;
  /** A fresh position. May never settle (a cold fix indoors), so the caller times it out. */
  current(accuracy: "balanced" | "low"): Promise<Fix>;
}

export interface LocateOptions {
  /** How old a cached position may be and still be used at once. Default 5 minutes. */
  lastKnownMaxAgeMs?: number;
  /** A cached position vaguer than this (metres) is not used at once. Default 1000. */
  lastKnownMaxAccuracyM?: number;
  /** A cached position younger than this AND this accurate (metres) is final: no refinement is asked. Defaults 60 s and 100 m. */
  freshEnoughMs?: number;
  freshEnoughAccuracyM?: number;
  balancedTimeoutMs?: number;
  lowTimeoutMs?: number;
  /** Called at once with the cached position, before any fresh reading. */
  onQuickFix?: (fix: Fix) => void;
  /** The clock, for tests. */
  now?: () => number;
}

export interface LocateResult {
  fix: Fix;
  source: FixSource;
}

export const DEFAULTS = {
  lastKnownMaxAgeMs: 5 * 60_000,
  lastKnownMaxAccuracyM: 1000,
  freshEnoughMs: 60_000,
  freshEnoughAccuracyM: 100,
  balancedTimeoutMs: 10_000,
  lowTimeoutMs: 10_000,
} as const;

/** The promise's answer, or null once `ms` has passed (its own failure counts as a miss too, so the next step can run). */
async function within<T>(work: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const clock = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), ms);
  });
  try {
    return await Promise.race([work.catch(() => null), clock]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const finite = (fix: Fix | null | undefined): fix is Fix => Boolean(fix) && Number.isFinite(fix!.latitude) && Number.isFinite(fix!.longitude);

/** Asks for the permission only when it is undecided; throws the failure the person can act on. */
export async function ensurePermission(port: LocationPort): Promise<void> {
  let state = await port.permission();
  if (!state.granted && state.canAskAgain) state = await port.requestPermission();
  if (state.granted) return;
  throw new LocationError(state.canAskAgain ? "permission" : "blocked");
}

/** Metres between two positions (haversine), to tell a real move from the same spot read twice. */
export function distanceMetres(a: Pick<Fix, "latitude" | "longitude">, b: Pick<Fix, "latitude" | "longitude">): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.latitude - a.latitude) / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(rad(b.longitude - a.longitude) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export async function locate(port: LocationPort, options: LocateOptions = {}): Promise<LocateResult> {
  const o = { ...DEFAULTS, ...options };
  const now = options.now ?? Date.now;

  await ensurePermission(port);
  if (!(await port.servicesEnabled().catch(() => true))) throw new LocationError("services_off");

  // 3. the cached position, at once
  const cached = await port.lastKnown(o.lastKnownMaxAgeMs).catch(() => null);
  const quick = finite(cached) && (cached.accuracy == null || cached.accuracy <= o.lastKnownMaxAccuracyM) ? cached : null;
  if (quick) {
    o.onQuickFix?.(quick);
    const young = quick.timestamp != null && now() - quick.timestamp <= o.freshEnoughMs;
    if (young && quick.accuracy != null && quick.accuracy <= o.freshEnoughAccuracyM) return { fix: quick, source: "last_known" };
  }

  // 4. a fresh position: Balanced, then Low
  const balanced = await within(port.current("balanced"), o.balancedTimeoutMs);
  if (finite(balanced)) return { fix: balanced, source: "balanced" };
  const low = await within(port.current("low"), o.lowTimeoutMs);
  if (finite(low)) return { fix: low, source: "low" };

  if (quick) return { fix: quick, source: "last_known" };
  throw new LocationError("timeout");
}
