import React, { useEffect, useState } from "react";
import { View } from "react-native";

import { ApiError, messageForError } from "@/src/api/errors";
import { ErrorState, LoadingState } from "@/src/components/account/StateViews";
import { FieldHint } from "@/src/components/careplan/parts";
import CareEntryComposer, { type FollowUp } from "@/src/components/offline/CareEntryComposer";
import EntryQueueList from "@/src/components/offline/EntryQueueList";
import Button from "@/src/components/ui/button";
import Notice from "@/src/components/ui/notice";
import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";
import {
  NOTE_PERMANENT_HINT,
  VISIT_ONLY_HINT,
  formatStamp,
  isNoAccess,
  validateNote,
} from "@/src/careplan/carePlanModel";
import { queryKeys } from "@/src/api/keys";
import { useNotes } from "@/src/hooks/useCarePlanTasks";
import { useQueryClient } from "@tanstack/react-query";
import { useEntryQueue } from "@/src/hooks/useEntryQueue";
import { ADD_FOLLOW_UP, FOLLOW_UP_TO, OFFLINE_LIST_NOTICE } from "@/src/offline/copy";
import { formatUntil } from "@/src/utils/dates";
import type { CarePlan, NoteCategory } from "@/src/services/carePlans.service";

const COPY: Record<NoteCategory, { empty: string; placeholder: string; submit: string; label: string }> = {
  observation: {
    empty: "No notes yet.",
    placeholder: "Add Comments & Observation",
    submit: "Submit Observation",
    label: "Observation",
  },
  special_note: {
    empty: "No special notes yet.",
    placeholder: "Add a special note",
    submit: "Add Special Notes",
    label: "Special note",
  },
};

/**
 * One kind of note on a plan, newest first, with a box to add one. Notes are append-only (no edit, no delete) and
 * only a caregiver on their own in-progress visit can add one (`capabilities.can_add_observation`).
 */
const NotesSection: React.FC<{ plan: CarePlan; category: NoteCategory; onNoAccess: () => void }> = ({ plan, category, onNoAccess }) => {
  const copy = COPY[category];
  const client = useQueryClient();
  const notes = useNotes(plan.id, category);
  const queue = useEntryQueue("observation", plan.id);
  const [followUp, setFollowUp] = useState<FollowUp | null>(null);
  const canAdd = plan.capabilities.can_add_observation;
  const noAccess = notes.isError && isNoAccess(notes.error);
  const offlineNoList = notes.isError && !notes.data && notes.error instanceof ApiError && notes.error.status === 0;
  // This box only shows the entries of its own category that are waiting on the phone.
  const waiting = queue.entries.filter((e) => e.payload.category === category);

  useEffect(() => {
    if (noAccess) onNoAccess();
  }, [noAccess, onNoAccess]);

  // A note refused because the visit window or the plan closed: reload the plan so the box goes away.
  const closedCodes = waiting.filter((e) => e.failure?.code === "visit_not_in_progress" || e.failure?.code === "plan_not_editable").length;
  useEffect(() => {
    if (closedCodes > 0) void client.invalidateQueries({ queryKey: queryKeys.carePlan(plan.id) });
  }, [closedCodes, client, plan.id]);

  if (noAccess) return null;
  const items = notes.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <View testID={`notes-${category}`} style={{ gap: theme.spacing.sm }}>
      {plan.observations_close_at && canAdd ? (
        <Text variant="caption" color={theme.colors.warningText} testID={`notes-${category}-window`}>
          {`Visit complete. You can add notes until ${formatUntil(plan.observations_close_at)}.`}
        </Text>
      ) : null}
      {offlineNoList ? <Notice testID={`notes-${category}-offline`} message={OFFLINE_LIST_NOTICE} /> : null}
      {notes.isError && !notes.data && !offlineNoList ? (
        <ErrorState error={notes.error} onRetry={() => void notes.refetch()} />
      ) : !notes.data && !offlineNoList ? (
        <LoadingState testID={`notes-${category}-loading`} />
      ) : items.length === 0 ? (
        <Text variant="small" color={theme.colors.textLight} testID={`notes-${category}-empty`}>
          {copy.empty}
        </Text>
      ) : (
        items.map((note) => (
          <View key={note.id} testID={`note-${note.id}`} style={{ gap: 2 }}>
            <Text variant="small" weight="bold">
              {note.author.name}
            </Text>
            {note.addendum_to_id ? (
              <Text variant="caption" color={theme.colors.textLight} testID={`note-link-${note.id}`}>
                {`${FOLLOW_UP_TO} ${formatStamp(items.find((n) => n.id === note.addendum_to_id)?.created_at)}`.trim()}
              </Text>
            ) : null}
            <Text variant="small">{note.body}</Text>
            <Text variant="caption" color={theme.colors.textLight} testID={`note-stamp-${note.id}`}>
              {formatStamp(note.created_at)}
            </Text>
            {canAdd ? (
              <Button
                testID={`note-follow-up-${note.id}`}
                title={ADD_FOLLOW_UP}
                variant="outline"
                onPress={() => setFollowUp({ id: note.id, snippet: note.body.slice(0, 120), createdAt: note.created_at })}
              />
            ) : null}
          </View>
        ))
      )}
      {notes.hasNextPage ? (
        <Button
          testID={`notes-${category}-more`}
          title="Show older notes"
          variant="outline"
          onPress={() => void notes.fetchNextPage()}
          loading={notes.isFetchingNextPage}
        />
      ) : null}
      {notes.isFetchNextPageError ? <FieldHint text={messageForError(notes.error)} testID={`notes-${category}-more-error`} /> : null}

      <EntryQueueList
        entries={waiting}
        onSyncNow={() => void queue.syncNow()}
        onRetry={(id) => void queue.retry(id)}
        onDismiss={(id) => void queue.dismiss(id)}
        testIDPrefix={`notes-${category}-queue`}
      />

      {canAdd ? (
        <CareEntryComposer
          kind="observation"
          scope={plan.id}
          label={copy.label}
          draftKey={`observation.${plan.id}.${category}`}
          placeholder={copy.placeholder}
          submitLabel={copy.submit}
          hint={NOTE_PERMANENT_HINT}
          validate={validateNote}
          payload={{ category }}
          followUp={followUp}
          onClearFollowUp={() => setFollowUp(null)}
          inputTestID={`note-input-${category}`}
          submitTestID={`note-submit-${category}`}
          errorTestID={`note-error-${category}`}
          inputLabel={copy.label}
          inputMinHeight={80}
          testIDPrefix={`note-${category}`}
        />
      ) : plan.status === "active" ? (
        <Text variant="caption" color={theme.colors.textLight} testID={`notes-${category}-hint`}>
          {VISIT_ONLY_HINT}
        </Text>
      ) : null}
    </View>
  );
};

export default NotesSection;
