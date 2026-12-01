import type { StackScreenProps } from "@react-navigation/stack";
import type React from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";

import { rescheduleCodeOutcome } from "@/src/api/bookingErrors";
import { messageForError } from "@/src/api/errors";
import Button from "@/src/components/ui/button";
import { Card, Chip, EmptyState } from "@/src/components/ui/card";
import Icon from "@/src/components/ui/icon";
import Overlay from "@/src/components/ui/overlay";
import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";
import { reschedulesLeftText, visitDayStatusLabel, type VisitDay } from "@/src/domain/booking";
import { formatDate, formatTime } from "@/src/domain/format";
import { useVisitDays } from "@/src/hooks/useBookings";
import type { ScreenParamLists } from "@/src/navigation/Navigations";

type Props = StackScreenProps<ScreenParamLists, "VisitDays">;

/**
 * The visits of a recurring booking, one card each, with "Reschedule this visit" where the server allows it. Only ONE visit moves
 * at a time and nothing else about the booking changes; the whole booking can't be moved or cancelled in the app (support does
 * that). The server decides per visit (`can_reschedule`, `reason`); when it says no on a visit that is still to come, the card
 * says why and, where support is the answer, offers Contact support.
 */
const VisitDays: React.FC<Props> = ({ navigation, route }) => {
  const { id } = route.params;
  const { data, isLoading, isError, error, refetch } = useVisitDays(id);
  const close = () => navigation.goBack();
  const header = (
    <Pressable accessibilityRole="button" accessibilityLabel="Close sheet" onPress={close} style={styles.close} hitSlop={8}>
      <Icon name="close-circle-outline" size={22} color={theme.colors.textLight} />
      <Text variant="small" color={theme.colors.textLight}>
        Close
      </Text>
    </Pressable>
  );

  return (
    <Overlay align="bottom" onClose={close}>
      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        {header}
        <Text variant="h3" weight="bold" center>
          Visit days
        </Text>
        <Text variant="small" color={theme.colors.textLight} center>
          Only the visit you choose moves. Your other visits stay as they are.
        </Text>
        {isLoading ? (
          <Text color={theme.colors.textLight}>Loading…</Text>
        ) : isError || !data ? (
          <Card tone="warm">
            <Text accessibilityRole="alert">{messageForError(error)}</Text>
            <Button small variant="outline" title="Try again" onPress={() => void refetch()} />
          </Card>
        ) : data.days.length === 0 ? (
          <EmptyState title="No visits to show" />
        ) : (
          data.days.map((day) => (
            <DayCard
              key={day.id}
              day={day}
              onReschedule={() => navigation.replace("RescheduleVisitDay", { id, dayId: day.id })}
              onSupport={() => navigation.replace("Contact")}
            />
          ))
        )}
      </ScrollView>
    </Overlay>
  );
};

const DayCard: React.FC<{ day: VisitDay; onReschedule: () => void; onSupport: () => void }> = ({ day, onReschedule, onSupport }) => {
  const chip = visitDayStatusLabel(day.status);
  const upcoming = day.status === "scheduled";
  const support = !day.canReschedule && upcoming && rescheduleCodeOutcome(day.reason) === "support";
  return (
    <Card tone="tint" accessibilityLabel={`Visit ${day.dayIndex}`}>
      <View style={styles.top}>
        <Text weight="bold">{`Visit ${day.dayIndex}`}</Text>
        <Chip label={chip.label} tone={chip.tone} />
      </View>
      <Text>{formatDate(day.startsAt)}</Text>
      <Text variant="small" color={theme.colors.textLight}>
        {`${formatTime(day.startsAt)} to ${formatTime(day.endsAt)}`}
      </Text>
      {day.canReschedule ? (
        <>
          <Button small variant="outline" title="Reschedule this visit" onPress={onReschedule} />
          <Text variant="small" color={theme.colors.textLight}>
            {reschedulesLeftText(day.reschedulesLeft)}
          </Text>
        </>
      ) : upcoming && day.message ? (
        <>
          <Text variant="small">{day.message}</Text>
          {support ? <Button small variant="outline" title="Contact support" onPress={onSupport} /> : null}
        </>
      ) : null}
    </Card>
  );
};

const styles = StyleSheet.create({
  body: { padding: theme.spacing.lg, gap: theme.spacing.md },
  close: { flexDirection: "row", alignItems: "center", gap: theme.spacing.sm, alignSelf: "flex-start" },
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
});

export default VisitDays;
