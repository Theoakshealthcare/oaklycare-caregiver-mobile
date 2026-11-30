import React, { useState } from "react";
import { View } from "react-native";
import type { StackScreenProps } from "@react-navigation/stack";

import { ApiError } from "@/src/api/errors";
import ScreenShell from "@/src/components/account/ScreenShell";
import { ErrorState, LoadingState } from "@/src/components/account/StateViews";
import { Card } from "@/src/components/careplan/parts";
import CareEntryComposer, { type FollowUp } from "@/src/components/offline/CareEntryComposer";
import EntryQueueList from "@/src/components/offline/EntryQueueList";
import Button from "@/src/components/ui/button";
import Notice from "@/src/components/ui/notice";
import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";
import {
  DOCUMENTATION_CLOSED,
  DOCUMENTATION_EMPTY,
  DOCUMENTATION_GONE,
  DOCUMENTATION_PERMANENT_HINT,
  DOCUMENTATION_PLACEHOLDER,
  DOCUMENTATION_SUBTITLE,
  DOCUMENTATION_TITLE,
  validateDocumentation,
} from "@/src/careplan/documentationCopy";
import { useEntryQueue } from "@/src/hooks/useEntryQueue";
import { useVisitDocumentation } from "@/src/hooks/useVisitDocumentation";
import { ADD_FOLLOW_UP, FOLLOW_UP_TO, OFFLINE_LIST_NOTICE } from "@/src/offline/copy";
import type { ScreenParamLists } from "@/src/navigation/Navigations";
import { formatStamp, formatUntil } from "@/src/utils/dates";

type Props = StackScreenProps<ScreenParamLists, "VisitDocumentation">;

/**
 * The caregiver's own documentation for a visit: any caregiver on the visit, not only a nurse. Private (the family never
 * sees it), append-only, and open while the visit is in progress and for 2 h after it (`can_add` / `closes_at`). After 24 h
 * the API answers 404 and the entries are no longer shown to the caregiver.
 */
const VisitDocumentation: React.FC<Props> = ({ route }) => {
  const { bookingId } = route.params;
  const query = useVisitDocumentation(bookingId);
  const queue = useEntryQueue("documentation", bookingId);
  const [followUp, setFollowUp] = useState<FollowUp | null>(null);

  // No connection and nothing cached: the caregiver can still write. The entry waits on the phone and syncs by itself; the
  // server decides about the window when it arrives, judging by the time the entry was written.
  const offlineNoList = query.isError && !query.data && query.error instanceof ApiError && query.error.status === 0;
  if (query.isError && !query.data && !offlineNoList) {
    const gone = query.error instanceof ApiError && query.error.status === 404;
    return (
      <ScreenShell title={DOCUMENTATION_TITLE}>
        {gone ? (
          <Text variant="body" color={theme.colors.textLight} testID="documentation-gone">
            {DOCUMENTATION_GONE}
          </Text>
        ) : (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )}
      </ScreenShell>
    );
  }
  if (!query.data && !offlineNoList) {
    return (
      <ScreenShell title={DOCUMENTATION_TITLE}>
        <LoadingState testID="documentation-loading" />
      </ScreenShell>
    );
  }

  const items = query.data?.items ?? [];
  const canAdd = query.data ? query.data.can_add : true;
  const closesAt = query.data?.closes_at ?? null;
  const open = canAdd;
  const byId = new Map(items.map((entry) => [entry.id, entry]));

  return (
    <ScreenShell title={DOCUMENTATION_TITLE} subtitle={DOCUMENTATION_SUBTITLE}>
      <View style={{ gap: theme.spacing.md }}>
        {offlineNoList ? <Notice testID="documentation-offline" message={OFFLINE_LIST_NOTICE} /> : null}
        {!open ? (
          <Notice testID="documentation-closed" message={DOCUMENTATION_CLOSED} />
        ) : closesAt ? (
          <Notice testID="documentation-window" message={`Visit complete. You can add entries until ${formatUntil(closesAt)}.`} />
        ) : null}

        {open ? (
          <CareEntryComposer
            kind="documentation"
            scope={bookingId}
            label={DOCUMENTATION_TITLE}
            draftKey={`documentation.${bookingId}`}
            placeholder={DOCUMENTATION_PLACEHOLDER}
            submitLabel="Save entry"
            hint={DOCUMENTATION_PERMANENT_HINT}
            validate={validateDocumentation}
            followUp={followUp}
            onClearFollowUp={() => setFollowUp(null)}
            inputTestID="documentation-input"
            submitTestID="documentation-submit"
            errorTestID="documentation-error"
            inputLabel="Your documentation"
            inputMinHeight={120}
            testIDPrefix="documentation"
          />
        ) : null}

        <EntryQueueList
          entries={queue.entries}
          onSyncNow={() => void queue.syncNow()}
          onRetry={(id) => void queue.retry(id)}
          onDismiss={(id) => void queue.dismiss(id)}
          testIDPrefix="documentation-queue"
        />

        {items.length === 0 ? (
          <Text variant="small" color={theme.colors.textLight} testID="documentation-empty">
            {DOCUMENTATION_EMPTY}
          </Text>
        ) : (
          items.map((entry) => (
            <Card key={entry.id} testID={`documentation-${entry.id}`}>
              {entry.addendum_to_id && byId.get(entry.addendum_to_id) ? (
                <Text variant="caption" color={theme.colors.textLight} testID={`documentation-link-${entry.id}`}>
                  {`${FOLLOW_UP_TO} ${formatStamp(byId.get(entry.addendum_to_id)?.created_at)}`}
                </Text>
              ) : null}
              <Text variant="small">{entry.body}</Text>
              <Text variant="caption" color={theme.colors.textLight} testID={`documentation-stamp-${entry.id}`}>
                {formatStamp(entry.created_at)}
              </Text>
              {open ? (
                <Button
                  testID={`documentation-follow-up-${entry.id}`}
                  title={ADD_FOLLOW_UP}
                  variant="outline"
                  onPress={() => setFollowUp({ id: entry.id, snippet: entry.body.slice(0, 120), createdAt: entry.created_at })}
                />
              ) : null}
            </Card>
          ))
        )}
      </View>
    </ScreenShell>
  );
};

export default VisitDocumentation;
