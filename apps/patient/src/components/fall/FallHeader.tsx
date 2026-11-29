import type React from "react";
import { Pressable, StyleSheet, View } from "react-native";

import Icon from "@/src/components/ui/icon";
import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";
import { TIER_STYLES } from "@/src/domain/fallguard";

const FONT_CAP = 2;

/** The strip at the top of every assessment and result screen: Back on the left, "I need help now" fixed on the right (SR-2). */
const FallHeader: React.FC<{ onBack?: () => void; backDisabled?: boolean; onHelp: () => void }> = ({ onBack, backDisabled, onHelp }) => (
  <View style={styles.row}>
    {onBack ? (
      <Pressable accessibilityRole="button" accessibilityLabel="Go back" hitSlop={10} disabled={backDisabled} onPress={onBack} style={styles.back}>
        <Icon name="chevron-back" size={18} />
        <Text variant="small">Back</Text>
      </Pressable>
    ) : (
      <View />
    )}
    <Pressable accessibilityRole="button" accessibilityLabel="I need help now" onPress={onHelp} style={styles.help}>
      <Icon name="call" size={16} color={theme.colors.white} />
      <Text variant="small" weight="bold" color={theme.colors.white} maxFontSizeMultiplier={FONT_CAP}>
        I need help now
      </Text>
    </Pressable>
  </View>
);

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: theme.spacing.lg, paddingVertical: theme.spacing.sm },
  back: { flexDirection: "row", alignItems: "center", gap: 2, minHeight: 44, justifyContent: "center" },
  // The URGENT colour of the handover's tier tokens, so the button reads as the emergency control on every screen.
  help: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing.xs,
    minHeight: 44,
    paddingHorizontal: theme.spacing.md,
    borderRadius: theme.borderRadius.round,
    backgroundColor: TIER_STYLES.URGENT.color,
  },
});

export default FallHeader;
