import type React from "react";
import { Pressable, StyleSheet, View } from "react-native";

import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";
import { termChoices, termLabel, termSavingText, type TermDiscount } from "@/src/domain/packages";

interface TermPickerProps {
  maxTermMonths: number;
  discounts: readonly TermDiscount[];
  value: number;
  onChange: (months: number) => void;
}

/** How many months the patient pays for upfront; a term that earns an upfront discount says how much it saves (from the catalogue). */
const TermPicker: React.FC<TermPickerProps> = ({ maxTermMonths, discounts, value, onChange }) => (
  <View style={styles.wrap} accessibilityRole="radiogroup">
    {termChoices(maxTermMonths).map((months) => {
      const selected = months === value;
      const saving = termSavingText(discounts, months);
      return (
        <Pressable
          key={months}
          accessibilityRole="radio"
          accessibilityLabel={`${termLabel(months)}${saving ? `, ${saving}` : ""}`}
          accessibilityState={{ selected }}
          onPress={() => onChange(months)}
          style={[styles.chip, selected && styles.chipOn]}
        >
          <Text variant="small" weight="bold" color={selected ? theme.colors.white : theme.colors.text}>
            {termLabel(months)}
          </Text>
          <Text variant="fine" color={selected ? theme.colors.white : saving ? theme.colors.primary : theme.colors.textLight}>
            {saving ?? "No discount"}
          </Text>
        </Pressable>
      );
    })}
  </View>
);

const styles = StyleSheet.create({
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.sm },
  chip: { minWidth: 100, flexGrow: 1, flexBasis: "30%", alignItems: "center", borderRadius: theme.borderRadius.xl, borderWidth: 1, borderColor: theme.colors.border, paddingVertical: theme.spacing.sm, paddingHorizontal: theme.spacing.sm, gap: 2 },
  chipOn: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
});

export default TermPicker;
