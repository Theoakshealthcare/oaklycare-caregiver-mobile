import React, { useState } from "react";
import { Pressable, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import type { StackScreenProps } from "@react-navigation/stack";

import ScreenShell from "@/src/components/account/ScreenShell";
import EntryQueueList from "@/src/components/offline/EntryQueueList";
import Text from "@/src/components/ui/text";
import VitalEntryModal from "@/src/components/vitals/VitalEntryModal";
import { theme } from "@/src/constants/theme";
import { useEntryQueue } from "@/src/hooks/useEntryQueue";
import type { ScreenParamLists } from "@/src/navigation/Navigations";
import { SAVED_ON_PHONE } from "@/src/offline/copy";
import { VITAL_KINDS, type VitalKind } from "@/src/vitals/vitalsModel";

type Props = StackScreenProps<ScreenParamLists, "AddVitals">;

/** "Add Manual Vital Readings": with patients on WhatsApp, readings the caregiver takes are the main source. */
const AddVitals: React.FC<Props> = ({ route }) => {
  const { patientId, patientName } = route.params;
  const [open, setOpen] = useState<VitalKind | null>(null);
  const [saved, setSaved] = useState<VitalKind[]>([]);
  // Readings the phone could not send yet (no connection): they sync by themselves and are never edited or deleted.
  const [queuedKinds, setQueuedKinds] = useState<VitalKind[]>([]);
  const queue = useEntryQueue("vital", patientId);

  return (
    <ScreenShell title="Add Manual Vital Readings" subtitle={patientName}>
      {VITAL_KINDS.map((info) => (
        <Pressable
          key={info.kind}
          testID={`entry-row-${info.kind}`}
          accessibilityRole="button"
          onPress={() => setOpen(info.kind)}
          style={{ flexDirection: "row", alignItems: "center", gap: theme.spacing.md, paddingVertical: theme.spacing.md }}
        >
          <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: theme.colors.primaryLight, alignItems: "center", justifyContent: "center" }}>
            <Feather name={info.icon} size={20} color={theme.colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="body" weight="bold">
              {info.label}
            </Text>
            <Text variant="small" color={saved.includes(info.kind) ? theme.colors.primary : theme.colors.textLight} testID={`entry-hint-${info.kind}`}>
              {queuedKinds.includes(info.kind) ? SAVED_ON_PHONE : saved.includes(info.kind) ? "Saved" : info.entryHint}
            </Text>
          </View>
          <Feather name="plus" size={20} color={theme.colors.primary} />
        </Pressable>
      ))}

      <EntryQueueList
        entries={queue.entries}
        onSyncNow={() => void queue.syncNow()}
        onRetry={(id) => void queue.retry(id)}
        onDismiss={(id) => void queue.dismiss(id)}
        testIDPrefix="vitals-queue"
      />

      {open ? (
        <VitalEntryModal
          kind={open}
          patientId={patientId}
          onClose={() => setOpen(null)}
          onSaved={(kind, queued) => {
            setSaved((prev) => (prev.includes(kind) ? prev : [...prev, kind]));
            if (queued) setQueuedKinds((prev) => (prev.includes(kind) ? prev : [...prev, kind]));
            setOpen(null);
          }}
        />
      ) : null}
    </ScreenShell>
  );
};

export default AddVitals;
