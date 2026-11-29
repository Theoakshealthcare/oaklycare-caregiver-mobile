# SOP: booking location (GPS) no longer lags or fails silently

| | |
|---|---|
| **What shipped** | The "Use my current location" / "Update my location" button on the booking form (step 2, `VisitLocationCard`) reads the phone's position in a better order: last known position at once, a fresh Balanced read (10 s), a Low-accuracy fallback (10 s), with a "Getting your location…" state and a different plain message for each failure. The data sent to the backend is unchanged (`patient_latitude`, `patient_longitude`). Branch `feature/patient-vitals-readonly-gps`. |
| **Why** | Owner feedback from the Android phone test: "The real time location gps is not functional and lags behind so much." The screen showed "Location saved ... We could not read your location. Please try again. [Update my location]". |
| **Verified** | Unit-tested with the location module mocked: `locationFix.test.ts` (21: permission, services off, last known vs fresh, both timeouts with fake timers, fallbacks), `visitLocationCard.test.tsx` (10, the card's states), and the existing `bookingFlows` location tests (mock updated). `tsc` and ESLint clean. **Real GPS cannot be tested in Jest or the simulator: DEVICE CHECK NEEDED** (steps below). |

## Diagnosis (from the code)

1. **One slow request, no fallback.** `getCurrentPositionAsync({accuracy: Balanced})` raced a 20 s timer. A cold fix indoors, or a phone whose fused provider is slow, often needs longer; nothing cheaper was tried.
2. **The phone's last known position was never used**, so even a phone that knew where it was made the person wait for a fresh fix.
3. **Every failure looked the same.** One `catch` turned permission refused, location services off, a timeout and an exception into "We could not read your location", with no way to fix it (no Settings link) and no sign whether to wait or retry.
4. **The permission was requested on every tap** without first reading the current status, and the reason was only in the OS prompt text.
5. **The failure contradicted the card.** When a position was already saved (from "Find this address" or an earlier tap), a failed "Update my location" showed "Location saved" and "We could not read your location" together, with no sentence saying which one is used. (Not a re-render problem: the read only runs on a tap.)
6. The timed-out request was not cancelled and its answer could still arrive later; the reverse geocoder had no timeout either (a phone with no geocoder service could leave the card spinning).

## How

| Piece | What |
|---|---|
| `src/domain/locationFix.ts` (new, pure) | `locate(port, options)` and `LocationError` with a `kind`: `permission`, `blocked`, `services_off`, `timeout`. Order: permission (asked only when undecided; "Don't ask again" goes to Settings without asking) → services on → last known position within 5 min and 1 km accuracy is handed over **at once** via `onQuickFix` → fresh Balanced 10 s → Low 10 s. A cached fix younger than 60 s and within 100 m is final. If a cached fix was handed over, a failed refinement is not an error. Also `distanceMetres`. |
| `src/services/location.ts` | `expoPort` (expo-location behind the port), `locateDevice`, `openLocationSettings` (Android location settings, otherwise the app's settings), `addressOf` now gives up after 5 s. `getCurrentCoordinates` is gone. |
| `src/components/booking/VisitLocationCard.tsx` | "Getting your location…" while waiting; "Location saved" only when coordinates exist; the cached position is saved at once with "Making it more exact…" and replaced when the fresh read differs by more than 30 m; a failure shows its own sentence, "Try again", and "Open settings" when Settings can fix it; "Find this address" is never disabled by a GPS wait (it takes over, and a late GPS answer is dropped); the reason ("we use your location only once, to find caregivers near the visit address") is on the card before the OS prompt. |

## Decisions

- **Last known first.** A position a few minutes old is plenty to match caregivers in an area; the refinement follows in the background.
- **Balanced, then Low, not High.** High accuracy turns on the GPS chip and is the slowest indoors; Low (network and cell) answers indoors.
- **Continue is not blocked by the GPS wait.** The step still needs coordinates, because the booking API requires `patient_latitude` and `patient_longitude`; "Find this address" (the phone's geocoder, no GPS) produces them without a satellite fix, and stays available while GPS is working. A booking with only a typed address would need a backend change (not done).
- No background location, no continuous watching (privacy and battery): one read per tap.

## Device check needed (owner, after the next Android build; builds are blocked until Tue 2026-12-01)

1. Install the new patient build. Open the app, sign in, tap **Start Booking**, fill step 1, tap **Save & Continue** to reach "Where do you need Care ?".
2. Fill State, City, House Address. Under "Visit location" read the sentence: it now says we use your location only once.
3. **First run, location allowed:** tap **Use my current location**. Android asks for permission: choose "While using the app" (or "Only this time"). Expect "Getting your location…" for at most about 20 seconds, then **Location saved** with the address, "Taken from your phone". Note how long it took and whether the address matches where you are.
4. **Quick path:** straight away tap **Update my location**. It should save in a second or two (last known position), possibly showing "Making it more exact…" briefly.
5. **Indoors, deep inside a building:** repeat with the phone away from windows. It should still give a location (Low accuracy) or, after about 20 s, show "We could not get a location fix…" with **Try again**. While it waits, tap **Find this address**: it must still work and win.
6. **Permission refused:** phone Settings → Apps → Oakly → Permissions → Location → Don't allow. Back in the app tap **Use my current location**: expect "Location is switched off for Oakly…" and an **Open settings** button that opens the app's settings. Allow it again.
7. **Location switched off:** pull down the quick settings and turn Location off. Tap the button: expect "Your phone's location is switched off…" with **Open settings** (opens Location settings). Switch it back on and tap **Try again**.
8. Tap **Save & Continue** after any saved location and finish to the summary to check the booking still shows the right area.
9. Tell the team the time taken in steps 3, 4 and 5 and any message that looked wrong (a screenshot helps).

## Roll back

Revert the PR. No backend change and no migration.

## Follow-ups

- Device check above (nothing here proves the fused provider behaves on the owner's phone model).
- If real phones still time out often, try `expo-location`'s `enableNetworkProviderAsync` on Android or lengthen the Balanced timeout from the logs.
- A typed address alone (no coordinates) still cannot pass step 2: needs a backend path that geocodes a typed address.
