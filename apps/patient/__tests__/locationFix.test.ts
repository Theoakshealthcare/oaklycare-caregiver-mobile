import { distanceMetres, ensurePermission, locate, LocationError, type Fix, type LocationPort } from "../src/domain/locationFix";

const NOW = 1_000_000_000_000;
const lagos = (extra: Partial<Fix> = {}): Fix => ({ latitude: 6.4474, longitude: 3.4723, accuracy: 20, timestamp: NOW, ...extra });
const never = () => new Promise<Fix>(() => undefined);

/** A phone that has everything: permission granted, services on, nothing cached, a fix on every ask. */
function phone(over: Partial<LocationPort> = {}) {
  const port = {
    permission: jest.fn(async () => ({ granted: true, canAskAgain: true })),
    requestPermission: jest.fn(async () => ({ granted: true, canAskAgain: true })),
    servicesEnabled: jest.fn(async () => true),
    lastKnown: jest.fn(async (): Promise<Fix | null> => null),
    current: jest.fn(async (_accuracy: "balanced" | "low") => lagos()),
    ...over,
  };
  return port;
}

const opts = (extra = {}) => ({ now: () => NOW, ...extra });
const failure = async (p: Promise<unknown>) => p.then(() => null, (e: unknown) => e as LocationError);

describe("locate: the phone's position without making the form wait", () => {
  afterEach(() => jest.useRealTimers());

  describe("permission", () => {
    it("does not ask again once it is granted", async () => {
      const port = phone();
      await locate(port, opts());
      expect(port.requestPermission).not.toHaveBeenCalled();
    });

    it("asks once when it is undecided, and goes on when the person allows", async () => {
      const port = phone({ permission: jest.fn(async () => ({ granted: false, canAskAgain: true })) });
      await locate(port, opts());
      expect(port.requestPermission).toHaveBeenCalledTimes(1);
    });

    it("a refusal that can still be asked again says to allow it (no Settings button)", async () => {
      const port = phone({
        permission: jest.fn(async () => ({ granted: false, canAskAgain: true })),
        requestPermission: jest.fn(async () => ({ granted: false, canAskAgain: true })),
      });
      const e = await failure(locate(port, opts()));
      expect(e).toBeInstanceOf(LocationError);
      expect(e).toMatchObject({ kind: "permission", denied: true, needsSettings: false });
      expect(port.current).not.toHaveBeenCalled();
    });

    it("a refusal the phone will not ask about again sends the person to Settings, without asking", async () => {
      const port = phone({ permission: jest.fn(async () => ({ granted: false, canAskAgain: false })) });
      const e = await failure(locate(port, opts()));
      expect(e).toMatchObject({ kind: "blocked", denied: true, needsSettings: true });
      expect(e?.message).toMatch(/Settings/);
      expect(port.requestPermission).not.toHaveBeenCalled();
    });

    it("ensurePermission alone makes the same calls", async () => {
      const port = phone({ permission: jest.fn(async () => ({ granted: false, canAskAgain: true })), requestPermission: jest.fn(async () => ({ granted: false, canAskAgain: false })) });
      expect(await failure(ensurePermission(port))).toMatchObject({ kind: "blocked" });
    });
  });

  it("location services off is its own message, with Settings, and no position is asked for", async () => {
    const port = phone({ servicesEnabled: jest.fn(async () => false) });
    const e = await failure(locate(port, opts()));
    expect(e).toMatchObject({ kind: "services_off", needsSettings: true, denied: false });
    expect(port.lastKnown).not.toHaveBeenCalled();
    expect(port.current).not.toHaveBeenCalled();
  });

  describe("last known position", () => {
    it("is handed over at once, before the fresh reading finishes, then replaced by the fresh one", async () => {
      jest.useFakeTimers();
      const cached = lagos({ latitude: 6.5, timestamp: NOW - 120_000, accuracy: 300 });
      const fresh = lagos({ accuracy: 15 });
      let release: (f: Fix) => void = () => undefined;
      const port = phone({ lastKnown: jest.fn(async () => cached), current: jest.fn(() => new Promise<Fix>((r) => (release = r))) });
      const onQuickFix = jest.fn();
      const done = locate(port, opts({ onQuickFix }));
      await jest.advanceTimersByTimeAsync(0);
      expect(onQuickFix).toHaveBeenCalledWith(cached); // the form already has a location
      expect(port.current).toHaveBeenCalledWith("balanced");
      release(fresh);
      await expect(done).resolves.toEqual({ fix: fresh, source: "balanced" });
    });

    it("asks the phone for nothing older than 5 minutes", async () => {
      const port = phone();
      await locate(port, opts());
      expect(port.lastKnown).toHaveBeenCalledWith(5 * 60_000);
    });

    it("a very recent and accurate one is final: no fresh reading is asked for", async () => {
      const cached = lagos({ timestamp: NOW - 20_000, accuracy: 40 });
      const port = phone({ lastKnown: jest.fn(async () => cached) });
      await expect(locate(port, opts())).resolves.toEqual({ fix: cached, source: "last_known" });
      expect(port.current).not.toHaveBeenCalled();
    });

    it("one that is recent but vague (a cell-tower fix) is used at once and still refined", async () => {
      const cached = lagos({ timestamp: NOW - 20_000, accuracy: 600 });
      const port = phone({ lastKnown: jest.fn(async () => cached) });
      const onQuickFix = jest.fn();
      const result = await locate(port, opts({ onQuickFix }));
      expect(onQuickFix).toHaveBeenCalledTimes(1);
      expect(port.current).toHaveBeenCalledWith("balanced");
      expect(result.source).toBe("balanced");
    });

    it("one vaguer than a kilometre is not used at all", async () => {
      const port = phone({ lastKnown: jest.fn(async () => lagos({ accuracy: 5000 })) });
      const onQuickFix = jest.fn();
      await locate(port, opts({ onQuickFix }));
      expect(onQuickFix).not.toHaveBeenCalled();
    });

    it("a cache that throws or holds nonsense is ignored, not an error", async () => {
      const onQuickFix = jest.fn();
      await locate(phone({ lastKnown: jest.fn(async () => { throw new Error("boom"); }) }), opts({ onQuickFix }));
      await locate(phone({ lastKnown: jest.fn(async () => lagos({ latitude: Number.NaN })) }), opts({ onQuickFix }));
      expect(onQuickFix).not.toHaveBeenCalled();
    });

    it("when the fresh reading then times out twice, the cached position stands (no error)", async () => {
      jest.useFakeTimers();
      const cached = lagos({ timestamp: NOW - 120_000, accuracy: 200 });
      const port = phone({ lastKnown: jest.fn(async () => cached), current: jest.fn(never) });
      const done = locate(port, opts());
      await jest.advanceTimersByTimeAsync(20_000);
      await expect(done).resolves.toEqual({ fix: cached, source: "last_known" });
    });
  });

  describe("fresh reading", () => {
    it("Balanced answers: that is the fix, Low is never asked", async () => {
      const port = phone();
      await expect(locate(port, opts())).resolves.toMatchObject({ source: "balanced" });
      expect(port.current).toHaveBeenCalledTimes(1);
    });

    it("Balanced is given 10 s, then Low is tried (10 s) and its answer is used", async () => {
      jest.useFakeTimers();
      const low = lagos({ accuracy: 900 });
      const current = jest.fn((accuracy: "balanced" | "low") => (accuracy === "balanced" ? never() : Promise.resolve(low)));
      const done = locate(phone({ current }), opts());
      await jest.advanceTimersByTimeAsync(9_999);
      expect(current).toHaveBeenCalledTimes(1); // still waiting on Balanced
      await jest.advanceTimersByTimeAsync(1);
      await expect(done).resolves.toEqual({ fix: low, source: "low" });
      expect(current.mock.calls.map((c) => c[0])).toEqual(["balanced", "low"]);
    });

    it("Balanced failing at once (a phone with no fused provider) goes straight to Low without waiting 10 s", async () => {
      const current = jest.fn(async (accuracy: "balanced" | "low") => {
        if (accuracy === "balanced") throw new Error("Location request failed due to unsatisfied device settings");
        return lagos({ accuracy: 700 });
      });
      await expect(locate(phone({ current }), opts())).resolves.toMatchObject({ source: "low" });
    });

    it("with no cache and both timing out it fails after 20 s, with a plain retry message (not Settings)", async () => {
      jest.useFakeTimers();
      const port = phone({ current: jest.fn(never) });
      const done = failure(locate(port, opts()));
      await jest.advanceTimersByTimeAsync(19_999);
      expect(port.current).toHaveBeenCalledTimes(2);
      await jest.advanceTimersByTimeAsync(1);
      const e = await done;
      expect(e).toMatchObject({ kind: "timeout", needsSettings: false, denied: false });
      expect(e?.message).toMatch(/try again/i);
    });

    it("the timeouts can be changed", async () => {
      jest.useFakeTimers();
      const port = phone({ current: jest.fn(never) });
      const done = failure(locate(port, opts({ balancedTimeoutMs: 1_000, lowTimeoutMs: 2_000 })));
      await jest.advanceTimersByTimeAsync(3_000);
      expect(await done).toMatchObject({ kind: "timeout" });
    });

    it("a reading with no usable numbers is a miss, not a fix", async () => {
      const current = jest.fn(async (accuracy: "balanced" | "low") => (accuracy === "balanced" ? lagos({ longitude: Number.NaN }) : lagos({ accuracy: 800 })));
      await expect(locate(phone({ current }), opts())).resolves.toMatchObject({ source: "low" });
    });
  });
});

describe("distanceMetres", () => {
  it("is zero for the same spot and about 111 km per degree of latitude", () => {
    expect(distanceMetres(lagos(), lagos())).toBe(0);
    expect(Math.round(distanceMetres({ latitude: 6, longitude: 3 }, { latitude: 7, longitude: 3 }) / 1000)).toBe(111);
  });
  it("tells a 10 m wobble from a real move", () => {
    expect(distanceMetres(lagos(), lagos({ latitude: 6.4474 + 0.00009 }))).toBeLessThan(30);
    expect(distanceMetres(lagos(), lagos({ latitude: 6.4474 + 0.001 }))).toBeGreaterThan(100);
  });
});
