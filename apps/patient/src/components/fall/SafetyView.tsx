import type React from "react";
import { Linking, StyleSheet, View } from "react-native";

import Button from "@/src/components/ui/button";
import Icon from "@/src/components/ui/icon";
import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";

/**
 * S13, the safety error (SR-5): shown when the answers could not be scored. It shows NO tier, the fixed text, the emergency number
 * and Retry. The answers are still on the phone as a draft.
 */
const SafetyView: React.FC<{ message: string; emergencyNumber: string; retrying: boolean; onRetry: () => void; onBack: () => void }> = ({ message, emergencyNumber, retrying, onRetry, onBack }) => (
  <View style={styles.wrap}>
    <Icon name="warning" size={40} color={theme.colors.secondary} />
    <Text variant="h3" weight="bold" accessibilityRole="header" maxFontSizeMultiplier={2}>
      We could not calculate your result
    </Text>
    <Text maxFontSizeMultiplier={2}>{message}</Text>
    <Button title={`Call emergency number ${emergencyNumber}`} variant="danger" onPress={() => void Linking.openURL(`tel:${emergencyNumber.replace(/[^\d+]/g, "")}`)} />
    <Button title="Try again" loading={retrying} onPress={onRetry} />
    <Button title="Back to my answers" variant="outline" onPress={onBack} />
  </View>
);

const styles = StyleSheet.create({ wrap: { gap: theme.spacing.md } });

export default SafetyView;
