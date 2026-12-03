import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import React from "react";

import { ApiError } from "../src/api/errors";
import { session } from "../src/auth";
import {
  canChangeLevel,
  choosableTiers,
  confirmCopy,
  draftProblem,
  parseClientResult,
  parseClinicianState,
  refusalMessage,
} from "../src/fallguard/reviewModel";
import FallGuardReview from "../src/screens/booking/FallGuardReview";
import { fallguardReviewService } from "../src/services/fallguardReview.service";
import { fgCapture } from "../test-utils/fallguardCaptures";

jest.mock("@react-navigation/native", () => ({
  ...jest.requireActual("@react-navigation/native"),
  useNavigation: () => ({ canGoBack: () => true, goBack: jest.fn() }),
  useNavigationState: (select: (state: { index: number }) => unknown) => select({ index: 1 }),
  useFocusEffect: jest.fn(),
}));

const PATIENT = "33333333-3333-4333-8333-333333333333";
const refusal = (status: number, code: string) => new ApiError(status, { detail: { code, message: "server words" } }, "refused");

describe("the review model (captured bodies)", () => {
  it("reads who may review, and why not", () => {
    expect(parseClinicianState(fgCapture("a-me-trained").body)).toMatchObject({ eligible: true, message: null });
    const no = parseClinicianState(fgCapture("a-me-not-trained").body);
    expect(no.eligible).toBe(false);
    expect(no.message).toMatch(/FallGuard training/);
  });

  it("reads a result, its floor and the reasons; offers only levels at or above the floor and not the one shown", () => {
    const r = parseClientResult(fgCapture("a-latest").body);
    expect(r).toMatchObject({ canOverride: true, originalTier: "LOW", shownTier: "LOW", lowestAllowedTier: "LOW", noteMax: 500 });
    expect(r.reasons).toHaveLength(7);
    expect(choosableTiers(r)).toEqual(["INTERMEDIATE", "HIGH"]);
    expect(canChangeLevel(r)).toBe(true);
    const atFloor = { ...r, originalTier: "HIGH" as const, shownTier: "HIGH" as const, lowestAllowedTier: "HIGH" as const };
    expect(choosableTiers(atFloor)).toEqual([]);
    expect(canChangeLevel(atFloor)).toBe(false);
    expect(choosableTiers({ ...r, shownTier: "HIGH", lowestAllowedTier: "INTERMEDIATE" })).toEqual(["INTERMEDIATE"]);
  });

  it("reads the earlier reviews with their notes, newest first", () => {
    const r = parseClientResult(fgCapture("a-latest-after").body);
    expect(r.shownTier).toBe("INTERMEDIATE");
    expect(r.reviews.map((x) => [x.tier, x.previousTier, x.current])).toEqual([["INTERMEDIATE", "HIGH", true], ["HIGH", "LOW", false]]);
    expect(r.reviews[0].note).toBeTruthy();
  });

  it("reads the server's score for the clinician, and null when the result carries none (SP-07)", () => {
    // the field is new in backend fix/sim-pass-decisions-backend; this capture predates it, so it is added here by hand
    expect(parseClientResult({ ...fgCapture("a-latest").body, score: 4 }).score).toBe(4);
    expect(parseClientResult(fgCapture("a-latest").body).score).toBeNull();
    expect(parseClientResult({ ...fgCapture("a-latest").body, score: null }).score).toBeNull();
  });

  it("never guesses a tier", () => {
    const body = fgCapture("a-latest").body;
    body.shown_tier = "SEVERE";
    expect(() => parseClientResult(body)).toThrow();
  });

  it("says in plain words what is wrong with a draft, and counts the note after trimming", () => {
    expect(draftProblem({ tier: null, reasonCode: null, note: "" }, 500)).toBe("Choose the new risk level.");
    expect(draftProblem({ tier: "HIGH", reasonCode: null, note: "x" }, 500)).toBe("Choose a reason.");
    expect(draftProblem({ tier: "HIGH", reasonCode: "OTHER", note: "   " }, 500)).toBe("Write a short note saying why.");
    expect(draftProblem({ tier: "HIGH", reasonCode: "OTHER", note: "y".repeat(501) }, 500)).toMatch(/at most 500/);
    expect(draftProblem({ tier: "HIGH", reasonCode: "OTHER", note: "  " + "y".repeat(500) + "  " }, 500)).toBeNull();
  });

  it("maps each refusal the server sends to plain wording, from the captured codes", () => {
    for (const name of ["a-latest-no-visit", "a-latest-no-sharing", "a-override-below-gate", "a-override-not-latest"]) {
      const c = fgCapture(name);
      expect(refusalMessage(new ApiError(c.status, c.body, "x"))).toBeTruthy();
    }
    expect(refusalMessage(new ApiError(500, { detail: "boom" }, "x"))).toBeNull();
  });

  it("the confirmation says who, from what to what, that the client is told, and that they cannot see the note", () => {
    const c = confirmCopy("Ada", "LOW", "HIGH");
    expect(c.body).toBe("You are changing Ada's FallGuard result from low risk to high risk.");
    expect(c.notice).toMatch(/will be told/);
    expect(c.notice).toMatch(/not your note/);
  });
});

