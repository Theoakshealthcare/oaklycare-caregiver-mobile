import type React from "react";
import { useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";

import Button from "@/src/components/ui/button";
import Icon from "@/src/components/ui/icon";
import Text from "@/src/components/ui/text";
import { MAX_FONT_SCALE, theme } from "@/src/constants/theme";
import {
  canAdvance,
  DEMOGRAPHIC_LABELS,
  DEMOGRAPHIC_TITLES,
  toggleMulti,
  UNKNOWN,
  type FgItem,
  type FgValue,
  type Progress,
} from "@/src/domain/fallguard";

const FONT_CAP = 2;

interface Props {
  item: FgItem;
  value: FgValue | undefined;
  progress: Progress | null;
  /** `undefined` clears the answer. */
  onChange: (value: FgValue | undefined) => void;
  /** "I don't know" and "Skip, ask my nurse" (Part B only): records UNKNOWN and moves on. */
  onUnknown: () => void;
  /** Next, and "Skip" on an optional Part C item. */
  onNext: () => void;
  onSkip: () => void;
}

export const Choice: React.FC<{ label: string; checked: boolean; kind: "radio" | "checkbox"; onPress: () => void }> = ({ label, checked, kind, onPress }) => (
  <Pressable
    accessibilityRole={kind}
    accessibilityLabel={label}
    accessibilityState={{ checked }}
    onPress={onPress}
    style={[styles.option, checked && styles.selected]}
  >
    <Icon name={checked ? (kind === "radio" ? "radio-button-on" : "checkbox") : kind === "radio" ? "radio-button-off" : "square-outline"} size={24} color={theme.colors.primary} />
    <Text style={styles.optionText} maxFontSizeMultiplier={FONT_CAP}>
      {label}
    </Text>
  </Pressable>
);

/**
 * One questionnaire item, drawn from the server's item (type, options, required, allows_unknown): single choice, multi choice
 * (with the exclusive "None of these" / "I am not sure"), the C7 free-text list and the C8 optional demographics. Nothing about the
 * wording lives here. Part B items get "I don't know" and "Skip, ask my nurse" as secondary buttons; optional Part C items say
 * "Optional" and can be skipped.
 */
const QuestionView: React.FC<Props> = ({ item, value, progress, onChange, onUnknown, onNext, onSkip }) => {
  const [text, setText] = useState(Array.isArray(value) ? (value as string[]).join(", ") : "");
  const optional = !item.required && item.part === "C";
  const markedUnknown = value === UNKNOWN;
  const demographic = (field: string) => (typeof value === "object" && !Array.isArray(value) && value ? (value as Record<string, string>)[field] : undefined);

  return (
    <View style={styles.wrap}>
      {progress ? (
        <View>
          <Text variant="small" color={theme.colors.textLight}>
            {`Part ${progress.part}, question ${progress.inPart} of ${progress.partTotal}${optional ? " · Optional" : ""}`}
          </Text>
          <View style={styles.track} accessible accessibilityRole="progressbar" accessibilityLabel={`Part ${progress.part}`} accessibilityValue={{ min: 0, max: progress.overallTotal, now: progress.overall }}>
            <View style={[styles.fill, { width: `${Math.max(2, (progress.overall / progress.overallTotal) * 100)}%` }]} />
          </View>
        </View>
      ) : null}
      <Text variant="h3" weight="medium" maxFontSizeMultiplier={FONT_CAP} accessibilityRole="header">
        {item.prompt}
      </Text>

      {item.type === "single" ? (
        <View style={styles.options}>
          {item.options.map((o) => (
            <Choice key={String(o.code)} label={o.label} kind="radio" checked={value === o.code} onPress={() => onChange(o.code)} />
          ))}
        </View>
      ) : null}

      {item.type === "multi" ? (
        <View style={styles.options}>
          {item.options.map((o) => (
            <Choice
              key={String(o.code)}
              label={o.label}
              kind="checkbox"
              checked={Array.isArray(value) && (value as string[]).includes(String(o.code))}
              onPress={() => {
                const next = toggleMulti(item, value, String(o.code));
                onChange(next.length > 0 ? next : undefined);
              }}
            />
          ))}
        </View>
      ) : null}

      {item.type === "text_list" ? (
        <TextInput
          accessibilityLabel={item.prompt}
          multiline
          value={text}
          placeholder="Type them here, separated by commas"
          placeholderTextColor={theme.colors.textLight}
          maxLength={500}
          maxFontSizeMultiplier={MAX_FONT_SCALE}
          onChangeText={(t) => {
            setText(t);
            const list = t.split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
            onChange(list.length > 0 ? list : undefined);
          }}
          style={styles.textBox}
        />
      ) : null}

      {item.type === "demographics"
        ? Object.entries(item.fields ?? {}).map(([field, codes]) => (
            <View key={field} style={styles.options}>
              <Text weight="bold" maxFontSizeMultiplier={FONT_CAP}>
                {DEMOGRAPHIC_TITLES[field] ?? field}
              </Text>
              {codes.map((code) => (
                <Choice
                  key={code}
                  label={DEMOGRAPHIC_LABELS[field]?.[code] ?? code}
                  kind="radio"
                  checked={demographic(field) === code}
                  onPress={() => {
                    const next = { ...(typeof value === "object" && !Array.isArray(value) && value ? (value as Record<string, string>) : {}) };
                    if (next[field] === code) delete next[field];
                    else next[field] = code;
                    onChange(Object.keys(next).length > 0 ? next : undefined);
                  }}
                />
              ))}
            </View>
          ))
        : null}

      {markedUnknown ? (
        <Text variant="small" color={theme.colors.textLight}>
          You marked this as not answered. Choose an answer above to change it.
        </Text>
      ) : null}

      <Button title="Next" disabled={!canAdvance(item, value)} onPress={onNext} />
      {item.allowsUnknown ? (
        <View style={styles.secondary}>
          <Button title="I don't know" variant="outline" onPress={onUnknown} />
          <Button title="Skip, ask my nurse" variant="outline" onPress={onUnknown} />
        </View>
      ) : null}
      {optional ? <Button title="Skip" variant="outline" onPress={onSkip} /> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { gap: theme.spacing.md },
  track: { height: 4, backgroundColor: "#F0F0F0", borderRadius: 2, marginTop: theme.spacing.xs + 2 },
  fill: { height: 4, backgroundColor: theme.colors.primary, borderRadius: 2 },
  options: { gap: theme.spacing.sm },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing.sm,
    borderWidth: 1,
    borderColor: theme.colors.primary,
    borderRadius: theme.borderRadius.lg,
    paddingHorizontal: theme.spacing.md,
    minHeight: 56,
    paddingVertical: theme.spacing.sm,
  },
  selected: { backgroundColor: theme.colors.primaryLight, borderWidth: 2 },
  optionText: { flex: 1 },
  secondary: { gap: theme.spacing.sm },
  textBox: {
    minHeight: 96,
    borderWidth: 1,
    borderColor: theme.colors.primary,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    textAlignVertical: "top",
    fontSize: theme.sizes.body,
    fontFamily: theme.fonts.regular,
    color: theme.colors.text,
  },
});

export default QuestionView;
