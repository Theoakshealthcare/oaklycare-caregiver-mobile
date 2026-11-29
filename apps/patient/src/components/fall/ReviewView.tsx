import type React from "react";
import { StyleSheet, View } from "react-native";

import Button from "@/src/components/ui/button";
import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";
import type { FgItem } from "@/src/domain/fallguard";

/** S10: the items still without an answer, each with Go back, then Submit. Submit is blocked while a required item is missing. */
const ReviewView: React.FC<{
  unanswered: FgItem[];
  missingRequiredIds: string[];
  submitting: boolean;
  onGoBack: (itemId: string) => void;
  onSubmit: () => void;
}> = ({ unanswered, missingRequiredIds, submitting, onGoBack, onSubmit }) => (
  <View style={styles.wrap}>
    <Text variant="h3" weight="bold" accessibilityRole="header" maxFontSizeMultiplier={2}>
      Review your answers
    </Text>
    {unanswered.length === 0 ? (
      <Text>You answered every question.</Text>
    ) : (
      <View style={styles.list}>
        <Text>These questions have no answer yet:</Text>
        {unanswered.map((item) => (
          <View key={item.id} style={styles.row}>
            <Text variant="small" style={styles.rowText}>
              {item.prompt}
            </Text>
            <Button title="Go back" accessibilityLabel={`Go back to: ${item.prompt}`} small variant="outline" onPress={() => onGoBack(item.id)} />
          </View>
        ))}
      </View>
    )}
    {missingRequiredIds.length > 0 ? (
      <Text variant="small" color={theme.colors.secondary}>
        Please answer the required questions above before you submit.
      </Text>
    ) : null}
    <Button title="Submit" loading={submitting} disabled={missingRequiredIds.length > 0} onPress={onSubmit} />
  </View>
);

const styles = StyleSheet.create({
  wrap: { gap: theme.spacing.md },
  list: { gap: theme.spacing.sm },
  row: { flexDirection: "row", alignItems: "center", gap: theme.spacing.sm, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.borderRadius.md, padding: theme.spacing.sm },
  rowText: { flex: 1 },
});

export default ReviewView;
