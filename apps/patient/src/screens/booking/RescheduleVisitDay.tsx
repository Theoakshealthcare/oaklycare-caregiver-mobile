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
import { reschedulesLeftText, type ReschedulePrice, type VisitDayRescheduleResult } from "@/src/domain/booking";
import { formatDate, formatDateTime, formatNaira, formatTime } from "@/src/domain/format";
import { newRequestId } from "@/src/domain/requestId";
import { toLocalDate } from "@/src/domain/slots";
import { useBooking, useRescheduleVisitDay, useVisitDayTerms } from "@/src/hooks/useBookings";
import type { ScreenParamLists } from "@/src/navigation/Navigations";
import { priceFromRescheduleError } from "@/src/services/booking.service";

type Props = StackScreenProps<ScreenParamLists, "RescheduleVisitDay">;

/**
 * Moves ONE visit of a recurring booking to another time, free of charge. Only that visit moves: the others, the caregiver and the
 * price stay (the price card says so). The server decides everything: the terms give the picker bounds (already inside the
 * booking's dates) and whether that time works; whether the caregiver can make it is only answered when the person confirms, and
 * is shown beside the picker. Every attempt carries a `request_id`, so a retry after a timeout or a double tap cannot use a second
 * free reschedule of this visit.
 */
const RescheduleVisitDay: React.FC<Props> = ({ navigation, route }) => {
  const { id, dayId } = route.params;
  const [pick, setPick] = useState({ date: "", time: "" });
  const newTime = pick.date && pick.time ? toLocalDate(pick.date, pick.time).toISOString() : null;
  const termsQuery = useVisitDayTerms(id, dayId, newTime);
  const reschedule = useRescheduleVisitDay(id, dayId);
  /** A care-package visit has no price of its own (its money is on the package order), so the sheet names no amount (SP2-03). */
  const booking = useBooking(id).data;
  const inPackage = booking?.inPackage === true;
  const [done, setDone] = useState<VisitDayRescheduleResult | null>(null);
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
  const toDays = () => navigation.replace("VisitDays", { id });
  const closeRow = (
    <Pressable accessibilityRole="button" accessibilityLabel="Close dialog" onPress={close} hitSlop={8} style={styles.close}>
      <Icon name="close-circle-outline" size={22} color={theme.colors.textLight} />
      <Text variant="small" color={theme.colors.textLight}>
        Close
      </Text>
    </Pressable>
  );

  if (done) {
    return (
      <Overlay align="center" onClose={toDays}>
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
            <DetailRow label="New date" value={formatDate(done.day.startsAt)} />
            <DetailRow label="New time" value={formatTime(done.day.startsAt)} />
            <Text weight="bold">Only this visit moved</Text>
            <Text variant="small" color={theme.colors.textLight}>
              Your caregiver stays on this booking and has been told about the new time. Your other visits and what you paid are unchanged.
            </Text>
            <Text variant="small" color={theme.colors.textLight}>
              {reschedulesLeftText(done.reschedulesLeft)}
            </Text>
          </Card>
          <Button title="Back to visit days" onPress={toDays} />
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
        <Text center>{terms.message ?? "This visit can't be rescheduled in the app. Please contact support."}</Text>
        {support || terms.message === null ? <Button title="Contact support" onPress={toSupport} /> : null}
        <Button title="Back to visit days" variant="outline" onPress={toDays} />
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
          if (outcome === "closed") void termsQuery.refetch();
          setDialog({ message: rescheduleErrorMessage(e), support: outcome === "support" });
        },
      },
    );
  };

  return (
    <Overlay align="center" onClose={close}>
      <ScrollView contentContainerStyle={styles.dialogBody} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {closeRow}
        <Text variant="h3" weight="bold" center color={theme.colors.primary}>
          Reschedule this visit
        </Text>
        <Text variant="small" color={theme.colors.textLight} center>
          Only this visit moves. Your other visits stay as they are. It costs nothing.
        </Text>
        <Card tone="tint">
          <DetailRow label="Current time" value={formatDateTime(terms.day.startsAt)} />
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
          {`The new time must be more than ${terms.freeHours} hours from now, no later than ${formatDate(terms.latestNewTime)}, and on a day when this booking has no other visit.`}
        </Text>
        {changedPrice ? (
          <Card tone="warm">
            <Text weight="bold" accessibilityRole="alert">
              The price has changed
            </Text>
            <Text variant="small">Nothing was moved. Please check the new price below, then confirm again.</Text>
          </Card>
        ) : null}
        {current && terms.newTimeOk === true && price ? (
          inPackage ? (
            <Card tone="tint">
              <Text weight="bold">Included in your package</Text>
              <Text variant="small">Moving it costs nothing extra.</Text>
            </Card>
          ) : (
            <Card tone="tint">
              <Text weight="bold">Your price stays the same</Text>
              {booking ? <DetailRow label="You paid for this booking" value={formatNaira(price.paidAmount)} /> : null}
              <Text variant="small">Moving a visit never changes what you paid.</Text>
            </Card>
          )
        ) : null}
        <Card>
          <Text weight="bold">What happens next</Text>
          <Text variant="small">Your caregiver stays on this booking and is told. We check when you confirm that they can make the new time.</Text>
        </Card>
        <ErrorDialog visible={dialog !== null} title="Could not reschedule" message={dialog?.message ?? ""} onClose={() => setDialog(null)} />
        {dialog?.support ? <Button title="Contact support" variant="outline" onPress={toSupport} /> : null}
      </ScrollView>
      {/* Outside the scroll area: on a small phone the buttons must not sit below the fold. */}
      <View style={styles.buttons}>
        <Button title="Keep time" variant="outline" onPress={toDays} disabled={reschedule.isPending} style={styles.button} />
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

export default RescheduleVisitDay;
