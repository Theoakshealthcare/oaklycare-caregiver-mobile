import type React from "react";
import { Pressable, StyleSheet, View } from "react-native";

import Icon from "@/src/components/ui/icon";
import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";

interface ChecklistProps {
  title: string;
  hint?: string;
  items: readonly { code: string; label: string }[];
  selected: readonly string[];
  onToggle: (code: string) => void;
}

/** A titled card of tick rows (the carer tasks, the nurse tasks, the add-ons): tap a row to tick or untick it. */
const Checklist: React.FC<ChecklistProps> = ({ title, hint, items, selected, onToggle }) => (
  <View style={styles.card}>
    <Text weight="bold" accessibilityRole="header">
      {title}
    </Text>
    {hint ? (
      <Text variant="small" color={theme.colors.textLight}>
        {hint}
      </Text>
    ) : null}
    {items.map((item) => {
      const checked = selected.includes(item.code);
      return (
        <Pressable
          key={item.code}
          accessibilityRole="checkbox"
          accessibilityLabel={item.label}
          accessibilityState={{ checked }}
          onPress={() => onToggle(item.code)}
          style={styles.row}
        >
          <Text weight={checked ? "bold" : "regular"} color={checked ? theme.colors.primary : theme.colors.text} style={styles.label}>
            {item.label}
          </Text>
          <View style={[styles.box, checked && styles.boxChecked]}>{checked ? <Icon name="checkmark" size={16} color={theme.colors.white} /> : null}</View>
        </Pressable>
      );
    })}
  </View>
);

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.borderRadius.xxl, padding: theme.spacing.md, gap: theme.spacing.xs },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: theme.spacing.md, minHeight: 48, borderTopWidth: 1, borderTopColor: theme.colors.background },
  label: { flex: 1 },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: theme.colors.primary, alignItems: "center", justifyContent: "center" },
  boxChecked: { backgroundColor: theme.colors.primary },
});

export default Checklist;
