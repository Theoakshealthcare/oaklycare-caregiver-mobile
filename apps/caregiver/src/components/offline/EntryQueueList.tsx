import React from "react";
import { Share, View } from "react-native";

import { Card } from "@/src/components/careplan/parts";
import Button from "@/src/components/ui/button";
import Notice from "@/src/components/ui/notice";
import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";
import {
  COPY_TEXT,
  REMOVE_FROM_PHONE,
  SAVED_ON_PHONE,
  SYNC_NOW,
  TRY_AGAIN,
  WAITING_FOR_CONNECTION,
  failedBanner,
  pendingBanner,
} from "@/src/offline/copy";
import type { QueuedEntry } from "@/src/offline/entryQueue";
import { formatStamp } from "@/src/utils/dates";

interface Props {
  entries: QueuedEntry[];
  onSyncNow: () => void;
  onRetry: (id: string) => void;
  onDismiss: (id: string) => void;
  /** Shown above a follow-up when the entry it continues is on screen. */
  testIDPrefix?: string;
}

/**
 * The entries a caregiver saved that are not in the record yet: "Saved on this phone, will sync" while they wait, and the plain
 * reason, with the text and a way to copy it, when the server refused one for good. Nothing here is ever dropped silently: a
 * failed entry stays until the caregiver removes it.
 */
const EntryQueueList: React.FC<Props> = ({ entries, onSyncNow, onRetry, onDismiss, testIDPrefix = "queue" }) => {
  const pending = entries.filter((e) => e.status === "pending");
  const failed = entries.filter((e) => e.status === "failed");
  if (entries.length === 0) return null;

  return (
    <View style={{ gap: theme.spacing.sm }} testID={`${testIDPrefix}-list`}>
      {pending.length > 0 ? (
        <View style={{ gap: theme.spacing.sm }}>
          <Notice testID={`${testIDPrefix}-pending-banner`} message={pendingBanner(pending.length)} />
          <Button testID={`${testIDPrefix}-sync-now`} title={SYNC_NOW} variant="outline" onPress={onSyncNow} />
        </View>
      ) : null}
      {pending.map((entry) => (
        <Card key={entry.id} testID={`${testIDPrefix}-pending-${entry.id}`}>
          <Text variant="small">{entry.text}</Text>
          <Text variant="caption" color={theme.colors.warningText}>
            {entry.attempts > 0 ? WAITING_FOR_CONNECTION : SAVED_ON_PHONE}
          </Text>
          <Text variant="caption" color={theme.colors.textLight}>
            {formatStamp(entry.clientCreatedAt)}
          </Text>
        </Card>
      ))}

      {failed.length > 0 ? <Notice testID={`${testIDPrefix}-failed-banner`} message={failedBanner(failed.length)} /> : null}
      {failed.map((entry) => (
        <Card key={entry.id} testID={`${testIDPrefix}-failed-${entry.id}`}>
          <Text variant="small" color={theme.colors.errorText} testID={`${testIDPrefix}-failed-reason-${entry.id}`}>
            {entry.failure?.message}
          </Text>
          <Text variant="small">{entry.text}</Text>
          <Text variant="caption" color={theme.colors.textLight}>
            {`Written ${formatStamp(entry.clientCreatedAt)}`}
          </Text>
          <Button
            testID={`${testIDPrefix}-copy-${entry.id}`}
            title={COPY_TEXT}
            variant="outline"
            onPress={() => void Share.share({ message: entry.text })}
          />
          <Button testID={`${testIDPrefix}-retry-${entry.id}`} title={TRY_AGAIN} variant="outline" onPress={() => onRetry(entry.id)} />
          <Button testID={`${testIDPrefix}-remove-${entry.id}`} title={REMOVE_FROM_PHONE} variant="outline" onPress={() => onDismiss(entry.id)} />
        </Card>
      ))}
    </View>
  );
};

export default EntryQueueList;
