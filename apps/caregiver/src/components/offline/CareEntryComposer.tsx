import React, { useState } from "react";
import { Pressable, View } from "react-native";

import { FieldHint } from "@/src/components/careplan/parts";
import Button from "@/src/components/ui/button";
import Input from "@/src/components/ui/input";
import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";
import { useDraft } from "@/src/hooks/useDraft";
import { useEntryQueue } from "@/src/hooks/useEntryQueue";
import { DRAFT_BADGE, DRAFT_RESTORED, FOLLOW_UP_TO } from "@/src/offline/copy";
import type { EntryKind } from "@/src/offline/entryQueue";
import { formatStamp } from "@/src/utils/dates";

export interface FollowUp {
  id: string;
  snippet: string;
  createdAt: string;
}

interface Props {
  kind: EntryKind;
  /** The ordering scope: the visit, or the plan, the entries belong to. */
  scope: string;
  /** What the pending card is called. */
  label: string;
  /** Draft storage key; one per visit/plan/category, so two boxes never share a draft. */
  draftKey: string;
  placeholder: string;
  submitLabel: string;
  hint: string;
  validate: (text: string) => string | null;
  /** Extra values the sender needs (the note category). */
  payload?: Record<string, unknown>;
  followUp?: FollowUp | null;
  onClearFollowUp?: () => void;
  inputTestID: string;
  submitTestID: string;
  errorTestID: string;
  inputLabel: string;
  inputMinHeight?: number;
  /** The caller's own save, used while the phone has no stored sign-in (never in the app; keeps the box testable). */
  testIDPrefix?: string;
}

/**
 * The box a caregiver writes a care entry in. While typing, the draft is autosaved on the phone and marked "Draft, not saved to
 * the record". Save writes the entry to the phone's keychain first, then sends it; offline it waits in the queue and syncs by
 * itself. The box clears on Save, because the text is then safe in the queue, never lost.
 */
const CareEntryComposer: React.FC<Props> = ({
  kind, scope, label, draftKey, placeholder, submitLabel, hint, validate, payload = {}, followUp, onClearFollowUp,
  inputTestID, submitTestID, errorTestID, inputLabel, inputMinHeight = 100, testIDPrefix = "composer",
}) => {
  const draft = useDraft(draftKey);
  const queue = useEntryQueue(kind, scope);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    const problem = validate(draft.text);
    setError(problem);
    if (problem) return;
    setSaving(true);
    try {
      const entry = await queue.save({ label, text: draft.text.trim(), payload, addendumToId: followUp?.id ?? null });
      if (!entry) {
        setError("We couldn't confirm your account. Please try again in a moment.");
        return;
      }
      await draft.clear();
      onClearFollowUp?.();
    } catch {
      // The keychain refused: the text stays in the box and in the draft, nothing is lost.
      setError("We couldn't save this on your phone. Your text is still here; please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={{ gap: theme.spacing.sm }}>
      {followUp ? (
        <View testID={`${testIDPrefix}-follow-up`} style={{ backgroundColor: theme.colors.primaryLight, borderRadius: theme.borderRadius.lg, padding: theme.spacing.sm, gap: 2 }}>
          <Text variant="caption" weight="bold">
            {`${FOLLOW_UP_TO} ${formatStamp(followUp.createdAt)}`}
          </Text>
          <Text variant="caption" numberOfLines={2}>
            {followUp.snippet}
          </Text>
          <Pressable accessibilityRole="button" onPress={onClearFollowUp} testID={`${testIDPrefix}-follow-up-cancel`}>
            <Text variant="caption" color={theme.colors.primary}>
              Cancel follow-up
            </Text>
          </Pressable>
        </View>
      ) : null}
      <Input
        testID={inputTestID}
        accessibilityLabel={inputLabel}
        placeholder={placeholder}
        multiline
        inputStyle={{ minHeight: inputMinHeight, textAlignVertical: "top" }}
        value={draft.text}
        onChangeText={(value: string) => {
          setError(null);
          draft.setText(value);
        }}
        onBlur={() => void draft.flush()}
      />
      {draft.text.trim() ? (
        <Text variant="caption" color={theme.colors.warningText} testID={`${testIDPrefix}-draft-badge`}>
          {DRAFT_BADGE}
        </Text>
      ) : null}
      {draft.restored ? (
        <Text variant="caption" color={theme.colors.textLight} testID={`${testIDPrefix}-draft-restored`}>
          {DRAFT_RESTORED}
        </Text>
      ) : null}
      <Text variant="caption" color={theme.colors.textLight}>
        {hint}
      </Text>
      {error ? <FieldHint text={error} testID={errorTestID} /> : null}
      <Button testID={submitTestID} title={submitLabel} onPress={() => void submit()} loading={saving} />
    </View>
  );
};

export default CareEntryComposer;
