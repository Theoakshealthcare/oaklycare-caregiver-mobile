import type React from "react";
import { Pressable, StyleSheet, View } from "react-native";

import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";

interface ConditionChipsProps {
  conditions: readonly { code: string; label: string }[];
  selected: readonly string[];
  onToggle: (code: string) => void;
}

/** The common conditions as pills laid out across the screen (the Care Services Document: "horizontally displayed", pick one or more). */
const ConditionChips: React.FC<ConditionChipsProps> = ({ conditions, selected, onToggle }) => (
  <View style={styles.wrap}>
    {conditions.map((condition) => {
      const checked = selected.includes(condition.code);
      return (
        <Pressable
          key={condition.code}
          accessibilityRole="checkbox"
          accessibilityLabel={condition.label}
          accessibilityState={{ checked }}
          onPress={() => onToggle(condition.code)}
          style={[styles.chip, checked && styles.chipOn]}
        >
          <Text variant="small" weight="bold" color={checked ? theme.colors.white : theme.colors.text}>
            {condition.label}
          </Text>
        </Pressable>
      );
    })}
  </View>
);

const styles = StyleSheet.create({
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.sm },
  chip: { borderRadius: theme.borderRadius.round, borderWidth: 1, borderColor: theme.colors.border, paddingHorizontal: theme.spacing.md, paddingVertical: theme.spacing.sm, minHeight: 40, justifyContent: "center" },
  chipOn: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
});

export default ConditionChips;
