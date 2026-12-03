import type React from "react";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import Button from "@/src/components/ui/button";
import Input from "@/src/components/ui/input";
import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";
import { ageOn } from "@/src/domain/fallguard";

const pad = (n: string, len: number) => n.padStart(len, "0");
const MAX_AGE = 120;

/** `YYYY-MM-DD` from the three boxes, or "" while they are not a real date. */
export function dobFromParts(day: string, month: string, year: string): string {
  if (!/^\d{1,2}$/.test(day) || !/^\d{1,2}$/.test(month) || !/^\d{4}$/.test(year)) return "";
  const iso = `${year}-${pad(month, 2)}-${pad(day, 2)}`;
  return ageOn(iso) === null ? "" : iso;
}

/** Why a typed date cannot be used, in a plain sentence, or null when it is fine (or not finished). */
export function dobProblem(day: string, month: string, year: string, today: Date = new Date()): string | null {
  // Judged only once all three boxes are filled (SP-14: the year alone used to say "not a real date" while day and month were empty)
  if (!day || !month || !/^\d{4}$/.test(year)) return null;
  const iso = dobFromParts(day, month, year);
  if (!iso) return "That is not a real date. Please check the day, month and year.";
  const age = ageOn(iso, today) as number;
  if (age < 0) return "That date is in the future. Please check the year.";
  if (age > MAX_AGE) return "Please check the year.";
  return null;
}

/** S5: the date of birth, typed as day, month and year (the age is worked out from it; nothing is guessed from the profile). */
const DobView: React.FC<{ dob: string; onChange: (iso: string) => void; onNext: () => void }> = ({ dob, onChange, onNext }) => {
  const [y, m, d] = dob ? dob.split("-") : ["", "", ""];
  const [parts, setParts] = useState({ day: d ? String(Number(d)) : "", month: m ? String(Number(m)) : "", year: y ?? "" });
  const problem = dobProblem(parts.day, parts.month, parts.year);
  const iso = problem ? "" : dobFromParts(parts.day, parts.month, parts.year);
  const set = (key: "day" | "month" | "year", max: number) => (text: string) => {
    const next = { ...parts, [key]: text.replace(/\D/g, "").slice(0, max) };
    setParts(next);
    const nextProblem = dobProblem(next.day, next.month, next.year);
    onChange(nextProblem ? "" : dobFromParts(next.day, next.month, next.year));
  };
  return (
    <View style={styles.wrap}>
      <Text variant="h3" weight="medium" maxFontSizeMultiplier={2}>
        What is your date of birth?
      </Text>
      <View style={styles.row}>
        <View style={styles.small}>
          <Input label="Day" keyboardType="number-pad" maxLength={2} value={parts.day} onChangeText={set("day", 2)} placeholder="DD" />
        </View>
        <View style={styles.small}>
          <Input label="Month" keyboardType="number-pad" maxLength={2} value={parts.month} onChangeText={set("month", 2)} placeholder="MM" />
        </View>
        <View style={styles.year}>
          <Input label="Year" keyboardType="number-pad" maxLength={4} value={parts.year} onChangeText={set("year", 4)} placeholder="YYYY" />
        </View>
      </View>
      {problem ? (
        <Text variant="small" color={theme.colors.secondary} accessibilityRole="alert">
          {problem}
        </Text>
      ) : null}
      <Button title="Next" disabled={!iso} onPress={onNext} />
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { gap: theme.spacing.md },
  row: { flexDirection: "row", gap: theme.spacing.sm },
  small: { flex: 1 },
  year: { flex: 1.6 },
});

export default DobView;
