"use client";

import { useQueryClient } from "@tanstack/react-query";
import * as React from "react";

import { CandidatePicker } from "@/components/booking-actions";
import { ConfirmActionDialog } from "@/components/confirm-action-dialog";
import { assignBooking } from "@/lib/bookings";
import { invalidatePackages } from "@/lib/packages";

/**
 * Put a caregiver on one package slot by hand. A slot is a child booking, so this is the ordinary booking assign: the
 * backend refuses a caregiver without the slot's skill (carer slot: `caregiver`, nurse slot: `nurse`) and one who already
 * holds another slot of the same order that month. The visit is OFFERED to the chosen caregiver, who still has to accept.
 */
export function SlotAssignDialog({
  bookingId,
  slotLabel,
  onClose,
  onDone,
}: {
  bookingId: string;
  slotLabel: string;
  onClose: () => void;
  onDone: (notice: string) => void;
}) {
  const queryClient = useQueryClient();
  const [picked, setPicked] = React.useState<string | null>(null);
  const [name, setName] = React.useState("");
  return (
    <ConfirmActionDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={`Assign a caregiver to ${slotLabel}?`}
      sideEffects="The caregiver gets an offer for the whole month of visits and must accept it in the app. Only caregivers with the right skill who are not already on this order are listed. The slot stays open until they accept."
      confirmLabel="Offer to caregiver"
      reasonLabel="Why are you assigning by hand?"
      extraValid={Boolean(picked)}
      onConfirm={async (reason) => {
        const id = picked;
        if (!id) return;
        try {
          await assignBooking(bookingId, { caregiver_id: id, reason, force: false });
        } catch (err) {
          void invalidatePackages(queryClient);
          throw err;
        }
        await invalidatePackages(queryClient);
        onDone(`Offered ${slotLabel} to ${name}. Waiting for them to accept.`);
      }}
    >
      <CandidatePicker
        bookingId={bookingId}
        selected={picked}
        onSelect={(id, n) => {
          setPicked(id);
          setName(n);
        }}
      />
    </ConfirmActionDialog>
  );
}
