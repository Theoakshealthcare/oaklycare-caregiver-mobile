import type React from "react";
import { Pressable, StyleSheet, View } from "react-native";

import Icon from "@/src/components/ui/icon";
import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";
import { formatKobo, hoursLine, specialistNote, termLabel, type PackageCatalogue, type PackageOption } from "@/src/domain/packages";

interface TierCardProps {
  option: PackageOption;
  catalogue: Pick<PackageCatalogue, "visit_kinds" | "schedule_confirmed">;
  selected: boolean;
  /** The Combo says its price is final only at checkout. */
  finalAtCheckout: boolean;
  onSelect: () => void;
}

/** One plan of the matched package: its name, monthly price, what is in it, and (once a term is chosen) what the whole term costs. */
const TierCard: React.FC<TierCardProps> = ({ option, catalogue, selected, finalAtCheckout, onSelect }) => {
  const { plan, price } = option;
  const hours = hoursLine(plan, catalogue.schedule_confirmed);
  const specialist = specialistNote(plan, catalogue);
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={plan.display_name}
      accessibilityState={{ selected }}
      onPress={onSelect}
      style={[styles.card, selected && styles.selected]}
    >
      <View style={styles.head}>
        <Text weight="bold" style={styles.name}>
          {plan.display_name}
        </Text>
        <View style={[styles.radio, selected && styles.radioOn]}>{selected ? <Icon name="checkmark" size={14} color={theme.colors.white} /> : null}</View>
      </View>
      <View style={styles.priceRow}>
        <Text variant="h3" weight="bold" color={theme.colors.primary}>
          {formatKobo(price.monthly_total_kobo)}
        </Text>
        <Text variant="small" color={theme.colors.textLight}>
          a month
        </Text>
      </View>
      {price.term_months > 1 ? (
        <Text variant="small" color={theme.colors.textLight}>
          {`${formatKobo(price.total_kobo)} for ${termLabel(price.term_months)}${price.discount_kobo > 0 ? `, after ${formatKobo(price.discount_kobo)} off` : ""}`}
        </Text>
      ) : null}
      <Text variant="small">{plan.summary}</Text>
      {hours ? (
        <Text variant="small" color={theme.colors.textLight}>
          {`Each day: ${hours}`}
        </Text>
      ) : null}
      {specialist ? (
        <Text variant="small" color={theme.colors.textLight}>
          {specialist}
        </Text>
      ) : null}
      {finalAtCheckout ? (
        <Text variant="small" weight="medium" color={theme.colors.primary}>
          Final price confirmed at checkout
        </Text>
      ) : null}
    </Pressable>
  );
};

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.borderRadius.xxl, padding: theme.spacing.md, gap: theme.spacing.xs, backgroundColor: theme.colors.white },
  selected: { borderColor: theme.colors.primary, borderWidth: 2, backgroundColor: theme.colors.primaryLight },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: theme.spacing.sm },
  name: { flex: 1 },
  priceRow: { flexDirection: "row", alignItems: "baseline", gap: theme.spacing.xs },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: theme.colors.primary, alignItems: "center", justifyContent: "center" },
  radioOn: { backgroundColor: theme.colors.primary },
});

export default TierCard;
