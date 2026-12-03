import { useQueryClient } from "@tanstack/react-query";
import type { StackScreenProps } from "@react-navigation/stack";
import type React from "react";
import { useEffect, useMemo, useReducer, useState } from "react";
import { BackHandler, StyleSheet, View } from "react-native";

import { messageForError } from "@/src/api/errors";
import DobView from "@/src/components/fall/DobView";
import FallHeader from "@/src/components/fall/FallHeader";
import QuestionView from "@/src/components/fall/QuestionView";
import ReferralView from "@/src/components/fall/ReferralView";
import RedFlagsView from "@/src/components/fall/RedFlagsView";
import ReviewView from "@/src/components/fall/ReviewView";
import SafetyView from "@/src/components/fall/SafetyView";
import UrgentFlow from "@/src/components/fall/UrgentFlow";
import WelcomeView from "@/src/components/fall/WelcomeView";
import ErrorDialog from "@/src/components/ui/ErrorDialog";
import KeyboardScrollView from "@/src/components/ui/keyboard-scroll-view";
import QueryError from "@/src/components/ui/query-error";
import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";
import {
  buildSubmitBody,
  classifySubmitError,
  createRunnerReducer,
  evaluateRedFlags,
  FgConfigError,
  initialRunnerState,
  itemStep,
  missingRequired,
  progressFor,
  redFlagsDue,
  safetyText,
  stepItemId,
  toDraft,
  UNKNOWN,
  unansweredItems,
  type FgConfig,
  type RunnerState,
  type SubmitBody,
} from "@/src/domain/fallguard";
import {
  useDiscardFallguardDraft,
  useFallguardConfig,
  useFallguardDraft,
  useServerDraftAutosave,
  useSubmitFallguard,
  useSubmitKey,
} from "@/src/hooks/useFallguard";
import { useMe } from "@/src/hooks/queries";
import type { ScreenParamLists } from "@/src/navigation/Navigations";
import { fallguardDraftStorage } from "@/src/services/fallguardDraft";

type Props = StackScreenProps<ScreenParamLists, "FallAssessment">;

/** Loads the server's questionnaire, then runs it. Nothing about a question is written in the app. */
const FallAssessment: React.FC<Props> = ({ navigation, route }) => {
  const config = useFallguardConfig();
  const resume = route.params?.resume === true;
  const draft = useFallguardDraft(config.data?.questionnaireVersion);
  if (config.data) {
    // "Continue my assessment": wait for the saved draft, then start the run from it.
    if (resume && draft.isLoading) return <View style={styles.screen} />;
    return <Runner config={config.data} initial={resume && draft.data ? draft.data.state : initialRunnerState} navigation={navigation} />;
  }
  const updateNeeded = config.error instanceof FgConfigError && config.error.reason === "update";
  return (
    <View style={styles.screen}>
      <FallHeader onBack={() => navigation.goBack()} onHelp={() => navigation.navigate("FallUrgent")} />
      <View style={styles.content}>
        {updateNeeded ? (
          <Text>This version of the app cannot run the current FallGuard questions. Please update the Oakly app, then try again.</Text>
        ) : config.isError ? (
          <QueryError what="the questions" error={config.error} onRetry={() => void config.refetch()} />
        ) : (
          <Text color={theme.colors.textLight}>Loading the questions…</Text>
        )}
      </View>
    </View>
  );
};

