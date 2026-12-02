import type React from "react";
import { StyleSheet, View } from "react-native";

import { messageForError } from "@/src/api/errors";
import Button from "@/src/components/ui/button";
import { Card, DetailRow } from "@/src/components/ui/card";
import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";
import { payByDay, priceChangeSentence, renewAsIsBody, renewalState } from "@/src/domain/packageLifecycle";
import { formatDay, type PackageOrder } from "@/src/domain/packageOrders";
import { formatKobo, termLabel } from "@/src/domain/packages";
import { usePackageDraft } from "@/src/hooks/packageDraft";
import { usePackageOrder, useRenewPackageOrder } from "@/src/hooks/usePackageOrders";
import { useNav } from "@/src/navigation/Navigations";

/** The renewal's own order, read for `renewal_of` (the price change), which the summary on the running order does not carry. */
const PriceChange: React.FC<{ renewalId: string }> = ({ renewalId }) => {
  const renewal = usePackageOrder(renewalId).data;
  if (!renewal?.renewal_of) return null;
  return (
    <Text variant="small" weight={renewal.renewal_of.price_changed ? "bold" : undefined} testID="renewal-price-change">
      {priceChangeSentence(renewal.renewal_of)}
    </Text>
  );
};

/**
 * "Time to renew" on a running paid package (renewal guide, sections 2 and 7). The server makes the renewal a week before the last day,
 * priced at today's catalogue, and nothing is charged unless the patient pays it. The card says the new price and how it moved BEFORE
 * paying, that the new term starts the day after this one ends, and what happens if they do nothing.
 */
const RenewalCard: React.FC<{ order: PackageOrder }> = ({ order }) => {
  const navigation = useNav();
  const renew = useRenewPackageOrder(order.id);
  const state = renewalState(order);
  const startNew = () => {
    usePackageDraft.getState().reset();
    navigation.navigate("PackageStart");
  };

  if (state.kind === "none") return null;

  if (state.kind === "renewed") {
    const r = state.renewal;
    return (
      <Card tone="tint">
        <Text weight="bold" accessibilityRole="header">
          Renewed
        </Text>
        <Text variant="small">{`Your next term runs from ${formatDay(r.starts_on)} to ${formatDay(r.ends_on)}. Your carers are offered it first.`}</Text>
        <Button title="See your next term" variant="outline" onPress={() => navigation.navigate("PackageOrder", { id: r.id })} />
      </Card>
    );
  }

  if (state.kind === "unavailable") {
    return (
      <Card tone="warm">
        <Text weight="bold" accessibilityRole="header">
          This package can&apos;t be renewed as it is
        </Text>
        <Text variant="small">{`It is no longer offered in this form. Start a new package to keep your care going after ${formatDay(order.ends_on)}.`}</Text>
        <Button title="Start a new package" onPress={startNew} />
      </Card>
    );
  }

  if (state.kind === "renew_again") {
    const body = renewAsIsBody(order);
    return (
      <Card tone="warm">
        <Text weight="bold" accessibilityRole="header">
          Your renewal was not paid in time
        </Text>
        <Text variant="small">{`You can still renew until ${formatDay(order.ends_on)}. You will see the price before you pay.`}</Text>
        {body ? (
          <Button title="Renew" loading={renew.isPending} onPress={() => renew.mutate(body)} />
        ) : (
          <Button title="Start a new package" onPress={startNew} />
        )}
        {renew.isError ? (
          <Text variant="small" weight="bold" color={theme.colors.errorText} accessibilityRole="alert">
            {messageForError(renew.error)}
          </Text>
        ) : null}
      </Card>
    );
  }

  const r = state.renewal;
  return (
    <Card tone="warm">
      <Text weight="bold" accessibilityRole="header">
        Time to renew
      </Text>
      <Text variant="small">{`Your package ends on ${formatDay(order.ends_on)}. Renew to carry on from ${formatDay(r.starts_on)} with no gap.`}</Text>
      <View style={styles.rows}>
        <DetailRow label="Next term" value={`${termLabel(r.term_months)}, ${formatDay(r.starts_on)} to ${formatDay(r.ends_on)}`} />
        <DetailRow label="Total" value={formatKobo(r.total_kobo)} />
        <DetailRow label="Pay by" value={payByDay(r.payment_expires_at)} />
      </View>
      <PriceChange renewalId={r.id} />
      <Text variant="small" color={theme.colors.textLight}>
        {`Nothing is charged unless you pay. If you don't, your package simply ends on ${formatDay(order.ends_on)}.`}
      </Text>
      <Button title="Renew and pay" onPress={() => navigation.navigate("PackagePayment", { orderId: r.id, open: true })} />
    </Card>
  );
};

const styles = StyleSheet.create({ rows: { gap: theme.spacing.xs } });

export default RenewalCard;
