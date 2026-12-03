import { render, screen } from "@testing-library/react-native";
import React from "react";

import { AppointmentCard } from "../src/components/home/HomeBlocks";
import { toVisitView } from "../src/home/homeModel";

/** A series visit in progress on its second of six days (placeholder data, shape of `GET /caregiver/home` today_visits). */
const visit = toVisitView({
  id: "b-1", booking_code: "X", service_type: "caregiver", status: "in_progress", dispatch_state: "matched",
  scheduled_date: "2030-01-03T08:00:00", scheduled_end_date: "2030-01-03T09:30:00", duration_minutes: 90, duration_hours: 1.5,
  patient_name: "Placeholder Patient", patient_address: "1 Test Close", patient_city: "Lagos", patient_state: "Lagos",
  recurrence: null,
  visit_day: {
    day_index: 2, day_date: "2030-01-03", starts_at: "2030-01-03T08:00:00", ends_at: "2030-01-03T09:30:00", status: "in_progress",
    days_total: 6, days_completed: 1, days_missed: 0, days_cancelled: 0, days_remaining: 5,
  },
} as never);

describe("the home appointment card on a 375 pt phone (L-3)", () => {
  it("joins \"Day 2 of 6\" with non-breaking spaces, so the 6 can never wrap onto a line of its own", async () => {
    await render(<AppointmentCard visit={visit} showClock onOpen={jest.fn()} onClockIn={jest.fn()} onClockOut={jest.fn()} />);
    const line = screen.getByText(/^In progress • Day/);
    expect(line.props.children).toBe("In progress • Day 2 of 6");
  });
});
