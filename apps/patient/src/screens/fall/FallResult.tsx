import type { StackScreenProps } from "@react-navigation/stack";
import type React from "react";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import FallHeader from "@/src/components/fall/FallHeader";
import ReferralView from "@/src/components/fall/ReferralView";
import ResultPdfActions from "@/src/components/fall/ResultPdfActions";
import TierIcon from "@/src/components/fall/TierIcon";
import UrgentFlow from "@/src/components/fall/UrgentFlow";
import QueryError from "@/src/components/ui/query-error";
import Button from "@/src/components/ui/button";
import { Card } from "@/src/components/ui/card";
import KeyboardScrollView from "@/src/components/ui/keyboard-scroll-view";
import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";
import { formatDateTime } from "@/src/domain/format";
import { utcIso } from "@/src/domain/dates";
import {
  BUNDLED_MESSAGES,
  DEFAULT_EMERGENCY_NUMBER,
  gateReasonSentences,
  tierMessageKey,
  TIER_STYLES,
  type FgAssessment,
  type FgConfig,
} from "@/src/domain/fallguard";
import { useFallguardConfig, useFallguardResult } from "@/src/hooks/useFallguard";
import { useMe } from "@/src/hooks/queries";
import type { ScreenParamLists } from "@/src/navigation/Navigations";

type Props = StackScreenProps<ScreenParamLists, "FallResult">;

/** Recommendations whose wording tells the person to see a nurse: a booking button goes with them. */
const BOOKING_RECOMMENDATIONS = new Set(["REC-BOOK-NURSE", "REC-CLINICAL", "REC-PROMPT"]);

/** The result sentences of the "Why this result" card: gate reasons first (only those with a sentence), then the top factors. */
export function whyLines(assessment: FgAssessment, config: FgConfig | undefined): string[] {
  // The server's sentences first; the bundled draft only fills a code the server did not send. A code with neither shows nothing, never itself.
  const sentences = gateReasonSentences(config?.gateReasons);
  const gate = assessment.gateReasons.flatMap((code) => (sentences[code] ? [sentences[code]] : []));
  const factors = assessment.topFactors.flatMap((id) => {
    const item = config?.items.find((i) => i.id === id);
    if (!item?.explain) return [];
    // An unknown answer scored 1 but the person did not say it applies: show the question, not "You have ...".
    return [assessment.unknownItems.includes(id) ? `Not answered: ${item.prompt}` : item.explain];
  });
  return [...gate, ...factors];
}

/**
 * The result (S11). Everything shown is what the server returned: the tier word with its icon and colour, the server's one-sentence
 * meaning, why (gate reasons, then the top factors' `explain` sentences), the actions (top 3, then all), the prompt-attention banner,
 * the provisional label and the disclaimer. The app never computes or softens a tier (SR-3). When the server says `urgent`, the
 * Urgent screen comes first. Download PDF and Share fetch the server's PDF of this result (`ResultPdfActions`); a check from before
 * FallGuard 2.0 has no PDF, so it has no buttons. Set reminders is not built (no endpoint, `todo.ts`).
 */
