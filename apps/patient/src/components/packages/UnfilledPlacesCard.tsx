import type React from "react";
import { StyleSheet, View } from "react-native";

import Button from "@/src/components/ui/button";
import { Card } from "@/src/components/ui/card";
import QueryError from "@/src/components/ui/query-error";
import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";
import type { PackageOrder } from "@/src/domain/packageOrders";
import { extensionSentence, mayHaveUnfilledPlaces, placeName, positionLines, showUnfilled, unfilledTitle, wholeOrderSentence } from "@/src/domain/packageUnfilled";
import { useUnfilledSlots } from "@/src/hooks/usePackageOrders";
import { useNav } from "@/src/navigation/Navigations";

/**
 * My package: the places nobody has taken (unfilled guide, section 1 "UX the app must surface"). Says why the end date moved, what
 * each empty place is doing, and, once the server allows it, offers "Cancel this place" (or "Cancel the whole package" when every place
 * is empty). A place already cancelled says its refund is being reviewed: the app never says "refunded" for it.
 */
const UnfilledPlacesCard: React.FC<{ order: PackageOrder }> = ({ order }) => {
  const navigation = useNav();
  const unfilled = useUnfilledSlots(order);

  // A package cancelled (or ended) meanwhile keeps its last places in the cache: they no longer apply.
  if (!mayHaveUnfilledPlaces(order)) return null;
  if (unfilled.isError && !unfilled.data) {
    // Only worth an error when the order itself says a place waited; otherwise there is most likely nothing to show.
    if (order.extension_days === 0 && order.staffing === "full") return null;
    return <QueryError what="your carer places" error={unfilled.error} onRetry={() => void unfilled.refetch()} />;
  }
  const u = unfilled.data;
  if (!u || !showUnfilled(u)) return null;

  const extension = extensionSentence(u);
  const whole = wholeOrderSentence(u.whole_order);
  const lines = u.positions.flatMap((p) => {
    const l = positionLines(p, u.whole_order);
    return l ? [{ p, ...l }] : [];
  });

  return (
    <Card tone="warm" accessibilityLabel={unfilledTitle(u)}>
      <Text weight="bold" accessibilityRole="header">
        {unfilledTitle(u)}
      </Text>
      {extension ? (
        <Text variant="small" testID="unfilled-extension">
          {extension}
        </Text>
      ) : null}
      {lines.map(({ p, heading, sentence }) => (
        <View key={p.slot_id} style={styles.place} testID={`unfilled-place-${p.ordinal}`}>
          <Text variant="small" weight="bold">
            {heading}
          </Text>
          <Text variant="small" color={theme.colors.textLight}>
            {sentence}
          </Text>
          {p.can_cancel ? (
            <Button
              title="Cancel this place"
              variant="outline"
              accessibilityLabel={`Cancel ${placeName(p).toLowerCase()}`}
              onPress={() => navigation.navigate("PackageUnfilledCancel", { id: order.id, slotId: p.slot_id })}
            />
          ) : null}
        </View>
      ))}
      {whole ? (
        <View style={styles.place}>
          <Text variant="small">{whole}</Text>
          <Button title="Cancel the whole package" variant="danger" onPress={() => navigation.navigate("PackageUnfilledCancel", { id: order.id, slotId: null })} />
        </View>
      ) : null}
    </Card>
  );
};

const styles = StyleSheet.create({
  place: { gap: theme.spacing.xs, marginTop: theme.spacing.xs },
});

export default UnfilledPlacesCard;
