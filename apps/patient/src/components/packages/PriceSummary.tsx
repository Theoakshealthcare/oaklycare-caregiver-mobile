import type React from "react";
import { StyleSheet, View } from "react-native";

import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";
import { formatKobo, termLabel, type PackageOption } from "@/src/domain/packages";

const Line: React.FC<{ label: string; value: string; strong?: boolean; good?: boolean }> = ({ label, value, strong, good }) => (
  <View style={styles.line}>
    <Text variant="small" weight={strong ? "bold" : "regular"} color={good ? theme.colors.success : strong ? theme.colors.text : theme.colors.textLight} style={styles.label}>
      {label}
    </Text>
    <Text variant="small" weight={strong ? "bold" : "regular"} color={good ? theme.colors.success : theme.colors.text}>
      {value}
    </Text>
  </View>
);

interface PriceSummaryProps {
  option: PackageOption;
  /** "Pay 3 months upfront and save ₦5,000." */
  nudge: string | null;
  finalAtCheckout: boolean;
}

/** The price the backend quoted for the chosen plan, term and add-ons: the monthly lines, the upfront discount and the total. */
const PriceSummary: React.FC<PriceSummaryProps> = ({ option, nudge, finalAtCheckout }) => {
  const { plan, price } = option;
  const months = price.term_months;
  return (
    <View style={styles.card}>
      <Line label={plan.display_name} value={`${formatKobo(price.monthly_package_kobo)} a month`} />
      {price.monthly_addons_kobo > 0 ? <Line label="Extras" value={`${formatKobo(price.monthly_addons_kobo)} a month`} /> : null}
      {months > 1 ? <Line label={`${termLabel(months)} before discount`} value={formatKobo(price.subtotal_kobo)} /> : null}
      {price.discount_kobo > 0 ? <Line label="Upfront payment discount" value={`-${formatKobo(price.discount_kobo)}`} good /> : null}
      <View style={styles.divider} />
      <Line label="Total" value={formatKobo(price.total_kobo)} strong />
      {finalAtCheckout ? (
        <Text variant="small" color={theme.colors.textLight}>
          This is today&apos;s price. The final price is confirmed at checkout.
        </Text>
      ) : null}
      {nudge ? (
        <Text variant="small" weight="medium" color={theme.colors.primary}>
          {nudge}
        </Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  card: { backgroundColor: theme.colors.soft, borderRadius: theme.borderRadius.xl, padding: theme.spacing.md, gap: theme.spacing.sm },
  line: { flexDirection: "row", justifyContent: "space-between", gap: theme.spacing.md },
  label: { flex: 1 },
  divider: { height: 1, backgroundColor: theme.colors.border },
});

export default PriceSummary;
