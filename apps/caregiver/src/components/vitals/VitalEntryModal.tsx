import React, { useState } from "react";
import { Modal, Pressable, View } from "react-native";
import { Feather } from "@expo/vector-icons";

import { ApiError, messageForError } from "@/src/api/errors";
import Button from "@/src/components/ui/button";
import Input from "@/src/components/ui/input";
import KeyboardInsetView from "@/src/components/ui/keyboard-inset-view";
import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";
import { useCreateVital, useMe } from "@/src/hooks/queries";
import { useEntryQueue } from "@/src/hooks/useEntryQueue";
import { currentOwnerId } from "@/src/offline";
import { classifyFailure } from "@/src/offline/explainFailure";
import { newEntryId } from "@/src/offline/entryQueue";
import {
  GLUCOSE_CONTEXTS,
  GLUCOSE_CONTEXT_LABEL,
  VITALS_UNAVAILABLE_HINT,
  buildVitalInput,
  isVitalsAccessDenied,
  kindInfo,
  type GlucoseContext,
  type VitalKind,
} from "@/src/vitals/vitalsModel";

const Chip: React.FC<{ label: string; selected: boolean; onPress: () => void; testID?: string }> = ({ label, selected, onPress, testID }) => (
  <Pressable
    testID={testID}
    accessibilityRole="button"
    accessibilityState={{ selected }}
    onPress={onPress}
    style={{
      paddingVertical: theme.spacing.sm,
      paddingHorizontal: theme.spacing.md,
      borderRadius: theme.borderRadius.round,
      backgroundColor: selected ? theme.colors.primary : theme.colors.soft,
    }}
  >
    <Text variant="small" weight="medium" color={selected ? theme.colors.white : theme.colors.text}>
      {label}
    </Text>
  </Pressable>
);

/** The popup always records a NEW reading, so its button says so (CG-AF; Figma said "Update Blood Pressure"). */
export const SAVE_READING = "Save Reading";

