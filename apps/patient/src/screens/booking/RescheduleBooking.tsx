import type { StackScreenProps } from "@react-navigation/stack";
import type React from "react";
import { useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";

import { isDefiniteRefusal, rescheduleCodeOutcome, rescheduleErrorMessage, rescheduleOutcome } from "@/src/api/bookingErrors";
import { messageForError } from "@/src/api/errors";
import Button from "@/src/components/ui/button";
import { Card, DetailRow, EmptyState } from "@/src/components/ui/card";
import DateTimeField from "@/src/components/ui/date-time-field";
import ErrorDialog from "@/src/components/ui/ErrorDialog";
import Icon from "@/src/components/ui/icon";
import Overlay from "@/src/components/ui/overlay";
import SuccessIllustration from "@/src/components/ui/success-illustration";
import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";
import { priceNote, reschedulesLeftText, type ReschedulePrice, type RescheduleResult } from "@/src/domain/booking";
import { formatDate, formatDateTime, formatNaira, formatTime } from "@/src/domain/format";
import { newRequestId } from "@/src/domain/requestId";
import { toLocalDate } from "@/src/domain/slots";
import { useRescheduleBooking, useRescheduleTerms } from "@/src/hooks/useBookings";
import type { ScreenParamLists } from "@/src/navigation/Navigations";
import { priceFromRescheduleError } from "@/src/services/booking.service";

type Props = StackScreenProps<ScreenParamLists, "RescheduleBooking">;

/**
 * Moves a paid visit to another time, free of charge. The server decides everything: `reschedule-terms` says whether it can be
 * done and gives the picker bounds and the price at the new time, which is shown BEFORE the person confirms; the confirm sends
 * that price back (`accepted_total_kobo`) so a change in between is `409 price_changed`, which is shown and asked again, never
 * applied silently. Every attempt carries a `request_id`, so a retry after a timeout or a double tap cannot use a second free
 * reschedule.
 */
const RescheduleBooking: React.FC<Props> = ({ navigation, route }) => {
  const { id } = route.params;
  const [pick, setPick] = useState({ date: "", time: "" });
  const newTime = pick.date && pick.time ? toLocalDate(pick.date, pick.time).toISOString() : null;
  const termsQuery = useRescheduleTerms(id, newTime);
  const reschedule = useRescheduleBooking(id);
  const [done, setDone] = useState<RescheduleResult | null>(null);
  const [dialog, setDialog] = useState<{ message: string; support: boolean } | null>(null);
  /** Said beside the picker (the time was refused). Cleared by the next pick. */
  const [pickError, setPickError] = useState<string | null>(null);
  /** The price a `price_changed` answer carried: what the person saw is out of date, so they are told before asking again. */
  const [changedPrice, setChangedPrice] = useState<ReschedulePrice | null>(null);
  /** The id of the attempt in progress: one per target time, kept across a network failure, replaced after a definite refusal. */
  const attempt = useRef<{ time: string; id: string } | null>(null);

  const terms = termsQuery.data;
  const current = terms !== undefined && !termsQuery.isPlaceholderData;
  const close = () => navigation.goBack();
  const toSupport = () => navigation.replace("Contact");
  const closeRow = (
    <Pressable accessibilityRole="button" accessibilityLabel="Close dialog" onPress={close} hitSlop={8} style={styles.close}>
      <Icon name="close-circle-outline" size={22} color={theme.colors.textLight} />
      <Text variant="small" color={theme.colors.textLight}>
        Close
      </Text>
    </Pressable>
  );

  if (done) {
    const note = priceNote(done.price);
    return (
      <Overlay align="center" onClose={close}>
        <ScrollView contentContainerStyle={styles.dialogBody} showsVerticalScrollIndicator={false}>
          <View style={styles.art}>
            <View style={styles.success}>
              <SuccessIllustration />
            </View>
          </View>
          <Text variant="h3" weight="bold" center color={theme.colors.successTitle}>
            Visit rescheduled
          </Text>
          <Card tone="tint">
            <DetailRow label="New date" value={formatDate(done.scheduledAt)} />
            <DetailRow label="New time" value={formatTime(done.scheduledAt)} />
            <Text weight="bold">We are finding a caregiver for the new time</Text>
            <Text variant="small" color={theme.colors.textLight}>
              {done.dispatchState === "unmatched"
                ? "No caregiver has accepted yet. Our team will match one for you."
                : "If nobody accepts, our team will match a caregiver for you. You will see the caregiver and your visit code here once one is assigned."}
            </Text>
            {done.caregiverReleased ? <Text variant="small">Your previous caregiver has been released and told.</Text> : null}
            {note.detail ? <Text variant="small">{note.detail}</Text> : null}
            <Text variant="small" color={theme.colors.textLight}>
              {reschedulesLeftText(done.reschedulesLeft)}
            </Text>
          </Card>
          <Button title="Back to Bookings" onPress={close} />
        </ScrollView>
      </Overlay>
    );
  }

  if (!terms) {
    return (
      <Overlay align="center" onClose={close}>
        {closeRow}
        {termsQuery.isError ? (
          <Card tone="warm">
            <Text accessibilityRole="alert">{messageForError(termsQuery.error)}</Text>
            <Button small variant="outline" title="Try again" onPress={() => void termsQuery.refetch()} />
          </Card>
        ) : (
          <Text color={theme.colors.textLight}>Checking your options…</Text>
        )}
      </Overlay>
    );
  }

  if (!terms.canReschedule) {
    const support = rescheduleCodeOutcome(terms.reason) === "support";
    return (
      <Overlay align="center" onClose={close}>
        {closeRow}
        <EmptyState title="This visit can't be rescheduled in the app" />
        <Text center>{terms.message ?? "This booking can't be rescheduled in the app. Please contact support."}</Text>
        {support || terms.message === null ? <Button title="Contact support" onPress={toSupport} /> : null}
        <Button title="Back" variant="outline" onPress={close} />
      </Overlay>
    );
  }

  const price = terms.price;
  const timeRefused = current && terms.newTimeOk === false;
  const ready = current && terms.newTimeOk === true && price !== null && newTime !== null && !reschedule.isPending;

  const confirm = () => {
    if (!ready || !price || !newTime) return;
    if (attempt.current?.time !== newTime) attempt.current = { time: newTime, id: newRequestId() };
    reschedule.mutate(
      { newTime, requestId: attempt.current.id, acceptedTotalKobo: price.newAmountKobo },
      {
        onSuccess: (result) => setDone(result),
        onError: (e) => {
          if (isDefiniteRefusal(e)) attempt.current = null;
          const outcome = rescheduleOutcome(e);
          if (outcome === "pick_again") {
            setPickError(rescheduleErrorMessage(e));
            return;
          }
          if (outcome === "price_changed") {
            setChangedPrice(priceFromRescheduleError(e));
            void termsQuery.refetch();
            return;
          }
          setDialog({ message: rescheduleErrorMessage(e), support: outcome === "support" });
        },
      },
    );
  };

  const note = price ? priceNote(price) : null;
  return (
    <Overlay align="center" onClose={close}>
      <ScrollView contentContainerStyle={styles.dialogBody} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {closeRow}
        <Text variant="h3" weight="bold" center color={theme.colors.primary}>
          Reschedule your visit
        </Text>
        <Text variant="small" color={theme.colors.textLight} center>
          Moving a paid visit to another time costs nothing.
        </Text>
        <Card tone="tint">
          <DetailRow label="Current time" value={formatDateTime(terms.currentScheduledAt)} />
          <DetailRow label="Free reschedules" value={reschedulesLeftText(terms.reschedulesLeft)} />
        </Card>
        <DateTimeField
          label="Choose a new date and time"
          required
          date={pick.date}
          time={pick.time}
          window={{ after: new Date(terms.earliestNewTime), until: new Date(terms.latestNewTime) }}
          onChange={(next) => {
            setPick(next);
            setPickError(null);
            setChangedPrice(null);
          }}
          error={pickError ?? (timeRefused ? (terms.newTimeMessage ?? "That time can't be used. Please choose another.") : undefined)}
        />
        <Text variant="small" color={theme.colors.textLight}>
          {`The new time must be more than ${terms.freeHours} hours from now and no later than ${formatDate(terms.latestNewTime)}.`}
        </Text>
        {changedPrice ? (
          <Card tone="warm">
            <Text weight="bold" accessibilityRole="alert">
              The price has changed
            </Text>
            <Text variant="small">Nothing was moved. Please check the new price below, then confirm again.</Text>
          </Card>
        ) : null}
        {current && terms.newTimeOk === true && price && note ? (
          <Card tone={price.handling === "credit_due" ? "warm" : "tint"}>
            <Text weight="bold">{note.headline}</Text>
            <DetailRow label="You paid" value={formatNaira(price.paidAmount)} />
            <DetailRow label="Price at the new time" value={formatNaira(price.newAmount)} />
            {note.detail ? <Text variant="small">{note.detail}</Text> : null}
          </Card>
        ) : null}
        <Card>
          <Text weight="bold">What happens next</Text>
          <Text variant="small">
            {terms.caregiverAssigned
              ? "Your caregiver will be released and told. We will find a caregiver for the new time: it may be someone different, with a new visit code."
              : "We will look for a caregiver for the new time."}
          </Text>
          <Text variant="small" color={theme.colors.textLight}>
            If nobody accepts, our team will match one for you. This uses one of your free reschedules, and any cancellation fee counts from the new time.
          </Text>
        </Card>
        <ErrorDialog visible={dialog !== null} title="Could not reschedule" message={dialog?.message ?? ""} onClose={() => setDialog(null)} />
        {dialog?.support ? <Button title="Contact support" variant="outline" onPress={toSupport} /> : null}
      </ScrollView>
      {/* Outside the scroll area, as on the visit-day sheet: the buttons must not sit cut off below the fold, and the labels are short enough to fit side by side. */}
      <View style={styles.buttons}>
        <Button title="Keep time" variant="outline" onPress={close} disabled={reschedule.isPending} style={styles.button} />
        <Button title="Confirm move" loading={reschedule.isPending} disabled={!ready} onPress={confirm} style={styles.button} />
      </View>
    </Overlay>
  );
};

const styles = StyleSheet.create({
  close: { flexDirection: "row", alignItems: "center", gap: theme.spacing.sm, alignSelf: "flex-start" },
  dialogBody: { gap: theme.spacing.md, paddingBottom: theme.spacing.md },
  art: { alignItems: "center", justifyContent: "center", height: 96 },
  success: { transform: [{ scale: 0.5 }] },
  buttons: { flexDirection: "row", gap: theme.spacing.sm },
  button: { flex: 1, paddingHorizontal: theme.spacing.sm },
});

export default RescheduleBooking;
