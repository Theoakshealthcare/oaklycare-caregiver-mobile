import type React from "react";
import { StyleSheet, View } from "react-native";

import Button from "@/src/components/ui/button";
import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";

/** S1 to S3: the three welcome texts of the config (`welcome.1` to `welcome.3`), one per screen. */
const WelcomeView: React.FC<{ index: number; texts: string[]; onNext: () => void }> = ({ index, texts, onNext }) => {
  const last = index >= texts.length - 1;
  return (
    <View style={styles.wrap}>
      <Text variant="small" color={theme.colors.textLight}>{`${index + 1} of ${texts.length}`}</Text>
      <Text variant="h3" style={styles.text} maxFontSizeMultiplier={2}>
        {texts[index]}
      </Text>
      <Button title={last ? "Start assessment" : "Next"} onPress={onNext} />
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { gap: theme.spacing.lg },
  text: { lineHeight: Math.round(theme.sizes.title * 1.5) },
});

export default WelcomeView;