const FallResult: React.FC<Props> = ({ navigation, route }) => {
  const { assessment: given, assessmentId, fresh } = route.params;
  const id = assessmentId ?? given?.id ?? "";
  // The row the list already has shows at once and is checked against the server (`GET /assessments/{id}/result`); a result opened by
  // id alone (no row to show yet) loads first. A result that was just submitted is not asked for again.
  const result = useFallguardResult(id, given, fresh === true);
  const assessment = result.data;
  const config = useFallguardConfig().data;
  const patient = useMe().data?.patient;
  const [ackUrgent, setAckUrgent] = useState(false);
  const [help, setHelp] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const messages = config?.messages ?? BUNDLED_MESSAGES;
  const number = config?.emergencyNumber ?? DEFAULT_EMERGENCY_NUMBER;
  const leave = () => navigation.navigate("Tabs", { tab: "fall", at: Date.now() });

  if (!assessment) {
    return (
      <View style={styles.screen}>
        <FallHeader onBack={leave} onHelp={() => setHelp(true)} />
        <KeyboardScrollView contentContainerStyle={styles.content}>
          {result.isError ? (
            <QueryError what="this result" error={result.error} onRetry={() => void result.refetch()} />
          ) : (
            <Text color={theme.colors.textLight}>Loading your result…</Text>
          )}
        </KeyboardScrollView>
      </View>
    );
  }

  if ((assessment.urgent && !ackUrgent) || help) {
    return (
      <UrgentFlow
        triggered={help ? [] : assessment.redFlagsTriggered}
        message={messages["urgent.message"]}
        emergencyNumber={number}
        contact={patient?.emergency_contact_phone ? { name: patient.emergency_contact_name ?? "my emergency contact", phone: patient.emergency_contact_phone } : null}
        continueLabel={help ? "I have read this" : "I have read this, continue to my result"}
        onContinue={() => {
          setHelp(false);
          setAckUrgent(true);
        }}
      />
    );
  }

  const header = <FallHeader onBack={leave} onHelp={() => setHelp(true)} />;

  if (assessment.kind === "under60") {
    return (
      <View style={styles.screen}>
        {header}
        <KeyboardScrollView contentContainerStyle={styles.content}>
          <ReferralView message={messages["referral.under60"]} onHelp={() => navigation.navigate("Contact")} onDone={leave} />
        </KeyboardScrollView>
      </View>
    );
  }

  const tier = assessment.tier;
  const style = tier ? TIER_STYLES[tier] : null;
  const why = whyLines(assessment, config);
  const recs = (showAll ? assessment.allRecommendations : assessment.topRecommendations).filter((r) => !(assessment.promptAttention && r.id === "REC-PROMPT"));
  const canBook = assessment.promptAttention || assessment.allRecommendations.some((r) => BOOKING_RECOMMENDATIONS.has(r.id));
  const versions = [assessment.questionnaireVersion, assessment.algorithmVersion, assessment.contentVersion];

  return (
    <View style={styles.screen}>
      {header}
      <KeyboardScrollView contentContainerStyle={styles.content}>
        {assessment.promptAttention ? (
          <Card tone="warm">
            <Text weight="bold" maxFontSizeMultiplier={2} accessibilityRole="alert">
              {messages["prompt.message"]}
            </Text>
            <Button title="Book a nurse visit" onPress={() => navigation.navigate("BookingStep1")} />
          </Card>
        ) : null}

        {tier && style ? (
          <View style={[styles.tier, { borderColor: style.color }]}>
            <View style={styles.tierRow}>
              <TierIcon tier={tier} size={36} />
              <Text variant="h2" weight="bold" color={style.color} maxFontSizeMultiplier={2} accessibilityRole="header">
                {style.label}
              </Text>
            </View>
            {assessment.review ? (
              <Text weight="bold" color={theme.colors.primary} maxFontSizeMultiplier={2}>
                {assessment.review.label}
              </Text>
            ) : null}
            <Text maxFontSizeMultiplier={2}>{messages[tierMessageKey(tier)]}</Text>
            {assessment.review && assessment.originalTier ? (
              <Text variant="small" color={theme.colors.textLight} maxFontSizeMultiplier={2}>
                {assessment.originalTier === tier
                  ? "A clinician looked at your result and kept this level."
                  : `Your answers gave ${TIER_STYLES[assessment.originalTier].label.toLowerCase()}. A clinician changed it to ${style.label.toLowerCase()}.`}
              </Text>
            ) : null}
            {assessment.provisional ? (
              <Text weight="bold" color={theme.colors.warningText} maxFontSizeMultiplier={2}>
                {messages["provisional.label"]}
              </Text>
            ) : null}
          </View>
        ) : (
          <Text weight="bold">This is an earlier check from before FallGuard 2.0. It has no risk level.</Text>
        )}

        {why.length > 0 ? (
          <Card tone="tint">
            <Text variant="h3" weight="bold">
              Why this result
            </Text>
            {why.map((line) => (
              <Text key={line} variant="small">{`• ${line}`}</Text>
            ))}
          </Card>
        ) : null}

        {recs.length > 0 ? (
          <View style={styles.recs}>
            <Text variant="h3" weight="bold">
              {showAll ? "All actions" : "Top actions"}
            </Text>
            {recs.map((r) => (
              <Card key={r.id}>
                <Text variant="small">{r.text}</Text>
              </Card>
            ))}
            {assessment.allRecommendations.length > assessment.topRecommendations.length ? (
              <Button title={showAll ? "Show fewer actions" : "See all actions"} variant="outline" onPress={() => setShowAll((v) => !v)} />
            ) : null}
          </View>
        ) : null}

        {canBook ? <Button title="Book a nurse visit" onPress={() => navigation.navigate("BookingStep1")} /> : null}

        {tier ? <ResultPdfActions assessmentId={assessment.id} createdAt={assessment.createdAt} /> : null}

        <Text variant="small" color={theme.colors.textLight}>
          {messages.disclaimer}
        </Text>
        <Text variant="fine" color={theme.colors.textLight}>
          {[assessment.createdAt ? formatDateTime(utcIso(assessment.createdAt)) : null, versions.every(Boolean) ? `Questions ${versions[0]}, scoring ${versions[1]}, content ${versions[2]}` : null].filter(Boolean).join(" · ")}
        </Text>
      </KeyboardScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.colors.white },
  content: { padding: theme.spacing.lg, paddingTop: theme.spacing.sm, paddingBottom: theme.spacing.xxl, gap: theme.spacing.md },
  tier: { borderWidth: 2, borderRadius: theme.borderRadius.xl, padding: theme.spacing.md, gap: theme.spacing.sm },
  tierRow: { flexDirection: "row", alignItems: "center", gap: theme.spacing.sm },
  recs: { gap: theme.spacing.sm },
});

export default FallResult;
