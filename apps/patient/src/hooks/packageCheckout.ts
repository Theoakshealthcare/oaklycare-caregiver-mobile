import { create } from "zustand";

import { newIdempotencyKey, startDateChoices, type CheckoutForm } from "@/src/domain/packageOrders";
import type { BookingDraft } from "@/src/domain/booking";

/** The checkout's own fields; the location ones are what `VisitLocationCard` reads and writes. */
export interface CheckoutState extends CheckoutForm {
  locationSource: BookingDraft["locationSource"];
  locationLabel: string | null;
  locationKey: string;
  /** One per checkout screen; kept for every retry of this checkout. */
  idempotencyKey: string;
}

const fresh = (): CheckoutState => ({
  state: "",
  city: "",
  address: "",
  latitude: null,
  longitude: null,
  locationSource: null,
  locationLabel: null,
  locationKey: "",
  startsOn: startDateChoices()[0].value,
  channel: undefined,
  picks: {},
  idempotencyKey: newIdempotencyKey(),
});

interface CheckoutStore {
  form: CheckoutState;
  patch: (fields: Partial<CheckoutState>) => void;
  /** A new checkout: empty form and a NEW idempotency key. */
  reset: () => void;
  /** A different cart needs a different key (the same key with another request is refused). */
  rekey: () => void;
}

/** In memory only; reset when the plans screen starts a checkout. */
export const usePackageCheckout = create<CheckoutStore>((set) => ({
  form: fresh(),
  patch: (fields) => set((s) => ({ form: { ...s.form, ...fields } })),
  reset: () => set({ form: fresh() }),
  rekey: () => set((s) => ({ form: { ...s.form, idempotencyKey: newIdempotencyKey() } })),
}));
