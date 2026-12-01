import { StatusBar } from "expo-status-bar";
import type React from "react";
import { Linking, Pressable, ScrollView, StyleSheet, View } from "react-native";

import { useBottomBand, useTopBand } from "@/src/components/StatusBar/screenChrome";
import Button from "@/src/components/ui/button";
import Icon from "@/src/components/ui/icon";
import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";
import { TIER_STYLES } from "@/src/domain/fallguard";

import TierIcon from "./TierIcon";

const FONT_CAP = 2;
const WHITE = theme.colors.white;
const dialable = (n: string) => n.replace(/[^\d+]/g, "");

/** The "Alert my carer" part of the screen. Its logic lives in `UrgentFlow`; this only draws what it is given. */
export interface CarerAlertView {
  status: "idle" | "sending" | "sent";
  /** One sentence under the button: that the carer was alerted, or why not. The call buttons above stay in every case. */
  notice: string | null;
  /** The sharing consent the person must agree to first (the server's own text). */
  prompt: { text: string; busy: boolean } | null;
  onAlert: () => void;
  onAllow: () => void;
  onDecline: () => void;
}

interface Props {
  /** `messages["urgent.message"]`: the handover's fixed wording, bundled so it works offline. */
  message: string;
  emergencyNumber: string;
  /** From the profile's emergency contact, when one is configured (the PDF: "only if configured"). */
  contact?: { name: string; phone: string } | null;
  continueLabel: string;
  onContinue: () => void;
  /** Called when a call button is pressed (the red-flag record); the call itself is made here. */
  onCall?: (who: "emergency" | "contact") => void;
  carer?: CarerAlertView;
}

/** The red runs under the status bar and the home indicator too, so the screen has no white bands; the clock and battery turn white to stay readable on it. */
const UrgentBands: React.FC = () => {
  useTopBand(TIER_STYLES.URGENT.color);
  useBottomBand(TIER_STYLES.URGENT.color);
  return <StatusBar style="light" />;
};

/**
 * The Urgent screen (S12, handover section 6): full screen, high contrast, large text, the fixed wording, then in this order
 * Call the emergency number, Call my emergency contact (only if there is one), Alert my carer (the server alone decides whether anyone
 * can be told; see `UrgentFlow`) and a secondary "I have read this". Nothing else: no booking, no marketing. The wording and the
 * calls use only bundled copy and a `tel:` link, so they work with no network; alerting a carer needs a connection and says so.
 */
const UrgentView: React.FC<Props> = ({ message, emergencyNumber, contact, continueLabel, onContinue, onCall, carer }) => (
  <View style={styles.screen} accessibilityViewIsModal>
    <UrgentBands />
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
        onPress={() => {
          onCall?.("emergency");
          void Linking.openURL(`tel:${dialable(emergencyNumber)}`);
        }}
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
          onPress={() => {
            onCall?.("contact");
            void Linking.openURL(`tel:${dialable(contact.phone)}`);
          }}
          style={[styles.button, styles.contact]}
        >
          <Icon name="call" size={22} color={WHITE} />
          <Text weight="bold" color={WHITE} maxFontSizeMultiplier={FONT_CAP}>
            Call my emergency contact
          </Text>
        </Pressable>
      ) : null}
      {carer ? (
        <>
          {carer.prompt ? (
            <View style={styles.prompt} accessibilityRole="alert">
              <Text variant="h3" weight="bold">
                Let Oakly alert your carer?
              </Text>
              <Text maxFontSizeMultiplier={FONT_CAP}>{carer.prompt.text}</Text>
              <Button title="Allow and alert my carer" loading={carer.prompt.busy} onPress={carer.onAllow} />
              <Button title="Not now" variant="outline" disabled={carer.prompt.busy} onPress={carer.onDecline} />
            </View>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: carer.status !== "idle", busy: carer.status === "sending" }}
              accessibilityLabel={carer.status === "sent" ? "Your carer has been alerted" : "Alert my carer"}
              disabled={carer.status !== "idle"}
              onPress={carer.onAlert}
              style={[styles.button, styles.contact, carer.status !== "idle" && styles.dim]}
            >
              <Icon name="notifications" size={22} color={WHITE} />
              <Text weight="bold" color={WHITE} maxFontSizeMultiplier={FONT_CAP}>
                {carer.status === "sending" ? "Alerting your carer…" : carer.status === "sent" ? "Carer alerted" : "Alert my carer"}
              </Text>
            </Pressable>
          )}
          {carer.notice ? (
            <Text color={WHITE} center weight="bold" maxFontSizeMultiplier={FONT_CAP} accessibilityRole="alert" accessibilityLiveRegion="polite">
              {carer.notice}
            </Text>
          ) : null}
        </>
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
  dim: { opacity: 0.7 },
  prompt: { backgroundColor: WHITE, borderRadius: theme.borderRadius.xl, padding: theme.spacing.md, gap: theme.spacing.md },
  read: { minHeight: 52, alignItems: "center", justifyContent: "center" },
  underline: { textDecorationLine: "underline" },
});

export default UrgentView;
