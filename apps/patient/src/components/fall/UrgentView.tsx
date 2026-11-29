import type React from "react";
import { Linking, Pressable, ScrollView, StyleSheet, View } from "react-native";

import Icon from "@/src/components/ui/icon";
import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";
import { TIER_STYLES } from "@/src/domain/fallguard";

import TierIcon from "./TierIcon";

const FONT_CAP = 2;
const WHITE = theme.colors.white;
const dialable = (n: string) => n.replace(/[^\d+]/g, "");

interface Props {
  /** `messages["urgent.message"]`: the handover's fixed wording, bundled so it works offline. */
  message: string;
  emergencyNumber: string;
  /** From the profile's emergency contact, when one is configured (the PDF: "only if configured"). */
  contact?: { name: string; phone: string } | null;
  continueLabel: string;
  onContinue: () => void;
}

/**
 * The Urgent screen (S12, handover section 6): full screen, high contrast, large text, the fixed wording, then in this order
 * Call the emergency number, Call my emergency contact (only if there is one) and a secondary "I have read this". Nothing else:
 * no booking, no marketing. "Alert my carer" is not built (no sharing consent or alert endpoint yet, see `todo.ts`). It uses only
 * bundled copy and a `tel:` link, so it works with no network.
 */
const UrgentView: React.FC<Props> = ({ message, emergencyNumber, contact, continueLabel, onContinue }) => (
  <View style={styles.screen} accessibilityViewIsModal>
    <ScrollView contentContainerStyle={styles.content}>
      <TierIcon tier="URGENT" size={72} color={WHITE} />
      <Text variant="h1" weight="bold" color={WHITE} center maxFontSizeMultiplier={FONT_CAP} accessibilityRole="header">
        Urgent
      </Text>
      <Text variant="h3" color={WHITE} center maxFontSizeMultiplier={FONT_CAP}>
        {message}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Call the emergency number ${emergencyNumber}`}
        onPress={() => void Linking.openURL(`tel:${dialable(emergencyNumber)}`)}
        style={[styles.button, styles.call]}
      >
        <Icon name="call" size={26} color={TIER_STYLES.URGENT.color} />
        <Text variant="h3" weight="bold" color={TIER_STYLES.URGENT.color} maxFontSizeMultiplier={FONT_CAP}>
          {`Call emergency number ${emergencyNumber}`}
        </Text>
      </Pressable>
      {contact ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Call my emergency contact ${contact.name}`}
          onPress={() => void Linking.openURL(`tel:${dialable(contact.phone)}`)}
          style={[styles.button, styles.contact]}
        >
          <Icon name="call" size={22} color={WHITE} />
          <Text weight="bold" color={WHITE} maxFontSizeMultiplier={FONT_CAP}>
            Call my emergency contact
          </Text>
        </Pressable>
      ) : null}
      <Pressable accessibilityRole="button" accessibilityLabel={continueLabel} onPress={onContinue} style={styles.read}>
        <Text weight="bold" color={WHITE} maxFontSizeMultiplier={FONT_CAP} style={styles.underline}>
          {continueLabel}
        </Text>
      </Pressable>
    </ScrollView>
  </View>
);

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: TIER_STYLES.URGENT.color },
  content: { flexGrow: 1, justifyContent: "center", alignItems: "stretch", padding: theme.spacing.lg, gap: theme.spacing.lg },
  button: { minHeight: 64, borderRadius: theme.borderRadius.xl, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: theme.spacing.sm, paddingHorizontal: theme.spacing.md, paddingVertical: theme.spacing.sm },
  call: { backgroundColor: WHITE },
  contact: { borderWidth: 2, borderColor: WHITE },
  read: { minHeight: 52, alignItems: "center", justifyContent: "center" },
  underline: { textDecorationLine: "underline" },
});

export default UrgentView;
