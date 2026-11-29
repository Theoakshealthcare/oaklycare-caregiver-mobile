import type React from "react";
import { StyleSheet, View } from "react-native";

import Button from "@/src/components/ui/button";
import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";

/** S14, under 60: the fixed referral message and the help button. No tier, no score, no recommendations. */
const ReferralView: React.FC<{ message: string; onHelp: () => void; onDone: () => void }> = ({ message, onHelp, onDone }) => (
  <View style={styles.wrap}>
    <Text variant="h3" weight="bold" accessibilityRole="header" maxFontSizeMultiplier={2}>
      FallGuard is for people aged 60 and over
    </Text>
    <Text maxFontSizeMultiplier={2}>{message}</Text>
    <Button title="Contact Oakly for help" onPress={onHelp} />
    <Button title="Done" variant="outline" onPress={onDone} />
  </View>
);

const styles = StyleSheet.create({ wrap: { gap: theme.spacing.md } });

export default ReferralView;
