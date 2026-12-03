import React, { useState } from "react";
import { Pressable, RefreshControl, View } from "react-native";
import type { StackScreenProps } from "@react-navigation/stack";

import { ApiError, messageForError } from "@/src/api/errors";
import ScreenShell from "@/src/components/account/ScreenShell";
import { EmptyState, ErrorState, LoadingState } from "@/src/components/account/StateViews";
import Button from "@/src/components/ui/button";
import ConfirmDialog from "@/src/components/ui/confirm-dialog";
import Input from "@/src/components/ui/input";
import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";
import {
  canChangeLevel,
  changeLine,
  choosableTiers,
  confirmCopy,
  draftProblem,
  EMPTY_DRAFT,
  REFUSAL_FALLBACK,
  refusalCode,
  refusalMessage,
  ROLE_LABEL,
  TIER_STYLES,
  type ClientResult,
  type ReviewDraft,
  type ReviewRow,
} from "@/src/fallguard/reviewModel";
import { useClientResult, useSendReview } from "@/src/hooks/useFallguardReview";
import type { ScreenParamLists } from "@/src/navigation/Navigations";
import { formatVisitTime } from "@/src/utils/dates";

type Props = StackScreenProps<ScreenParamLists, "FallGuardReview">;

const Card: React.FC<{ children: React.ReactNode; testID?: string }> = ({ children, testID }) => (
  <View
    testID={testID}
    style={{ backgroundColor: theme.colors.white, ...theme.shadows.small, shadowOpacity: 0.08, borderRadius: theme.borderRadius.xl, padding: theme.spacing.md, gap: theme.spacing.sm, marginTop: theme.spacing.md }}
  >
    {children}
  </View>
);

const when = (iso: string): string => (iso ? formatVisitTime(iso) : "");

/** One choice of a list (radio): a tier or a reason. */
const Choice: React.FC<{ label: string; selected: boolean; color?: string; onPress: () => void; testID?: string }> = ({ label, selected, color, onPress, testID }) => (
  <Pressable
    testID={testID}
    accessibilityRole="radio"
    accessibilityState={{ selected }}
    accessibilityLabel={label}
    onPress={onPress}
    style={{
      flexDirection: "row",
      alignItems: "center",
      gap: theme.spacing.sm,
      padding: theme.spacing.md,
      borderRadius: theme.borderRadius.xl,
      borderWidth: 1.5,
      borderColor: selected ? theme.colors.primary : theme.colors.border,
      backgroundColor: selected ? theme.colors.primaryLight : theme.colors.white,
    }}
  >
    <View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: selected ? theme.colors.primary : theme.colors.border, alignItems: "center", justifyContent: "center" }}>
      {selected ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: theme.colors.primary }} /> : null}
    </View>
    <Text variant="body" weight={selected ? "bold" : "regular"} color={color} style={{ flex: 1 }}>
      {label}
    </Text>
  </Pressable>
);

const ReviewLine: React.FC<{ row: ReviewRow }> = ({ row }) => (
  <Card testID={`review-${row.id}`}>
    <Text variant="small" weight="bold">
      {row.current ? "Current review" : "Earlier review"}: {changeLine(row.previousTier, row.tier)}
    </Text>
    <Text variant="small">{row.reason}</Text>
    <Text variant="small" color={theme.colors.textLight}>
      {row.note}
    </Text>
    <Text variant="small" color={theme.colors.textLight}>
      {[row.clinicianName, ROLE_LABEL[row.clinicianRole] ?? row.clinicianRole, when(row.createdAt)].filter(Boolean).join(" · ")}
    </Text>
  </Card>
);

const Form: React.FC<{ result: ClientResult; draft: ReviewDraft; onChange: (d: ReviewDraft) => void; error: string | null }> = ({ result, draft, onChange, error }) => (
  <View style={{ gap: theme.spacing.md, marginTop: theme.spacing.md }}>
    <Text variant="body" weight="bold">
      New risk level
    </Text>
    {choosableTiers(result).map((t) => (
      <Choice key={t} testID={`tier-${t}`} label={TIER_STYLES[t].label} color={TIER_STYLES[t].color} selected={draft.tier === t} onPress={() => onChange({ ...draft, tier: t })} />
    ))}
    {result.lowestAllowedTier && result.lowestAllowedTier !== "LOW" ? (
      <Text variant="small" color={theme.colors.textLight}>
        {`The safety check sets ${TIER_STYLES[result.lowestAllowedTier].label.toLowerCase()} as the lowest level for this client.`}
      </Text>
    ) : null}
    <Text variant="body" weight="bold">
      Why
    </Text>
    {result.reasons.map((r) => (
      <Choice key={r.code} testID={`reason-${r.code}`} label={r.label} selected={draft.reasonCode === r.code} onPress={() => onChange({ ...draft, reasonCode: r.code })} />
    ))}
    <Input
      testID="review-note"
      label="Note"
      value={draft.note}
      onChangeText={(note) => onChange({ ...draft, note })}
      multiline
      maxLength={result.noteMax + 50}
      placeholder="Say what you found. Your client cannot see this note."
      inputStyle={{ minHeight: 96, textAlignVertical: "top" }}
    />
    <Text variant="small" color={draft.note.trim().length > result.noteMax ? theme.colors.errorText : theme.colors.textLight} testID="review-note-count">
      {`${draft.note.trim().length} of ${result.noteMax} characters. Your client cannot see this note.`}
    </Text>
    {error ? (
      <Text variant="small" color={theme.colors.errorText} accessibilityRole="alert" testID="review-error">
        {error}
      </Text>
    ) : null}
  </View>
);

