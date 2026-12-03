import type React from "react";
import { Image, Pressable, StyleSheet, View } from "react-native";

import FallHeader from "@/src/components/fall/FallHeader";
import TierIcon from "@/src/components/fall/TierIcon";
import Button from "@/src/components/ui/button";
import { Card } from "@/src/components/ui/card";
import KeyboardScrollView from "@/src/components/ui/keyboard-scroll-view";
import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";
import { utcIso } from "@/src/domain/dates";
import { formatDate } from "@/src/domain/format";
import { TIER_STYLES } from "@/src/domain/fallguard";
import {
  useDiscardFallguardDraft,
  useFallguardConfig,
  useFallguardConsent,
  useFallguardDraft,
  useFallguardHistory,
  useFlushFallguardEvents,
  useRefetchFallguardDraftOnFocus,
} from "@/src/hooks/useFallguard";
import { useNav } from "@/src/navigation/Navigations";

/**
 * FallGuard home (S0): the Assessment button, the last result, a way back into a saved draft, and the past assessments. The welcome
 * text itself comes from the server (`welcome.1` to `welcome.3`) on the first screens of the assessment. "I need help now" is here
 * too, and opens the Urgent screen that is bundled in the app. Starting (or continuing) an assessment without an active consent goes
 * through the consent screen first; if the consent state cannot be read the assessment opens anyway, because the SERVER refuses a
 * submit without consent and the assessment screen then sends the person to the consent screen. "FallGuard settings" is where the
 * consent text is read again and consent is changed or withdrawn.
 */
const Fall: React.FC = () => {
  const navigation = useNav();
  const config = useFallguardConfig();
  const draft = useFallguardDraft(config.data?.questionnaireVersion);
  useRefetchFallguardDraftOnFocus();
  const consent = useFallguardConsent();
  const last = useFallguardHistory().data?.[0];
  const discardDraft = useDiscardFallguardDraft();
  useFlushFallguardEvents(); // anything the Urgent screen recorded while offline goes to the server now
  const start = async (resume: boolean) => {
    // A tap while the consent state is still loading waits for it (the person should not fill in a questionnaire that will be refused).
    let state = consent.data;
    if (!state && consent.isFetching) state = (await consent.refetch({ cancelRefetch: false })).data;
    if (state && !state.canUseFallguard) return navigation.navigate("FallConsent", { then: resume ? "resume" : "assessment" });
    if (resume) return navigation.navigate("FallAssessment", { resume: true });
    // "Start a new assessment" with an unfinished one: that draft is thrown away here and on the server, so it cannot come back later.
    if (draft.data) await discardDraft();
    navigation.navigate("FallAssessment");
  };
  return (
    <View style={styles.screen}>
      <FallHeader onHelp={() => navigation.navigate("FallUrgent")} />
      <KeyboardScrollView contentContainerStyle={styles.content}>
        <Text variant="h2" weight="bold">
          Oakly FallGuard™
        </Text>
        <Text variant="small" color={theme.colors.textLight}>
          A short set of questions about falls, your health and your home. You will see your result straight away, with steps you can take.
        </Text>
        <Image source={require("../../../assets/images/pngs/fallguard.png")} style={styles.image} resizeMode="contain" />
        {last ? (
          <Card tone="tint" onPress={() => navigation.navigate("FallResult", { assessment: last })} accessibilityLabel="Open my last result">
            <Text variant="small" color={theme.colors.textLight}>
              {`Last result · ${last.createdAt ? formatDate(utcIso(last.createdAt)) : ""}`}
            </Text>
            {last.tier ? (
              <>
                <View style={styles.row}>
                  <TierIcon tier={last.tier} size={24} />
                  <Text weight="bold" color={TIER_STYLES[last.tier].color}>
                    {TIER_STYLES[last.tier].label}
                  </Text>
                </View>
                {last.review ? <Text variant="small" weight="bold" color={theme.colors.primary}>{last.review.label}</Text> : null}
              </>
            ) : (
              <Text weight="bold">Earlier check</Text>
            )}
          </Card>
        ) : null}
        {draft.data ? <Button title="Continue my assessment" onPress={() => void start(true)} /> : null}
        <Button title={draft.data ? "Start a new assessment" : "Assessment"} variant={draft.data ? "outline" : "primary"} onPress={() => void start(false)} />
        <Pressable accessibilityRole="button" accessibilityLabel="My assessments" onPress={() => navigation.navigate("FallHistory")} style={styles.link}>
          <Text weight="bold" color={theme.colors.primary}>
            My assessments
          </Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="FallGuard settings" onPress={() => navigation.navigate("FallConsent", { mode: "manage" })} style={styles.link}>
          <Text weight="bold" color={theme.colors.primary}>
            FallGuard settings
          </Text>
        </Pressable>
      </KeyboardScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.colors.white },
  // Extra bottom room: the last row must clear the floating tab bar without scrolling past it.
  content: { padding: theme.spacing.lg, paddingTop: theme.spacing.md, paddingBottom: theme.spacing.xxl * 2, gap: theme.spacing.md },
  image: { width: "100%", height: 170 },
  row: { flexDirection: "row", alignItems: "center", gap: theme.spacing.sm },
  link: { minHeight: 44, alignItems: "center", justifyContent: "center" },
});

export default Fall;
