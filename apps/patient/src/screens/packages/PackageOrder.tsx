import type { StackScreenProps } from "@react-navigation/stack";
import type React from "react";
import { useEffect, useRef } from "react";
import { ActivityIndicator, StyleSheet, View, type ScrollView } from "react-native";

import CancellationSection from "@/src/components/packages/CancellationSection";
import CareTeamSection from "@/src/components/packages/CareTeamSection";
import RenewalCard from "@/src/components/packages/RenewalCard";
import UnfilledPlacesCard from "@/src/components/packages/UnfilledPlacesCard";
import Button from "@/src/components/ui/button";
import { Card, Chip, DetailRow } from "@/src/components/ui/card";
import QueryError from "@/src/components/ui/query-error";
import Screen from "@/src/components/ui/screen";
import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";
import { formatDateTime } from "@/src/domain/format";
import { priceChangeSentence } from "@/src/domain/packageLifecycle";
import { formatDay, kindSentence, KIND_LABEL, KIND_TONE, labelsFor, orderKind, orderTermText, orderTotalText, payWithinText, providersText, visitLines } from "@/src/domain/packageOrders";
import { utcIso } from "@/src/domain/dates";
import { formatKobo } from "@/src/domain/packages";
import { daysText } from "@/src/domain/packageUnfilled";
import { usePackageDraft } from "@/src/hooks/packageDraft";
import { usePackageOrder } from "@/src/hooks/usePackageOrders";
import { usePackageCatalogue } from "@/src/hooks/usePackages";
import type { ScreenParamLists } from "@/src/navigation/Navigations";
import { useNav } from "@/src/navigation/Navigations";

type Props = StackScreenProps<ScreenParamLists, "PackageOrder">;

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <Card>
    <Text weight="bold" accessibilityRole="header">
      {title}
    </Text>
    {children}
  </Card>
);

/**
 * One care package: its status and what the patient can do about it, what was bought (from the order's own snapshot, so a later
 * price or catalogue change never rewrites it), what was paid, and who is on the care team.
 */
