import type { StackScreenProps } from "@react-navigation/stack";
import type React from "react";
import { useState } from "react";
import { ActivityIndicator, StyleSheet, Switch, View } from "react-native";

import { messageForError } from "@/src/api/errors";
import FallHeader from "@/src/components/fall/FallHeader";
import { Choice } from "@/src/components/fall/QuestionView";
import Button from "@/src/components/ui/button";
import { Card } from "@/src/components/ui/card";
import ConfirmDialog from "@/src/components/ui/confirm-dialog";
import KeyboardScrollView from "@/src/components/ui/keyboard-scroll-view";
import NoticeDialog from "@/src/components/ui/notice-dialog";
import QueryError from "@/src/components/ui/query-error";
import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";
import {
  buildConsentBody,
  canContinue,
  classifyConsentError,
  initialChoices,
  withdrawsService,
  type Answerer,
  type ConsentState,
  type ConsentType,
  type FgConsent,
} from "@/src/domain/fallguard";
import { useFallguardConsent, useRecordFallguardConsent } from "@/src/hooks/useFallguard";
import type { ScreenParamLists } from "@/src/navigation/Navigations";

type Props = StackScreenProps<ScreenParamLists, "FallConsent">;

/** The app's own heading for each consent. The paragraph under it is the server's text, shown as sent. */
const HEADINGS: Record<ConsentType, string> = {
  SERVICE: "Use FallGuard",
  SHARING: "Share my result with people I choose",
  RESEARCH_TRAINING: "Help improve FallGuard",
};

const STATE_LABEL: Record<ConsentState, string> = {
  GRANTED: "You agreed",
  OUTDATED: "The text changed: please answer again",
  WITHDRAWN: "You withdrew this",
  DECLINED: "You said no",
  NOT_ANSWERED: "Not answered yet",
};

const FONT_CAP = 2;
const SAVED = "Your choices are saved.";

/**
 * S4, consent and who is answering, and the FallGuard settings (the same screen: `mode: "manage"` is where the person reads the text
 * again, changes an optional consent, or withdraws). Everything shown is the server's text, flagged DRAFT until legal approves it;
 * only SERVICE is required, the other two are off until the person turns them on. The server enforces consent (SR-10): this screen
 * records the person's choice and never decides what the choice allows. `then` says where to go after saving.
 */
