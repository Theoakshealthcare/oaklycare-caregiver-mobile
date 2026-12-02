import type { StackScreenProps } from "@react-navigation/stack";
import type React from "react";
import { useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";

import { ApiError, messageForError } from "@/src/api/errors";
import Button from "@/src/components/ui/button";
import { Card, DetailRow } from "@/src/components/ui/card";
import ConfirmDialog from "@/src/components/ui/confirm-dialog";
import Input from "@/src/components/ui/input";
import QueryError from "@/src/components/ui/query-error";
import Screen from "@/src/components/ui/screen";
import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";
import type { CancelPreview } from "@/src/domain/packageLifecycle";
import { formatDay } from "@/src/domain/packageOrders";
import { formatKobo, termLabel } from "@/src/domain/packages";
import { useCancellationPreview, useCancelPackageOrder } from "@/src/hooks/usePackageOrders";
import type { ScreenParamLists } from "@/src/navigation/Navigations";
import { useNav } from "@/src/navigation/Navigations";

type Props = StackScreenProps<ScreenParamLists, "PackageCancel">;

const REASON_MAX = 500;

/** `renewal_paid` names the renewal to cancel first; any other error has nothing to open. */
function renewalToCancelFirst(error: unknown): string | null {
  if (!(error instanceof ApiError) || error.status !== 409) return null;
  const detail = (error.body as { detail?: { code?: unknown; renewal_order_id?: unknown } } | null)?.detail;
  return detail?.code === "renewal_paid" && typeof detail.renewal_order_id === "string" ? detail.renewal_order_id : null;
}

/** The numbers of a paid package's preview: when care ends, months used and not, and how the suggested refund is worked out. */
const PaidBreakdown: React.FC<{ p: CancelPreview }> = ({ p }) => {
  // Before the term starts the server's `effective_on` is today and no month is used: there is no "care ends" and no started month.
  const started = (p.months_used ?? 0) > 0;
  return (
  <Card>
    <Text weight="bold" accessibilityRole="header">
      What happens
    </Text>
    {started && p.effective_on ? <DetailRow label="Care ends" value={formatDay(p.effective_on)} /> : null}
    {p.months_used !== null && p.months_used !== undefined ? <DetailRow label="Months used" value={termLabel(p.months_used)} /> : null}
    {p.months_unused !== null && p.months_unused !== undefined ? <DetailRow label="Months cancelled" value={termLabel(p.months_unused)} /> : null}
    {p.paid_kobo !== null && p.paid_kobo !== undefined ? <DetailRow label="You paid" value={formatKobo(p.paid_kobo)} /> : null}
    {p.unused_value_kobo ? <DetailRow label="Unused months" value={formatKobo(p.unused_value_kobo)} /> : null}
    {p.discount_clawed_back_kobo ? <DetailRow label="Upfront discount that no longer applies" value={`-${formatKobo(p.discount_clawed_back_kobo)}`} /> : null}
    {p.already_refunded_kobo ? <DetailRow label="Already refunded" value={`-${formatKobo(p.already_refunded_kobo)}`} /> : null}
    <DetailRow label="Suggested refund" value={formatKobo(p.refund_kobo)} />
    <Text variant="small" color={theme.colors.textLight}>
      {`Oakly reviews this refund and may approve a different amount, never more. It goes back to the card you paid with, and your bank can take several days to show it.${started ? " The month that has started is not refunded." : ""}`}
    </Text>
  </Card>
  );
};

/**
 * Cancel a care package (cancel guide, section 2). The screen shows the server's preview first: when care ends (the month that has
 * started runs to its end), the months cancelled, and the refund it suggests with its working. Confirming sends the cancel; the refund
 * is a REQUEST a person at Oakly approves, so the screen never says "refunded".
 */
const PackageCancel: React.FC<Props> = ({ route }) => {
  const { id } = route.params;
  const navigation = useNav();
  const preview = useCancellationPreview(id);
  const cancel = useCancelPackageOrder(id);
  const [reason, setReason] = useState("");
  const [confirming, setConfirming] = useState(false);

  if (preview.isLoading) {
    return (
      <Screen title="Cancel package">
        <View accessibilityRole="progressbar" accessibilityLabel="Loading" style={styles.loading}>
          <ActivityIndicator color={theme.colors.primary} />
        </View>
      </Screen>
    );
  }
  if (!preview.data) {
    return (
      <Screen title="Cancel package" scroll>
        <QueryError what="what cancelling would do" error={preview.error} onRetry={() => void preview.refetch()} />
      </Screen>
    );
  }

  const p = preview.data;
  if (!p.can_cancel) {
    return (
      <Screen title="Cancel package" scroll>
        <Card tone="warm">
          <Text weight="bold">This package can&apos;t be cancelled</Text>
          <Text variant="small">{p.blocked_message ?? "Please contact Oakly support."}</Text>
        </Card>
        <Button title="Back to my package" variant="outline" onPress={() => navigation.goBack()} />
      </Screen>
    );
  }

  const paid = p.kind === "paid";
  const renewalFirst = renewalToCancelFirst(cancel.error);
  const send = () =>
    cancel.mutate(reason.trim() || null, {
      onSuccess: () => {
        setConfirming(false);
        navigation.goBack();
      },
      onError: () => setConfirming(false),
    });

  return (
    <Screen title="Cancel package" scroll>
      {p.message ? <Text>{p.message}</Text> : null}
      {paid ? (
        <PaidBreakdown p={p} />
      ) : p.message ? null : (
        // An unpaid order: the server's own sentence (above) already says nothing is charged; this is only its fallback.
        <Card>
          <Text variant="small">Nothing has been paid for this package, so nothing is charged or refunded.</Text>
        </Card>
      )}
      <Input
        label="Why are you cancelling? (optional)"
        value={reason}
        onChangeText={(t) => setReason(t.slice(0, REASON_MAX))}
        maxLength={REASON_MAX}
        multiline
      />
      {cancel.isError ? (
        <View style={styles.error}>
          <Text variant="small" weight="bold" color={theme.colors.errorText} accessibilityRole="alert">
            {messageForError(cancel.error)}
          </Text>
          {renewalFirst ? <Button title="Open the renewal" variant="outline" onPress={() => navigation.navigate("PackageOrder", { id: renewalFirst })} /> : null}
        </View>
      ) : null}
      <Button title="Cancel package" variant="danger" onPress={() => setConfirming(true)} />
      <Button title="Keep my package" variant="outline" onPress={() => navigation.goBack()} />
      <ConfirmDialog
        visible={confirming}
        title="Cancel this package?"
        message={
          !paid
            ? "This order will be closed. Nothing is charged."
            : (p.months_used ?? 0) > 0
              ? `Your care continues until ${p.effective_on ? formatDay(p.effective_on) : "the end of this month"}. Oakly will review your refund and tell you when it is sent.`
              : "Your care has not started, so no visits will happen. Oakly will review your refund and tell you when it is sent."
        }
        confirmLabel="Yes, cancel"
        cancelLabel="No, keep it"
        destructive
        loading={cancel.isPending}
        onConfirm={send}
        onCancel={() => setConfirming(false)}
      />
    </Screen>
  );
};

const styles = StyleSheet.create({
  loading: { alignItems: "center", paddingVertical: theme.spacing.xl },
  error: { gap: theme.spacing.sm },
});

export default PackageCancel;