const PackageOrder: React.FC<Props> = ({ route }) => {
  const navigation = useNav();
  const order = usePackageOrder(route.params.id);
  const catalogue = usePackageCatalogue();
  // When the status changes while the page is open (back from a cancel), go to the top, where the new status is said: the page
  // was left scrolled at the Cancel button, with the new header off screen (SP2-06).
  const scrollRef = useRef<ScrollView>(null);
  const o0 = order.data;
  const statusKey = o0 ? `${o0.status}|${o0.payment_status}|${o0.refund_required}|${o0.cancellation ? "cancelling" : ""}` : null;
  const shownKey = useRef<string | null>(null);
  useEffect(() => {
    if (statusKey === null) return;
    if (shownKey.current !== null && shownKey.current !== statusKey) scrollRef.current?.scrollTo({ y: 0, animated: true });
    shownKey.current = statusKey;
  }, [statusKey]);

  if (order.isLoading) {
    return (
      <Screen title="My package">
        <View accessibilityRole="progressbar" accessibilityLabel="Loading your package" style={styles.loading}>
          <ActivityIndicator color={theme.colors.primary} />
        </View>
      </Screen>
    );
  }
  if (!order.data) {
    return (
      <Screen title="My package" scroll>
        <QueryError what="your package" error={order.error} onRetry={() => void order.refetch()} />
      </Screen>
    );
  }

  const o = order.data;
  const kind = orderKind(o);
  const within = kind === "payable" ? payWithinText(o.payment_expires_at) : null;
  const cat = catalogue.data;
  const visits = visitLines(o, cat);
  const tasks = labelsFor(o.task_codes, cat ? [...cat.tasks.carer, ...cat.tasks.nurse] : undefined);
  const conditions = labelsFor(o.condition_codes, cat?.conditions);
  // A renewal that ran out unpaid: the way on is the package it continues (Renew again there), not a new package.
  const expiredRenewal = kind === "expired" && o.renewal_of ? o.renewal_of : null;
  const startNew = () => {
    usePackageDraft.getState().reset();
    navigation.navigate("PackageStart");
  };

  return (
    <Screen title="My package" scroll scrollRef={scrollRef}>
      <Card tone={kind === "paid" ? "tint" : "plain"}>
        <View style={styles.head}>
          <Text variant="h3" weight="bold" style={styles.name}>
            {o.plan.display_name}
          </Text>
          <Chip label={KIND_LABEL[kind]} tone={KIND_TONE[kind]} />
        </View>
        <Text variant="small" color={theme.colors.textLight}>
          {expiredRenewal ? "This renewal was not paid in time. You can still renew from your current package until its last day." : kindSentence(kind)}
        </Text>
        {within ? (
          <Text variant="small" weight="medium" color={theme.colors.primary}>
            {within}
          </Text>
        ) : null}
        {kind === "payable" ? <Button title="Pay now" onPress={() => navigation.navigate("PackagePayment", { orderId: o.id, open: true })} /> : null}
        {expiredRenewal ? (
          <Button title="Go to your current package" onPress={() => navigation.navigate("PackageOrder", { id: expiredRenewal.order_id })} />
        ) : kind === "expired" || kind === "cancelled" ? (
          <Button title="Start a new package" onPress={startNew} />
        ) : null}
      </Card>

      <UnfilledPlacesCard order={o} />

      <RenewalCard order={o} />

      {o.cancellation ? <CancellationSection cancellation={o.cancellation} /> : null}

      {o.renewal_of ? (
        <Section title="Renewal">
          <DetailRow label="Continues" value={o.renewal_of.order_code} />
          <DetailRow label="Starts" value={`${formatDay(o.starts_on)}, the day after your current package ends`} />
          <Text variant="small">{priceChangeSentence(o.renewal_of)}</Text>
        </Section>
      ) : null}

      <Section title="What you bought">
        <DetailRow label="Package" value={o.plan.display_name} />
        <DetailRow label="Includes" value={providersText(o.plan)} />
        {visits.map((line) => (
          <DetailRow key={line} label="Includes" value={line} />
        ))}
        {o.addons.map((addon) => (
          <DetailRow key={addon.code} label="Extra" value={`${addon.display_name}, ${formatKobo(addon.monthly_price_kobo)} a month`} />
        ))}
        <DetailRow label="Length" value={orderTermText(o)} />
        <DetailRow label="Starts" value={formatDay(o.starts_on)} />
        <DetailRow label="Ends" value={o.extension_days > 0 ? `${formatDay(o.ends_on)} (${daysText(o.extension_days)} added, no extra cost)` : formatDay(o.ends_on)} />
        <DetailRow label="For" value={o.booking_for} />
      </Section>

      <Section title="Payment">
        <DetailRow label={`${o.plan.display_name} a month`} value={formatKobo(o.price.monthly_package_kobo)} />
        {o.price.monthly_addons_kobo > 0 ? <DetailRow label="Extras a month" value={formatKobo(o.price.monthly_addons_kobo)} /> : null}
        {o.term_months > 1 ? <DetailRow label="Before discount" value={formatKobo(o.price.subtotal_kobo)} /> : null}
        {o.price.discount_kobo > 0 ? <DetailRow label="Upfront payment discount" value={`-${formatKobo(o.price.discount_kobo)}`} /> : null}
        <DetailRow label="Total" value={orderTotalText(o)} />
        {o.paid_at && o.paid_kobo !== null ? <DetailRow label="Paid" value={`${formatKobo(o.paid_kobo)}, ${formatDateTime(utcIso(o.paid_at))}`} /> : null}
        <DetailRow label="Order code" value={o.order_code} />
      </Section>

      <CareTeamSection order={o} />

      {(kind === "paid" || kind === "payable") && !o.cancellation ? (
        <Button title="Cancel package" variant="danger" onPress={() => navigation.navigate("PackageCancel", { id: o.id })} />
      ) : null}

      <Section title="Care details">
        <DetailRow label="Tasks" value={tasks.join(", ")} />
        {conditions.length > 0 ? <DetailRow label="Conditions" value={conditions.join(", ")} /> : null}
        <DetailRow label="Address" value={[o.patient_address, o.patient_city, o.patient_state].filter(Boolean).join(", ")} />
      </Section>
    </Screen>
  );
};

const styles = StyleSheet.create({
  loading: { alignItems: "center", paddingVertical: theme.spacing.xl },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: theme.spacing.sm },
  name: { flex: 1 },
});

export default PackageOrder;
