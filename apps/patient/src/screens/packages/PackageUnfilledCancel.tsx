import type { StackScreenProps } from "@react-navigation/stack";
import type React from "react";
import { useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";

import { messageForError } from "@/src/api/errors";
import Button from "@/src/components/ui/button";
import { Card, DetailRow } from "@/src/components/ui/card";
import ConfirmDialog from "@/src/components/ui/confirm-dialog";
import Input from "@/src/components/ui/input";
import QueryError from "@/src/components/ui/query-error";
import Screen from "@/src/components/ui/screen";
import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";
import { lagosToday } from "@/src/domain/packageLifecycle";
import { formatDay } from "@/src/domain/packageOrders";
import { formatKobo } from "@/src/domain/packages";
import { daysText, placeName, type Unfilled, type UnfilledPosition } from "@/src/domain/packageUnfilled";
import { useCancelPlace, useCancelUnfilledOrder, usePackageOrder, useUnfilledSlots } from "@/src/hooks/usePackageOrders";
import type { ScreenParamLists } from "@/src/navigation/Navigations";
import { useNav } from "@/src/navigation/Navigations";

type Props = StackScreenProps<ScreenParamLists, "PackageUnfilledCancel">;

const REASON_MAX = 500;
const REFUND_NOTE =
  "Oakly reviews this refund and may approve a different amount, never more. It goes back to the card you paid with, and your bank can take several days to show it.";

/** Cancelling one place: what stops, what keeps going, and the suggested refund (unfilled guide 2.3). */
const PlaceBreakdown: React.FC<{ p: UnfilledPosition; u: Unfilled }> = ({ p, u }) => (
  <Card>
    <Text weight="bold" accessibilityRole="header">
      What happens
    </Text>
    <Text variant="small">
      {`${placeName(p)} is cancelled for the rest of your package. It does not come back: later months are made without it. Your other places keep going.`}
    </Text>
    {p.unstaffed_days > 0 ? <DetailRow label="Waited" value={daysText(p.unstaffed_days)} /> : null}
    {u.extension_days > 0 ? (
      <Text variant="small" color={theme.colors.textLight}>
        The extra days your package got were for the places that waited, so your end date can move back after this.
      </Text>
    ) : null}
    <DetailRow label="Suggested refund" value={`Up to ${formatKobo(p.refund_kobo ?? 0)}`} />
    <Text variant="small" color={theme.colors.textLight}>
      {REFUND_NOTE}
    </Text>
  </Card>
);

/** Cancelling the whole package because nobody came (unfilled guide 2.4). */
const WholeBreakdown: React.FC<{ u: Unfilled }> = ({ u }) => {
  const w = u.whole_order;
  const endsToday = !w.effective_on || w.effective_on <= lagosToday();
  return (
    <Card>
      <Text weight="bold" accessibilityRole="header">
        What happens
      </Text>
      <Text variant="small">
        {endsToday
          ? "Your package is cancelled today and no more visits will happen."
          : `Your package is cancelled. Visits that are not from a carer or nurse place (such as a specialist visit) can still happen until ${formatDay(w.effective_on as string)}.`}
      </Text>
      {(w.monthly_list_kobo ?? 0) > 0 ? (
        <Text variant="small" color={theme.colors.textLight}>
          The started month&apos;s share for those visits and any extras is kept, so it is not refunded.
        </Text>
      ) : null}
      <DetailRow label="Suggested refund" value={`Up to ${formatKobo(w.refund_kobo ?? 0)}`} />
      <Text variant="small" color={theme.colors.textLight}>
        {REFUND_NOTE}
      </Text>
    </Card>
  );
};

/**
 * Cancel a place nobody took (`slotId`), or the whole package when every place is empty (`slotId: null`). Shows the server's refund
 * first, takes an optional reason, and confirms. The refund is a REQUEST Oakly approves, so the screen never says "refunded"; on
 * success it goes back to My package, which shows the place as cancelled (or the package's cancellation) with "Oakly is reviewing".
 */
const PackageUnfilledCancel: React.FC<Props> = ({ route }) => {
  const { id, slotId } = route.params;
  const whole = slotId === null;
  const title = whole ? "Cancel package" : "Cancel a place";
  const navigation = useNav();
  const order = usePackageOrder(id);
  const unfilled = useUnfilledSlots(order.data);
  const cancelPlace = useCancelPlace(id);
  const cancelWhole = useCancelUnfilledOrder(id);
  const cancel = whole ? cancelWhole : cancelPlace;
  const [reason, setReason] = useState("");
  const [confirming, setConfirming] = useState(false);

  if (order.isLoading || unfilled.isLoading) {
    return (
      <Screen title={title}>
        <View accessibilityRole="progressbar" accessibilityLabel="Loading" style={styles.loading}>
          <ActivityIndicator color={theme.colors.primary} />
        </View>
      </Screen>
    );
  }
  const u = unfilled.data;
  if (!u) {
    return (
      <Screen title={title} scroll>
        <QueryError
          what="what cancelling would do"
          error={unfilled.error ?? order.error}
          onRetry={() => void (order.data ? unfilled.refetch() : order.refetch())}
        />
      </Screen>
    );
  }

  const p = whole ? null : (u.positions.find((x) => x.slot_id === slotId) ?? null);
  const allowed = whole ? u.whole_order.can_cancel && u.whole_order.refund_kobo != null : !!p && p.can_cancel && p.refund_kobo != null;
  // Not (or no longer) allowed: someone took the place, it was cancelled meanwhile, or the server's day has not come.
  if (!allowed) {
    return (
      <Screen title={title} scroll>
        <Card tone="warm">
          <Text weight="bold">{whole ? "This package can't be cancelled this way" : "This place can't be cancelled now"}</Text>
          <Text variant="small">Things may have changed since you opened your package. Go back to see where it stands now.</Text>
        </Card>
        <Button title="Back to my package" variant="outline" onPress={() => navigation.goBack()} />
      </Screen>
    );
  }

  const refund = formatKobo((whole ? u.whole_order.refund_kobo : p?.refund_kobo) ?? 0);
  const done = { onSuccess: () => (setConfirming(false), navigation.goBack()), onError: () => setConfirming(false) };
  const send = () => {
    const r = reason.trim() || null;
    if (whole) cancelWhole.mutate(r, done);
    else if (p) cancelPlace.mutate({ slotId: p.slot_id, reason: r }, done);
  };

  return (
    <Screen title={title} scroll>
      {whole ? <WholeBreakdown u={u} /> : p ? <PlaceBreakdown p={p} u={u} /> : null}
      <Input
        label="Why are you cancelling? (optional)"
        value={reason}
        onChangeText={(t) => setReason(t.slice(0, REASON_MAX))}
        maxLength={REASON_MAX}
        multiline
      />
      {cancel.isError ? (
        <Text variant="small" weight="bold" color={theme.colors.errorText} accessibilityRole="alert">
          {messageForError(cancel.error)}
        </Text>
      ) : null}
      <Button title={whole ? "Cancel the whole package" : "Cancel this place"} variant="danger" onPress={() => setConfirming(true)} />
      <Button title={whole ? "Keep my package" : "Keep waiting"} variant="outline" onPress={() => navigation.goBack()} />
      <ConfirmDialog
        visible={confirming}
        title={whole ? "Cancel the whole package?" : `Cancel ${p ? placeName(p).toLowerCase() : "this place"}?`}
        message={
          whole
            ? `Oakly will review your refund of up to ${refund} and tell you when it is sent.`
            : `This place will not come back. Oakly will review your refund of up to ${refund} and tell you when it is sent.`
        }
        confirmLabel={whole ? "Yes, cancel the package" : "Yes, cancel the place"}
        cancelLabel={whole ? "No, keep it" : "No, keep waiting"}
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
});

export default PackageUnfilledCancel;