/** The "Update ..." popup of the design: one vital, one reading, saved to the patient's record. */
const VitalEntryModal: React.FC<{
  kind: VitalKind;
  patientId: string;
  onClose: () => void;
  /** `queued` is true when the phone had no connection: the reading waits on the phone and syncs by itself. */
  onSaved: (kind: VitalKind, queued: boolean) => void;
}> = ({ kind, patientId, onClose, onSaved }) => {
  const info = kindInfo(kind);
  const me = useMe();
  const create = useCreateVital();
  const queue = useEntryQueue("vital", patientId);

  const [value, setValue] = useState("");
  const [diastolic, setDiastolic] = useState("");
  const [unit, setUnit] = useState(info.units[0]);
  const [context, setContext] = useState<GlucoseContext | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  // An old error ("must be between 50 and 260") must not stay on screen once the caregiver is correcting the reading.
  const edit = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setError(null);
  };

  const save = () => {
    const userId = me.data?.id ?? currentOwnerId();
    if (!userId) {
      setError("We couldn't confirm your account. Please try again in a moment.");
      return;
    }
    const built = buildVitalInput(kind, { value, diastolic, unit, glucoseContext: context });
    if (!built.ok) {
      setError(built.error);
      return;
    }
    setError(null);
    // Online first, so the server's own checks (a reading out of range, no visit in progress) show right here. The idempotency
    // key is minted once: if the connection drops mid-request, the retry from the queue cannot record the reading twice.
    const entryId = newEntryId();
    const clientCreatedAt = new Date().toISOString();
    const input = { patientId, recordedByUserId: userId, ...built.input };
    create.mutate(
      { ...input, entry: { clientEntryId: entryId, clientCreatedAt } },
      {
        onSuccess: () => onSaved(kind, false),
        onError: (e) => {
          // No connection (or a server outage): keep the reading on the phone and sync it later. Any other refusal is final.
          if (classifyFailure(e).kind === "transient" && !(e instanceof ApiError && e.status === 401)) {
            void queue
              .save({ id: entryId, label: `${info.heading} reading`, text: `${info.heading}: ${built.input.value} ${built.input.unit}`.trim(), payload: { vital: input } })
              .then((saved) => (saved ? onSaved(kind, true) : setError("We couldn't save this on your phone. Please try again.")))
              .catch(() => setError("We couldn't save this on your phone. Please try again."));
            return;
          }
          setError(isVitalsAccessDenied(e) ? VITALS_UNAVAILABLE_HINT : messageForError(e));
        },
      },
    );
  };

  const ICON = 72;
  const fieldLabel =
    kind === "blood_pressure"
      ? `Enter Blood Pressure (${info.units[0]})`
      : kind === "temperature"
        ? `Temperature Reading (${info.units.join(" / ")})`
        : `Enter ${info.heading} (${unit})`;

  return (
    <Modal transparent animationType="fade" visible onRequestClose={onClose}>
      <KeyboardInsetView outsideAppRoot style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "center", padding: theme.spacing.md }}>
        <View style={{ backgroundColor: theme.colors.white, borderRadius: theme.borderRadius.xxl, padding: theme.spacing.lg, gap: theme.spacing.md }}>
          <Pressable accessibilityRole="button" onPress={onClose} style={{ flexDirection: "row", alignItems: "center", gap: theme.spacing.xs, alignSelf: "flex-start" }} testID="entry-close">
            <Feather name="x-circle" size={18} color={theme.colors.textLight} />
            <Text variant="small" color={theme.colors.textLight}>
              Close
            </Text>
          </Pressable>

          {/* The round icon floats above the card's top edge, to the right of Close (Figma). */}
          <View
            testID="entry-icon"
            style={{
              position: "absolute",
              top: -ICON / 2,
              alignSelf: "center",
              width: ICON,
              height: ICON,
              borderRadius: ICON / 2,
              backgroundColor: theme.colors.white,
              borderWidth: 1,
              borderColor: theme.colors.border,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Feather name={info.icon} size={30} color={theme.colors.primary} />
          </View>

          <View style={{ alignItems: "center", gap: theme.spacing.xs }}>
            <Text variant="h3" weight="bold" color={theme.colors.primary} testID="entry-title">
              {info.heading}
            </Text>
            <Text variant="caption" color={theme.colors.text} testID="entry-subtitle">
              {info.entrySubtitle}
            </Text>
          </View>

          {kind === "blood_pressure" ? (
            <View style={{ gap: theme.spacing.sm }}>
              <Text variant="small" weight="medium" testID="entry-label">
                {fieldLabel}
              </Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: theme.spacing.sm }}>
                <Input
                  containerStyle={{ flex: 1 }}
                  placeholder="120"
                  keyboardType="number-pad"
                  value={value}
                  onChangeText={edit(setValue)}
                  testID="entry-systolic"
                  accessibilityLabel="Top number (mmHg)"
                />
                <Text variant="h3">/</Text>
                <Input
                  containerStyle={{ flex: 1 }}
                  placeholder="80"
                  keyboardType="number-pad"
                  value={diastolic}
                  onChangeText={edit(setDiastolic)}
                  testID="entry-diastolic"
                  accessibilityLabel="Bottom number (mmHg)"
                />
              </View>
            </View>
          ) : (
            <Input label={fieldLabel} placeholder="0" keyboardType="decimal-pad" value={value} onChangeText={edit(setValue)} testID="entry-value" />
          )}

          {info.units.length > 1 ? (
            <View style={{ flexDirection: "row", gap: theme.spacing.sm }}>
              {info.units.map((u) => (
                <Chip key={u} label={u} selected={unit === u} onPress={() => edit(setUnit)(u)} testID={`unit-${u}`} />
              ))}
            </View>
          ) : null}

          {kind === "blood_glucose" ? (
            <View style={{ gap: theme.spacing.sm }}>
              <Text variant="small" color={theme.colors.textLight}>
                When was it taken? (optional)
              </Text>
              <View style={{ flexDirection: "row", gap: theme.spacing.sm, flexWrap: "wrap" }}>
                {GLUCOSE_CONTEXTS.map((c) => (
                  <Chip
                    key={c}
                    label={`${c} · ${GLUCOSE_CONTEXT_LABEL[c]}`}
                    selected={context === c}
                    onPress={() => edit(setContext)(context === c ? undefined : c)}
                    testID={`context-${c}`}
                  />
                ))}
              </View>
            </View>
          ) : null}

          {error ? (
            <Text variant="small" color={theme.colors.errorText} testID="entry-error">
              {error}
            </Text>
          ) : null}

          <Button title={SAVE_READING} onPress={save} loading={create.isPending} style={{ borderRadius: theme.borderRadius.round }} />
        </View>
      </KeyboardInsetView>
    </Modal>
  );
};

export default VitalEntryModal;