const FallGuardReview: React.FC<Props> = ({ route }) => {
  const { patientId, patientName } = route.params;
  const query = useClientResult(patientId);
  const send = useSendReview(patientId);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<ReviewDraft>(EMPTY_DRAFT);
  const [confirming, setConfirming] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const result = query.data;
  const change = (d: ReviewDraft) => {
    setDraft(d);
    setProblem(null);
    send.forget(); // a different review is a different key
    send.reset();
  };

  const body = () => {
    // A refusal (no visit any more, sharing withdrawn, no longer eligible) replaces anything already on screen: a result the server has
    // just refused is not kept in view from an earlier load.
    const refused = query.isError ? refusalMessage(query.error) : null;
    if (refused || (query.isError && !result)) {
      const message = refused;
      if (message) {
        return <EmptyState icon="lock" title="You cannot open this result" hint={message} />;
      }
      return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
    }
    if (!result) return <LoadingState testID="fallguard-loading" />;
    const shown = result.shownTier;
    const style = shown ? TIER_STYLES[shown] : null;
    const reviewed = result.reviews.length > 0;
    return (
      <>
        <Card testID="fallguard-result">
          <Text variant="small" color={theme.colors.textLight}>
            {`${result.patientName || patientName} · checked ${when(result.assessedAt)}`}
          </Text>
          {style ? (
            <Text variant="h2" weight="bold" color={style.color} accessibilityRole="header" testID="fallguard-tier">
              {style.label}
            </Text>
          ) : (
            <Text variant="body" weight="bold">
              No risk level (a client under 60 gets none).
            </Text>
          )}
          {result.score !== null ? (
            <Text variant="small" testID="fallguard-score">{`FallGuard score: ${result.score}`}</Text>
          ) : null}
          {reviewed && result.originalTier && shown ? (
            <Text variant="small" color={theme.colors.textLight} testID="fallguard-original">
              {result.originalTier === shown ? "Reviewed and kept at this level." : `FallGuard gave ${TIER_STYLES[result.originalTier].label.toLowerCase()}. Reviewed by a clinician.`}
            </Text>
          ) : null}
          {result.urgent ? (
            <Text variant="small" weight="bold" color={theme.colors.errorText}>
              This check showed a warning sign that needs help now.
            </Text>
          ) : null}
          {result.provisional ? (
            <Text variant="small" color={theme.colors.warningText}>
              Some answers were missing, so this level is provisional.
            </Text>
          ) : null}
        </Card>

        {result.why.length > 0 ? (
          <Card>
            <Text variant="body" weight="bold">
              Why this result
            </Text>
            {result.why.map((line) => (
              <Text key={line} variant="small">{`• ${line}`}</Text>
            ))}
          </Card>
        ) : null}

        {result.reviews.map((r) => (
          <ReviewLine key={r.id} row={r} />
        ))}

        {done ? (
          <Card testID="review-done">
            <Text variant="body" weight="bold" color={theme.colors.successTitle}>
              Review saved
            </Text>
            <Text variant="small">Your client has been told that a clinician reviewed their result.</Text>
          </Card>
        ) : null}

        {canChangeLevel(result) && !editing ? (
          <View style={{ marginTop: theme.spacing.lg }}>
            <Button
              title={reviewed ? "Review again" : "Change the risk level"}
              variant="outline"
              onPress={() => {
                setDone(false);
                setEditing(true);
              }}
            />
          </View>
        ) : null}

        {canChangeLevel(result) && editing ? (
          <>
            <Form result={result} draft={draft} onChange={change} error={problem} />
            <View style={{ gap: theme.spacing.sm, marginTop: theme.spacing.lg }}>
              <Button
                title="Review"
                loading={send.isPending}
                onPress={() => {
                  const issue = draftProblem(draft, result.noteMax);
                  setProblem(issue);
                  if (!issue) setConfirming(true);
                }}
              />
              <Button
                title="Cancel"
                variant="ghost"
                onPress={() => {
                  setEditing(false);
                  change(EMPTY_DRAFT);
                }}
              />
            </View>
          </>
        ) : null}
        {!canChangeLevel(result) ? (
          <Text variant="small" color={theme.colors.textLight} style={{ marginTop: theme.spacing.md }} testID="review-nothing-to-change">
            {result.canOverride
              ? "The safety check sets this as the highest level for this client, so there is nothing to change."
              : "This result has no risk level to review."}
          </Text>
        ) : null}

        {confirming && draft.tier && shown ? (
          <ConfirmDialog
            visible
            onClose={() => setConfirming(false)}
            {...confirmCopy(result.patientName || patientName || "your client", shown, draft.tier)}
            cancelLabel="No, go back"
            confirmLabel="Yes, review"
            confirmLoading={send.isPending}
            onConfirm={() => {
              if (!draft.tier || !draft.reasonCode) return;
              send.mutate(
                { assessmentId: result.assessmentId, body: { newTier: draft.tier, reasonCode: draft.reasonCode, note: draft.note.trim() } },
                {
                  onSuccess: () => {
                    setConfirming(false);
                    setEditing(false);
                    setDraft(EMPTY_DRAFT);
                    setDone(true);
                  },
                  onError: (error) => {
                    setConfirming(false);
                    const code = refusalCode(error);
                    if (code === "fallguard_not_latest" || code === "fallguard_patient_not_available" || code === "fallguard_consent_required" || code === "fallguard_clinician_not_eligible") {
                      void query.refetch();
                    }
                    setProblem(refusalMessage(error) ?? (error instanceof ApiError ? messageForError(error) : REFUSAL_FALLBACK));
                  },
                },
              );
            }}
          />
        ) : null}
      </>
    );
  };

  return (
    <ScreenShell
      title="FallGuard result"
      subtitle="Review the risk level"
      refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} />}
    >
      {body()}
    </ScreenShell>
  );
};

export default FallGuardReview;
