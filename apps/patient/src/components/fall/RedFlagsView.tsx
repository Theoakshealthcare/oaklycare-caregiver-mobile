import type React from "react";
import { Pressable, StyleSheet, View } from "react-native";

import Button from "@/src/components/ui/button";
import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";
import type { FgRedFlag, RedFlagAnswers } from "@/src/domain/fallguard";

const FONT_CAP = 2;

const Pick: React.FC<{ label: string; selected: boolean; onPress: () => void; question: string }> = ({ label, selected, onPress, question }) => (
  <Pressable
    accessibilityRole="radio"
    accessibilityLabel={`${label}: ${question}`}
    accessibilityState={{ checked: selected }}
    onPress={onPress}
    style={[styles.pick, selected && styles.picked]}
  >
    <Text weight="bold" color={selected ? theme.colors.white : theme.colors.primary} maxFontSizeMultiplier={FONT_CAP}>
      {label}
    </Text>
  </Pressable>
);

/**
 * S7, the red-flag check (R1 to R7). Each one is Yes or No and is stored as a real boolean. The check is made on every tap by the
 * parent (a Yes that makes it Urgent opens the Urgent screen at once, SR-1), so this only records. Continue needs all seven answered.
 */
const RedFlagsView: React.FC<{ flags: FgRedFlag[]; answers: RedFlagAnswers; onAnswer: (id: string, value: boolean) => void; onNext: () => void }> = ({ flags, answers, onAnswer, onNext }) => (
  <View style={styles.wrap}>
    <Text variant="h3" weight="bold" maxFontSizeMultiplier={FONT_CAP} accessibilityRole="header">
      Since your fall
    </Text>
    {flags.map((flag) => (
      <View key={flag.id} style={styles.item}>
        <Text weight="medium" maxFontSizeMultiplier={FONT_CAP}>
          {flag.text}
        </Text>
        <View style={styles.pair}>
          <Pick label="Yes" question={flag.text} selected={answers[flag.id] === true} onPress={() => onAnswer(flag.id, true)} />
          <Pick label="No" question={flag.text} selected={answers[flag.id] === false} onPress={() => onAnswer(flag.id, false)} />
        </View>
      </View>
    ))}
    <Button title="Next" disabled={flags.some((f) => typeof answers[f.id] !== "boolean")} onPress={onNext} />
  </View>
);

const styles = StyleSheet.create({
  wrap: { gap: theme.spacing.md },
  item: { gap: theme.spacing.sm, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.borderRadius.lg, padding: theme.spacing.md },
  pair: { flexDirection: "row", gap: theme.spacing.sm },
  pick: { flex: 1, minHeight: 52, borderRadius: theme.borderRadius.lg, borderWidth: 1, borderColor: theme.colors.primary, alignItems: "center", justifyContent: "center" },
  picked: { backgroundColor: theme.colors.primary },
});

export default RedFlagsView;
