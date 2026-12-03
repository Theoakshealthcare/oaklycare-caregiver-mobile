import React, { useMemo } from "react";
import { FlatList, Pressable, RefreshControl, View } from "react-native";
import { Feather } from "@expo/vector-icons";

import { ErrorState, LoadingState } from "@/src/components/account/StateViews";
import { useNavigation as useRNNavigation } from "@react-navigation/native";

import Icon from "@/src/components/ui/icon";
import Text from "@/src/components/ui/text";
import { globalStyles } from "@/src/constants/styles";
import { theme } from "@/src/constants/theme";
import { useNotifications } from "@/src/hooks/queries";
import useNavigation from "@/src/hooks/use-navigation";
import { toOffer } from "@/src/services/booking.service";
import type { CaregiverNotification } from "@/src/services/notification.service";
import { groupNotifications, notificationView } from "@/src/account/notificationModel";
import { timeAgo } from "@/src/home/homeBlocks";

type Row = { kind: "header"; label: string } | { kind: "item"; item: CaregiverNotification };

/** Figma's empty state: a folder and "No Notification". Its "Start Booking Journey" button is for a patient, so it is not drawn. */
const NoNotifications: React.FC = () => (
  <View testID="notifications-empty" style={{ alignItems: "center", paddingTop: theme.spacing.xxl * 2, gap: theme.spacing.sm }}>
    <Feather name="folder" size={56} color={theme.colors.warning} />
    <Text variant="body" color={theme.colors.textLight}>
      No Notification
    </Text>
  </View>
);

/** `at` is a fresh stamp so the tab re-focuses even when the person is already on it (module level: the stamp is read at tap time, not during render). */
const openBookingsTab = (navigation: { navigate: (screen: "BottomNavigation", params: { tab: "booking"; at: number }) => void }) =>
  navigation.navigate("BottomNavigation", { tab: "booking", at: Date.now() });

const Notifications: React.FC = () => {
  const { navigation } = useNavigation();
  const rnNavigation = useRNNavigation();
  const query = useNotifications();
  // "10 Min Ago" and "Today" are judged as of the moment the list was fetched (the same rule as Home's block).
  const fetchedAt = query.dataUpdatedAt;
  const rows = useMemo<Row[]>(
    () =>
      groupNotifications(query.data ?? [], new Date(fetchedAt)).flatMap((group) => [
        { kind: "header", label: group.label } as Row,
        ...group.items.map((item): Row => ({ kind: "item", item })),
      ]),
    [query.data, fetchedAt],
  );

  /**
   * A booking nobody is assigned to is an offer (the backend hides patient details until accepted),
   * so it opens as one; an assigned booking opens as the full job.
   */
  const open = (n: CaregiverNotification) => {
    const target = notificationView(n).opensAs;
    // "Visit rescheduled": the visit is no longer theirs, so their bookings list opens, never an offer they cannot accept.
    if (target === "bookings") return openBookingsTab(navigation);
    return target === "job"
      ? navigation.navigate("BookingDetails", { bookingId: n.booking_id })
      : navigation.navigate("BookingDetails", { bookingId: n.booking_id, offer: toOffer(n.booking, n.response ?? null) });
  };

  const body = () => {
    if (query.isError && !query.data) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
    if (!query.data) return <LoadingState testID="notifications-loading" />;
    return null;
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.white }}>
      <View style={[globalStyles.container, { flex: 1, paddingBottom: 0 }]}>
        {/* Figma: just the back arrow on the left and the title centred. */}
        <View style={{ height: 44, justifyContent: "center", marginBottom: theme.spacing.md }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => rnNavigation.goBack()} hitSlop={12} style={{ position: "absolute", left: 0 }}>
            <Icon name="chevron-back" size={24} />
          </Pressable>
          <Text variant="subtitle" weight="bold" center>
            Notification
          </Text>
        </View>
        {query.data ? (
          <FlatList
            testID="notifications-list"
            data={rows}
            keyExtractor={(row) => (row.kind === "header" ? `header-${row.label}` : row.item.id)}
            refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} />}
            ListEmptyComponent={<NoNotifications />}
            renderItem={({ item: row }) => {
              if (row.kind === "header") {
                return (
                  <Text variant="small" weight="medium" style={{ marginTop: theme.spacing.sm, marginBottom: theme.spacing.sm }}>
                    {row.label}
                  </Text>
                );
              }
              const item = row.item;
              const view = notificationView(item);
              return (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => open(item)}
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    marginBottom: 10,
                    backgroundColor: view.isRead ? theme.colors.white : theme.colors.primaryLight,
                    ...theme.shadows.small,
                    shadowOpacity: 0.1,
                  }}
                >
                  <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: theme.spacing.sm }}>
                    <View style={{ flex: 1 }}>
                      <Text variant="small" weight="medium">
                        {view.title}
                      </Text>
                    </View>
                    <Text variant="label" weight="bold" color={theme.colors.primary} testID="notification-ago">
                      {timeAgo(item.created_at, fetchedAt)}
                    </Text>
                  </View>
                  <Text variant="label" color={theme.colors.muted} style={{ marginTop: 2 }}>
                    {view.detail}
                  </Text>
                  {view.distance ? (
                    <Text variant="label" color={theme.colors.muted}>
                      {view.distance}
                    </Text>
                  ) : null}
                  {view.stateLabel ? (
                    <Text
                      variant="label"
                      weight="medium"
                      color={view.state === "unavailable" || view.state === "declined" ? theme.colors.textLight : theme.colors.primary}
                      style={{ marginTop: 4 }}
                    >
                      {view.stateLabel}
                    </Text>
                  ) : null}
                </Pressable>
              );
            }}
          />
        ) : (
          body()
        )}
      </View>
    </View>
  );
};

export default Notifications;
