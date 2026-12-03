import React from "react";
import { act, renderHook } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { queryKeys } from "../src/api/keys";
import { useBookingAction } from "../src/hooks/queries";

const mockAct = jest.fn();
jest.mock("../src/services/booking.service", () => ({
  bookingService: { act: (...args: unknown[]) => mockAct(...args) },
}));

describe("useBookingAction", () => {
  it("refetches Notifications after an offer is declined, so the row says \"You declined\" (CG-AD)", async () => {
    mockAct.mockResolvedValue({});
    const client = new QueryClient();
    const spy = jest.spyOn(client, "invalidateQueries");
    const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const { result } = await renderHook(() => useBookingAction(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({ bookingId: "b1", action: "decline" });
    });

    const keys = spy.mock.calls.map(([filters]) => (filters as { queryKey: readonly unknown[] }).queryKey);
    expect(keys).toContainEqual(queryKeys.notifications);
    expect(keys).toContainEqual(queryKeys.home);
  });
});
