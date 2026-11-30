import type React from "react";
import { useState } from "react";
import { FlatList, Modal, Pressable, StyleSheet, View } from "react-native";

import { theme } from "@/src/constants/theme";

import Button from "./button";
import FieldLabel from "./field-label";
import Icon from "./icon";
import type { SelectOption } from "./select";
import Text from "./text";

interface MultiSelectProps {
  label: string;
  required?: boolean;
  placeholder?: string;
  options: readonly SelectOption[];
  /** The ticked values, always in the order of `options`. */
  values: readonly string[];
  onChange: (values: string[]) => void;
  /** A choice that stands alone ("None"): ticking it clears the rest, ticking anything else clears it. */
  exclusiveValue?: string;
  error?: string;
}

/**
 * The next list of ticked values after `value` is tapped. The result follows the order of `options` (not the order of the
 * taps), so the text sent to the backend reads the same however the person picked. `exclusive` stands alone.
 */
export function toggleChoice(options: readonly SelectOption[], values: readonly string[], value: string, exclusive?: string): string[] {
  const ticked = new Set(values);
  if (ticked.has(value)) ticked.delete(value);
  else if (value === exclusive) {
    ticked.clear();
    ticked.add(value);
  } else {
    if (exclusive) ticked.delete(exclusive);
    ticked.add(value);
  }
  return options.filter((o) => ticked.has(o.value)).map((o) => o.value);
}

/**
 * A dropdown that takes more than one answer (a person often needs several kinds of help, or lives with two conditions).
 * The field shows each tick as a chip with a count; tapping opens a bottom sheet of checkable rows, and "Done" closes it.
 */
const MultiSelect: React.FC<MultiSelectProps> = ({ label, required, placeholder = "Select", options, values, onChange, exclusiveValue, error }) => {
  const [open, setOpen] = useState(false);
  const chosen = options.filter((o) => values.includes(o.value));
  const count = chosen.length;
  return (
    <View>
      <FieldLabel required={required}>{label}</FieldLabel>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityValue={{ text: count === 0 ? placeholder : `${count} selected: ${chosen.map((o) => o.label).join(", ")}` }}
        onPress={() => setOpen(true)}
        style={[styles.field, { borderColor: error ? theme.colors.secondary : theme.colors.primary }]}
      >
        {count === 0 ? (
          <Text color={theme.colors.textLight} style={styles.fieldText} numberOfLines={1}>
            {placeholder}
          </Text>
        ) : (
          <View style={styles.chips}>
            {chosen.map((o) => (
              <View key={o.value} style={styles.chip}>
                <Text variant="small" weight="bold" color={theme.colors.primary}>
                  {o.label}
                </Text>
              </View>
            ))}
          </View>
        )}
        {count > 1 ? (
          <View style={styles.count} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Text variant="small" weight="bold" color={theme.colors.white}>
              {String(count)}
            </Text>
          </View>
        ) : null}
        <Icon name="chevron-down" size={20} />
      </Pressable>
      {error ? (
        <Text variant="small" color={theme.colors.secondary} style={styles.error}>
          {error}
        </Text>
      ) : null}
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable accessibilityLabel="Close" style={styles.backdrop} onPress={() => setOpen(false)} />
        <View style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <Text weight="bold" style={styles.fieldText}>
              {label}
            </Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" hitSlop={8} onPress={() => setOpen(false)}>
              <Icon name="close" size={22} />
            </Pressable>
          </View>
          <Text variant="small" color={theme.colors.textLight} style={styles.hint}>
            {exclusiveValue ? `Tick all that apply. “${exclusiveValue}” clears the others.` : "Tick all that apply."}
          </Text>
          <FlatList
            data={options}
            initialNumToRender={options.length}
            keyExtractor={(option) => option.value}
            extraData={values}
            renderItem={({ item }) => {
              const checked = values.includes(item.value);
              return (
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityLabel={item.label}
                  accessibilityState={{ checked }}
                  onPress={() => onChange(toggleChoice(options, values, item.value, exclusiveValue))}
                  style={styles.option}
                >
                  <Text weight={checked ? "bold" : "regular"} color={checked ? theme.colors.primary : theme.colors.text} style={styles.fieldText}>
                    {item.label}
                  </Text>
                  <View style={[styles.box, checked && styles.boxChecked]}>{checked ? <Icon name="checkmark" size={16} color={theme.colors.white} /> : null}</View>
                </Pressable>
              );
            }}
          />
          <View style={styles.done}>
            <Button title={count > 0 ? `Done (${count} selected)` : "Done"} onPress={() => setOpen(false)} />
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  field: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 48,
    borderWidth: 1,
    borderRadius: theme.borderRadius.xl,
    backgroundColor: theme.colors.white,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.xs,
    gap: theme.spacing.sm,
  },
  fieldText: { flex: 1 },
  chips: { flex: 1, flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.xs },
  chip: { backgroundColor: theme.colors.soft, borderRadius: theme.borderRadius.xl, paddingHorizontal: theme.spacing.sm, paddingVertical: 2 },
  count: { minWidth: 22, height: 22, borderRadius: 11, backgroundColor: theme.colors.primary, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
  error: { marginTop: theme.spacing.xs },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.35)" },
  sheet: { maxHeight: "75%", backgroundColor: theme.colors.white, borderTopLeftRadius: theme.borderRadius.xxl, borderTopRightRadius: theme.borderRadius.xxl, paddingBottom: theme.spacing.lg },
  sheetHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: theme.spacing.md, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  hint: { paddingHorizontal: theme.spacing.md, paddingTop: theme.spacing.sm },
  option: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: theme.spacing.md, minHeight: 52, borderBottomWidth: 1, borderBottomColor: theme.colors.background },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: theme.colors.primary, alignItems: "center", justifyContent: "center" },
  boxChecked: { backgroundColor: theme.colors.primary },
  done: { paddingHorizontal: theme.spacing.md, paddingTop: theme.spacing.md },
});

export default MultiSelect;