const Runner: React.FC<{ config: FgConfig; initial: RunnerState; navigation: Props["navigation"] }> = ({ config, initial, navigation }) => {
  const client = useQueryClient();
  const me = useMe().data;
  const userId = me?.id;
  const reduce = useMemo(() => createRunnerReducer(config), [config]);
  const [state, dispatch] = useReducer(reduce, initial);
  const submit = useSubmitFallguard();
  const [help, setHelp] = useState(false);
  const [dismissed, setDismissed] = useState("");
  const [safety, setSafety] = useState(false);
  const [dialog, setDialog] = useState<string | null>(null);

  // Autosave after every change, on this phone (handover section 10). An under-60 run is not kept.
  useEffect(() => {
    if (!userId || state.stage !== "flow" || state.step === "referral") return;
    void fallguardDraftStorage.save(toDraft(state, userId, config.questionnaireVersion));
  }, [state, userId, config.questionnaireVersion]);

  // The same state, to the server a moment after the last change, so the draft follows the person to another phone. Not for an under-60 run.
  useServerDraftAutosave(state, config.questionnaireVersion, Boolean(userId));
  const discardDraft = useDiscardFallguardDraft();

  // The red-flag check, on every change, with no network (SR-1). Red flags only count once A7 asked them.
  const outcome = useMemo(
    () => evaluateRedFlags(redFlagsDue(state.answers) ? state.redFlags : {}, state.answers.C5),
    [state.answers, state.redFlags],
  );
  const signature = outcome.triggered.join(",");
  const showUrgent = help || (outcome.urgent && dismissed !== signature);

  // One Idempotency-Key per set of answers: pressing Submit again (a retry, a double tap, the safety screen's "Try again") reuses it, so
  // the server returns the first result instead of storing a second one. Changing an answer makes a new key.
  const submitBody = buildSubmitBody(config, state.dob, state.answers, state.redFlags);
  const submitKey = useSubmitKey(JSON.stringify(submitBody));

  const contact = me?.patient?.emergency_contact_phone
    ? { name: me.patient.emergency_contact_name ?? "my emergency contact", phone: me.patient.emergency_contact_phone }
    : null;

  const goBack = () => {
    if (state.stage === "welcome" && state.welcome === 0) return navigation.goBack();
    if (state.stage === "welcome") return dispatch({ type: "welcomeBack" });
    if (safety) return setSafety(false);
    dispatch({ type: "back" });
  };

  // Android's Back button does what the on-screen Back does (one question back). It used to leave the questionnaire from any
  // question. While the urgent screen or a dialog is up it keeps its normal job.
  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (showUrgent || dialog) return false;
      goBack();
      return true;
    });
    return () => subscription.remove();
  });

  if (showUrgent) {
    return (
      <UrgentFlow
        triggered={outcome.triggered}
        c5={state.answers.C5}
        message={config.messages["urgent.message"]}
        emergencyNumber={config.emergencyNumber}
        contact={contact}
        continueLabel="I have read this"
        onContinue={() => {
          setHelp(false);
          setDismissed(signature);
        }}
      />
    );
  }

  const items = new Map(config.items.map((i) => [i.id, i]));
  const body: SubmitBody = submitBody;

  const send = () => {
    if (submit.isPending) return;
    setSafety(false);
    submit.mutate({ body, key: submitKey() }, {
      onSuccess: (assessment) => navigation.replace("FallResult", { assessment, fresh: true }),
      onError: (error) => {
        const failure = classifySubmitError(error);
        switch (failure.kind) {
          case "safety":
            setSafety(true);
            return;
          case "dob":
            dispatch({ type: "goto", step: "dob" });
            break;
          case "item":
            if (items.has(failure.itemId)) dispatch({ type: "goto", step: itemStep(failure.itemId) });
            break;
          case "reload":
            // The questionnaire changed under the person: the saved answers cannot match, so they go and the questions load again.
            void discardDraft();
            dispatch({ type: "reset" });
            void client.invalidateQueries({ queryKey: ["fallguard", "config"] });
            break;
          case "consent":
            // SR-10: the server wants an active consent (never given, withdrawn, or the text changed). The answers stay on this screen
            // and in the draft; after the consent screen the person is back here and presses Submit again.
            navigation.navigate("FallConsent", { then: "back" });
            return;
          case "signin":
            setDialog(messageForError(error));
            return;
          case "wait":
          case "message":
            break;
        }
        setDialog("message" in failure ? failure.message : messageForError(error));
      },
    });
  };

  const itemId = stepItemId(state.step);
  const item = itemId ? items.get(itemId) : undefined;

  const content = () => {
    if (safety) {
      return (
        <SafetyView
          message={safetyText(config.messages)}
          emergencyNumber={config.emergencyNumber}
          retrying={submit.isPending}
          onRetry={send}
          onBack={() => setSafety(false)}
        />
      );
    }
    if (state.stage === "welcome") return <WelcomeView index={state.welcome} texts={config.welcome} onNext={() => dispatch({ type: "welcomeNext" })} />;
    switch (state.step) {
      case "dob":
        return <DobView dob={state.dob} onChange={(dob) => dispatch({ type: "setDob", dob })} onNext={() => dispatch({ type: "next" })} />;
      case "referral":
        return (
          <ReferralView
            message={config.messages["referral.under60"]}
            onHelp={() => navigation.navigate("Contact")}
            onDone={() => {
              void discardDraft();
              navigation.navigate("Tabs", { tab: "fall", at: Date.now() });
            }}
          />
        );
      case "redflags":
        return (
          <RedFlagsView
            flags={config.redFlags}
            answers={state.redFlags}
            onAnswer={(id, value) => dispatch({ type: "redFlag", id, value })}
            onNext={() => dispatch({ type: "next" })}
          />
        );
      case "review":
        return (
          <ReviewView
            unanswered={unansweredItems(config, state.answers)}
            missingRequiredIds={missingRequired(config, state.answers).map((i) => i.id)}
            submitting={submit.isPending}
            onGoBack={(id) => dispatch({ type: "goto", step: itemStep(id) })}
            onSubmit={send}
          />
        );
      default:
        if (!item) return null;
        return (
          <QuestionView
            key={item.id}
            item={item}
            value={state.answers[item.id]}
            progress={progressFor(config, state.answers, state.step)}
            onChange={(value) => dispatch({ type: "answer", id: item.id, value })}
            onUnknown={() => {
              dispatch({ type: "answer", id: item.id, value: UNKNOWN });
              dispatch({ type: "next" });
            }}
            onNext={() => dispatch({ type: "next" })}
            onSkip={() => {
              dispatch({ type: "answer", id: item.id, value: undefined });
              dispatch({ type: "next" });
            }}
          />
        );
    }
  };

  return (
    <View style={styles.screen}>
      <FallHeader onBack={goBack} backDisabled={submit.isPending} onHelp={() => setHelp(true)} />
      <KeyboardScrollView contentContainerStyle={styles.content}>{content()}</KeyboardScrollView>
      <ErrorDialog visible={dialog !== null} title="Could not submit" message={dialog ?? ""} onClose={() => setDialog(null)} />
    </View>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.colors.white },
  content: { padding: theme.spacing.lg, paddingTop: theme.spacing.sm, paddingBottom: theme.spacing.xxl, gap: theme.spacing.md },
});

export type { RunnerState };
export default FallAssessment;