const FallConsent: React.FC<Props> = ({ navigation, route }) => {
  const mode = route.params?.mode ?? "ask";
  const then = route.params?.then ?? "back";
  const consent = useFallguardConsent();
  const record = useRecordFallguardConsent();
  // The toggles start from what is active now (the optional ones are never pre-ticked). An edit belongs to the text version it was made
  // under: when the server's text changes under the screen the person's picks are dropped and they start again.
  const [edited, setEdited] = useState<{ version: string; value: Record<ConsentType, boolean> } | null>(null);
  const [answerer, setAnswerer] = useState<Answerer>("CLIENT");
  const [proxy, setProxy] = useState(false);
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);
  const [dialog, setDialog] = useState<string | null>(null);
  const choices = consent.data ? (edited?.version === consent.data.textVersion ? edited.value : initialChoices(consent.data)) : null;
  const setChoices = (value: Record<ConsentType, boolean>) => consent.data && setEdited({ version: consent.data.textVersion, value });

  const goOn = () => {
    if (then === "assessment") return navigation.replace("FallAssessment");
    if (then === "resume") return navigation.replace("FallAssessment", { resume: true });
    navigation.goBack();
  };

  const save = (data: FgConsent, picked: Record<ConsentType, boolean>) => {
    if (record.isPending) return;
    record.mutate(buildConsentBody(data, picked, answerer, proxy), {
      onSuccess: (saved) => {
        if (mode === "manage") {
          setDialog(saved.canUseFallguard ? SAVED : `${SAVED} You can no longer use FallGuard until you agree again.`);
          return;
        }
        // Asked before using FallGuard: going on needs the required consent to be active on the server.
        if (!saved.canUseFallguard) return setDialog("Please agree to the first statement to use FallGuard.");
        goOn();
      },
      onError: (error) => {
        const failure = classifyConsentError(error);
        setDialog("message" in failure ? failure.message : messageForError(error));
      },
    });
  };

  const onSave = (data: FgConsent, picked: Record<ConsentType, boolean>) => {
    if (withdrawsService(data, picked)) return setConfirmWithdraw(true);
    save(data, picked);
  };

  const body = () => {
    if (consent.isPending) return <ActivityIndicator accessibilityLabel="Loading" color={theme.colors.primary} />;
    if (consent.isError || !consent.data || !choices) {
      return <QueryError what="the FallGuard consent" error={consent.error} onRetry={() => void consent.refetch()} />;
    }
    const data = consent.data;
    const stateOf = (type: ConsentType): ConsentState => data.consents.find((c) => c.type === type)?.state ?? "NOT_ANSWERED";
    return (
      <>
        <Text variant="h2" weight="bold" accessibilityRole="header" maxFontSizeMultiplier={FONT_CAP}>
          {mode === "manage" ? "FallGuard settings" : "Before you start"}
        </Text>
        <Text maxFontSizeMultiplier={FONT_CAP}>{data.intro}</Text>

        <Text weight="bold" accessibilityRole="header" maxFontSizeMultiplier={FONT_CAP}>
          Who is answering?
        </Text>
        <View style={styles.options}>
          {data.answering.map((a) => (
            <Choice key={a.code} label={a.label} kind="radio" checked={answerer === a.code} onPress={() => setAnswerer(a.code)} />
          ))}
        </View>
        {answerer !== "CLIENT" && data.proxyLine ? <Choice label={data.proxyLine} kind="checkbox" checked={proxy} onPress={() => setProxy(!proxy)} /> : null}

        {data.items.map((item) => (
          <Card key={item.type}>
            <Text weight="bold" maxFontSizeMultiplier={FONT_CAP}>
              {`${HEADINGS[item.type]} (${item.required ? "required" : "optional"})`}
            </Text>
            <Text maxFontSizeMultiplier={FONT_CAP}>{item.text}</Text>
            <View style={styles.switchRow}>
              <Text variant="small" color={theme.colors.textLight} style={styles.switchLabel}>
                {mode === "manage" ? STATE_LABEL[stateOf(item.type)] : choices[item.type] ? "I agree" : "I do not agree"}
              </Text>
              <Switch
                accessibilityLabel={`${HEADINGS[item.type]}, ${item.required ? "required" : "optional"}`}
                value={choices[item.type]}
                onValueChange={(on) => setChoices({ ...choices, [item.type]: on })}
                trackColor={{ true: theme.colors.primary }}
              />
            </View>
          </Card>
        ))}

        <Button
          title={mode === "manage" ? "Save changes" : "Continue"}
          loading={record.isPending}
          disabled={mode === "ask" ? !canContinue(choices, answerer, proxy) : answerer !== "CLIENT" && !proxy}
          onPress={() => onSave(data, choices)}
        />
        {mode === "ask" ? (
          <Text variant="small" color={theme.colors.textLight}>
            You can change any of these, or withdraw, at any time in the FallGuard settings. Only the first is needed to use FallGuard.
          </Text>
        ) : null}
        <ConfirmDialog
          visible={confirmWithdraw}
          title="Withdraw your agreement?"
          message="If you withdraw, you can no longer use FallGuard. Your earlier results stay in your history."
          confirmLabel="Withdraw"
          cancelLabel="Keep it"
          destructive
          onCancel={() => setConfirmWithdraw(false)}
          onConfirm={() => {
            setConfirmWithdraw(false);
            save(data, choices);
          }}
        />
      </>
    );
  };

  return (
    <View style={styles.screen}>
      <FallHeader onBack={() => navigation.goBack()} onHelp={() => navigation.navigate("FallUrgent")} />
      <KeyboardScrollView contentContainerStyle={styles.content}>{body()}</KeyboardScrollView>
      <NoticeDialog
        visible={dialog !== null}
        title={mode === "manage" ? "FallGuard settings" : "Consent"}
        message={dialog ?? ""}
        onClose={() => {
          const saved = dialog?.startsWith(SAVED) ?? false;
          setDialog(null);
          if (saved) navigation.goBack();
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.colors.white },
  content: { padding: theme.spacing.lg, paddingTop: theme.spacing.sm, paddingBottom: theme.spacing.xxl * 2, gap: theme.spacing.md },
  options: { gap: theme.spacing.sm },
  switchRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: theme.spacing.md },
  switchLabel: { flex: 1 },
});

export default FallConsent;
