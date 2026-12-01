import type React from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";

import Button from "@/src/components/ui/button";
import { Card, Chip, EmptyState } from "@/src/components/ui/card";
import QueryError from "@/src/components/ui/query-error";
import Screen from "@/src/components/ui/screen";
import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";
import { formatDay, KIND_LABEL, KIND_TONE, orderKind, orderTermText, orderTotalText, payWithinText, providersText } from "@/src/domain/packageOrders";
import { usePackageDraft } from "@/src/hooks/packageDraft";
import { usePackageOrders } from "@/src/hooks/usePackageOrders";
import { useNav } from "@/src/navigation/Navigations";

/** The patient's care packages, newest first: what each is, whether it is paid, and when. A tap opens its detail. */
const MyPackages: React.FC = () => {
  const navigation = useNav();
  const orders = usePackageOrders();

  const browse = () => {
    usePackageDraft.getState().reset();
    navigation.navigate("PackageStart");
  };

  return (
    <Screen title="My packages" scroll>
      {orders.isLoading ? (
        <View accessibilityRole="progressbar" accessibilityLabel="Loading your packages" style={styles.loading}>
          <ActivityIndicator color={theme.colors.primary} />
        </View>
      ) : orders.isError && !orders.data ? (
        <QueryError what="your packages" error={orders.error} onRetry={() => void orders.refetch()} />
      ) : orders.data && orders.data.length === 0 ? (
        <View style={{ gap: theme.spacing.md }}>
          <EmptyState title="You do not have a care package yet" message="A package gives you carers or nurses every weekday for a month or more." />
          <Button title="Browse care packages" onPress={browse} />
        </View>
      ) : (
        <View style={{ gap: theme.spacing.md }}>
          {(orders.data ?? []).map((order) => {
            const kind = orderKind(order);
            const within = kind === "payable" ? payWithinText(order.payment_expires_at) : null;
            return (
              <Card key={order.id} onPress={() => navigation.navigate("PackageOrder", { id: order.id })} accessibilityLabel={`${order.plan.display_name}, ${KIND_LABEL[kind]}`}>
                <View style={styles.head}>
                  <Text weight="bold" style={styles.name}>
                    {order.plan.display_name}
                  </Text>
                  <Chip label={KIND_LABEL[kind]} tone={KIND_TONE[kind]} />
                </View>
                <Text variant="small" color={theme.colors.textLight}>
                  {`${providersText(order.plan)} · ${orderTermText(order)}`}
                </Text>
                <Text variant="small" color={theme.colors.textLight}>
                  {`${formatDay(order.starts_on)} to ${formatDay(order.ends_on)}`}
                </Text>
                <View style={styles.head}>
                  <Text weight="bold">{orderTotalText(order)}</Text>
                  <Text variant="small" color={theme.colors.textLight}>
                    {order.order_code}
                  </Text>
                </View>
                {within ? (
                  <Text variant="small" weight="medium" color={theme.colors.primary}>
                    {within}
                  </Text>
                ) : null}
              </Card>
            );
          })}
          {orders.isError ? (
            <Text variant="small" color={theme.colors.secondary} accessibilityRole="alert">
              We couldn&apos;t refresh the list just now.
            </Text>
          ) : null}
        </View>
      )}
    </Screen>
  );
};

const styles = StyleSheet.create({
  loading: { alignItems: "center", paddingVertical: theme.spacing.xl },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: theme.spacing.sm },
  name: { flex: 1 },
});

export default MyPackages;