async function renderReview() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const props = { route: { params: { patientId: PATIENT, patientName: "Ada" } }, navigation: { goBack: jest.fn() } };
  const view = await render(
    <QueryClientProvider client={client}>
      <FallGuardReview {...(props as unknown as React.ComponentProps<typeof FallGuardReview>)} />
    </QueryClientProvider>,
  );
  return { client, view };
}

let latest: jest.SpyInstance;
beforeEach(async () => {
  await session.signIn({ accessToken: "access", refreshToken: "refresh" });
  latest = jest.spyOn(fallguardReviewService, "latest").mockImplementation(async () => parseClientResult(fgCapture("a-latest").body));
});
afterEach(async () => {
  jest.restoreAllMocks();
  await session.signOut();
});

describe("the FallGuard review screen", () => {
  it("shows the client's result and, to a clinician who may change it, a button", async () => {
    await renderReview();
    expect(await screen.findByTestId("fallguard-tier")).toHaveTextContent("Low risk");
    expect(screen.queryByTestId("fallguard-score")).toBeNull(); // this capture carries no score: nothing is made up
    expect(screen.getByText("Change the risk level")).toBeTruthy();
    expect(latest).toHaveBeenCalledWith(PATIENT);
  });

  it("explains a refusal in plain words instead of showing an error page", async () => {
    latest.mockRejectedValue(refusal(404, "fallguard_patient_not_available"));
    await renderReview();
    expect(await screen.findByText("You cannot open this result")).toBeTruthy();
    expect(screen.getByText(/visit booked with in the next two days/)).toBeTruthy();
    latest.mockRejectedValue(refusal(403, "fallguard_consent_required"));
  });

  it("drops a result from view when a later refresh is refused", async () => {
    const { client } = await renderReview();
    expect(await screen.findByTestId("fallguard-tier")).toBeTruthy();
    latest.mockRejectedValue(refusal(403, "fallguard_consent_required"));
    await act(async () => {
      await client.invalidateQueries();
    });
    expect(await screen.findByText("You cannot open this result")).toBeTruthy();
    expect(screen.queryByTestId("fallguard-tier")).toBeNull();
    expect(screen.queryByText("Change the risk level")).toBeNull();
  });

  it("does not offer a change at the safety floor", async () => {
    latest.mockImplementation(async () => {
      const body = fgCapture("a-latest").body;
      Object.assign(body, { original_tier: "HIGH", shown_tier: "HIGH", gate_tier: "HIGH", lowest_allowed_tier: "HIGH" });
      return parseClientResult(body);
    });
    await renderReview();
    expect(await screen.findByTestId("review-nothing-to-change")).toHaveTextContent(/highest level/);
    expect(screen.queryByText("Change the risk level")).toBeNull();
  });

  it("asks for a level, a reason and a note, confirms in plain words, then sends once with a key", async () => {
    const send = jest.spyOn(fallguardReviewService, "review").mockResolvedValue({} as never);
    await renderReview();
    await fireEvent.press(await screen.findByText("Change the risk level"));
    expect(await screen.findByTestId("tier-HIGH")).toBeTruthy();
    expect(screen.queryByTestId("tier-LOW")).toBeNull(); // the level already shown is not offered
    await fireEvent.press(screen.getByText("Review"));
    expect(await screen.findByTestId("review-error")).toHaveTextContent("Choose the new risk level.");
    await fireEvent.press(screen.getByTestId("tier-HIGH"));
    await fireEvent.press(screen.getByTestId("reason-RECENT_FALL_NOT_CAPTURED"));
    await fireEvent.changeText(screen.getByTestId("review-note"), "  Fell on Sunday, daughter confirms.  ");
    await fireEvent.press(screen.getByText("Review"));
    expect(await screen.findByText("Change this risk level?")).toBeTruthy();
    expect(screen.getByText(/from low risk to high risk/)).toBeTruthy();
    expect(send).not.toHaveBeenCalled(); // nothing is sent before the confirmation
    await fireEvent.press(screen.getByText("Yes, review"));
    await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    const [assessmentId, body, key] = send.mock.calls[0];
    expect(assessmentId).toBe(fgCapture("a-latest").body.assessment_id);
    expect(body).toEqual({ newTier: "HIGH", reasonCode: "RECENT_FALL_NOT_CAPTURED", note: "Fell on Sunday, daughter confirms." });
    expect(key).toMatch(/^review-.{8,}/);
    expect(await screen.findByTestId("review-done")).toBeTruthy();
  });

  it("shows the server's refusal in plain words and keeps what was typed", async () => {
    jest.spyOn(fallguardReviewService, "review").mockRejectedValue(refusal(409, "fallguard_not_latest"));
    await renderReview();
    await fireEvent.press(await screen.findByText("Change the risk level"));
    await fireEvent.press(await screen.findByTestId("tier-HIGH"));
    await fireEvent.press(screen.getByTestId("reason-OTHER"));
    await fireEvent.changeText(screen.getByTestId("review-note"), "A note.");
    await fireEvent.press(screen.getByText("Review"));
    await fireEvent.press(await screen.findByText("Yes, review"));
    expect(await screen.findByTestId("review-error")).toHaveTextContent("This client has a newer result. Go back and open it again.");
    expect(screen.getByTestId("review-note").props.value).toBe("A note.");
  });
});
