import React from "react";
import { Pressable, View } from "react-native";
import { Feather } from "@expo/vector-icons";

import SuccessIllustration from "@/src/components/ui/success-illustration";
import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";
import { formatVisitTime } from "@/src/utils/dates";
import { dayDoneCopy, type VisitDayInfo } from "@/src/visit/seriesModel";

/**
 * The page after a visit day of a recurring booking that is NOT the last: the booking is still the caregiver's, so the ordinary
 * "clocked out of your appointment" page (which says the booking is over) would mislead. `next` is the booking's current day AFTER the
 * completion, i.e. the next one to do.
 */
export const SeriesDayDoneStep: React.FC<{ next: VisitDayInfo; onHome: () => void }> = ({ next, onHome }) => {
  const copy = dayDoneCopy(next);
  return (
    <View style={{ flex: 1, paddingTop: 56, paddingHorizontal: 20 }} testID="series-day-done">
      <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onHome} hitSlop={12} style={{ alignSelf: "flex-start" }}>
        <Feather name="x-circle" size={26} color={theme.colors.text} />
      </Pressable>
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 16, paddingBottom: 56 }}>
        <SuccessIllustration />
        <Text variant="h2" weight="bold" color={theme.colors.success} center>
          {copy.title}
        </Text>
        <Text variant="small" color={theme.colors.text} center testID="series-next-visit">
          {`Next visit: ${formatVisitTime(next.startsAt)}`}
        </Text>
        <Text variant="small" color={theme.colors.textLight} center>
          {copy.body}
        </Text>
      </View>
    </View>
  );
};

/** A small line above the visit steps: which day of the series this is, and how many are done. */
export const SeriesDayBanner: React.FC<{ label: string; progress: string }> = ({ label, progress }) => (
  <View style={{ backgroundColor: theme.colors.background, borderRadius: 12, padding: 12, marginBottom: 12, gap: 2 }} testID="series-day-banner">
    <Text variant="body" weight="bold">
      {label}
    </Text>
    <Text variant="small" color={theme.colors.textLight}>
      {progress}
    </Text>
  </View>
);
