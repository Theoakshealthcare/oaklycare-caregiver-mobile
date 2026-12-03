import type React from "react";
import { useState } from "react";
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from "react-native";

import { MAX_FONT_SCALE, theme } from "../../constants/theme";
import FieldLabel from "./field-label";
import Icon from "./icon";
import Text from "./text";

interface InputProps extends TextInputProps {
  label?: string;
  /** Draws Figma's red star after the label. */
  required?: boolean;
  error?: string;
  /**
   * Keep the error line's height when there is no error, so a message that goes away as the person types does not pull the
   * page up under their finger (SP-20). Turn it on once a form has shown its errors.
   */
  reserveErrorSpace?: boolean;
}

/** A labelled field. A password field (`secureTextEntry`) gets a show / hide eye. */
const Input: React.FC<InputProps> = ({ label, required, error, reserveErrorSpace, secureTextEntry, multiline, style, ...rest }) => {
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(true);
  const isPassword = Boolean(secureTextEntry);
  // Figma draws every field with a teal border at rest; focus is shown by the thicker line.
  const borderColor = error ? theme.colors.secondary : theme.colors.primary;
  return (
    <View>
      {label ? <FieldLabel required={required}>{label}</FieldLabel> : null}
      <View style={[styles.field, { borderColor, borderWidth: focused ? 2 : 1 }, multiline && styles.multiline]}>
        <TextInput
          accessibilityLabel={label}
          // A multiline field fills its taller box, so a tap anywhere in it focuses it (seen on the simulator: only the first line did).
          style={[styles.input, multiline && styles.multilineInput, style]}
          placeholderTextColor={theme.colors.textLight}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          maxFontSizeMultiplier={MAX_FONT_SCALE}
          secureTextEntry={isPassword && hidden}
          multiline={multiline}
          {...rest}
        />
        {isPassword ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={hidden ? "Show password" : "Hide password"}
            hitSlop={8}
            onPress={() => setHidden((value) => !value)}
          >
            <Icon name={hidden ? "eye-off-outline" : "eye-outline"} size={20} color={theme.colors.textLight} />
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <Text variant="small" color={theme.colors.secondary} style={styles.error}>
          {error}
        </Text>
      ) : reserveErrorSpace ? (
        <Text variant="small" style={styles.error} testID="error-space" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {" "}
        </Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  field: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 48,
    borderRadius: theme.borderRadius.xl,
    backgroundColor: theme.colors.white,
    paddingHorizontal: theme.spacing.md,
  },
  multiline: { alignItems: "stretch", minHeight: 96 },
  multilineInput: { minHeight: 94, textAlignVertical: "top" },
  input: {
    flex: 1,
    paddingVertical: theme.spacing.sm + 4,
    fontSize: theme.sizes.body,
    fontFamily: theme.fonts.regular,
    color: theme.colors.text,
  },
  error: { marginTop: theme.spacing.xs },
});

export default Input;
