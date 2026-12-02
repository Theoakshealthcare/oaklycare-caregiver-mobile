import { useMutation, useQueryClient } from "@tanstack/react-query";
import * as DocumentPicker from "expo-document-picker";
import React, { useState } from "react";
import { Alert, View } from "react-native";

import { messageForError } from "@/src/api/errors";
import { queryKeys } from "@/src/api/keys";
import Button from "@/src/components/ui/button";
import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";
import { useMyDocuments } from "@/src/hooks/queries";
import { caregiverService } from "@/src/services/caregiver.service";

/** The words for a licence's state (`GET /caregiver/documents`, `requirements[].status`). */
export function documentStatusLabel(status: string): string {
  switch (status) {
    case "verified":
      return "Verified";
    case "pending":
      return "Waiting for review";
    case "rejected":
      return "Not accepted: upload it again";
    case "missing":
      return "Not uploaded yet";
    case "not_required":
      return "Not needed";
    default:
      return status;
  }
}

const COLOR: Record<string, string> = {
  verified: theme.colors.success,
  pending: theme.colors.primary,
  rejected: theme.colors.error,
  missing: theme.colors.warningText,
  not_required: theme.colors.textLight,
};

/** A required licence the caregiver can still send from this screen: never sent, or refused (CG-J). */
export const canUploadFromStatus = (item: { licence_required: boolean; status: string }): boolean =>
  item.licence_required && (item.status === "missing" || item.status === "rejected");

/**
 * Per role the caregiver applies as: the licence asked for and where it stands, with the reviewer's reason when one was refused.
 * A required licence that is missing or refused has its own Upload button (CG-J, owner 2026-12-02): accounts that went through
 * setup without one were stuck here with "Not uploaded yet" and nothing to tap.
 */
const DocumentsChecklist: React.FC = () => {
  const { data } = useMyDocuments();
  const queryClient = useQueryClient();
  const [uploading, setUploading] = useState<string | null>(null);
  const upload = useMutation({
    mutationFn: ({ role, file }: { role: string; file: DocumentPicker.DocumentPickerAsset }) =>
      caregiverService.uploadDocument({ uri: file.uri, name: file.name, mimeType: file.mimeType }, "license", { serviceType: role }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.myDocuments });
      await queryClient.invalidateQueries({ queryKey: queryKeys.verificationStatus });
      Alert.alert("Uploaded", "Your document was uploaded. An admin will review it.");
    },
    onError: (error) => Alert.alert("Upload failed", messageForError(error)),
    onSettled: () => setUploading(null),
  });
  const pick = async (role: string) => {
    const result = await DocumentPicker.getDocumentAsync({ type: ["application/pdf", "image/*"], copyToCacheDirectory: true });
    const file = result.canceled ? undefined : result.assets[0];
    if (!file) return;
    setUploading(role);
    upload.mutate({ role, file });
  };
  if (!data || data.requirements.length === 0) return null;
  const rejected = data.documents.filter((d) => d.verification_status === "rejected" && d.rejection_reason);
  return (
    <View testID="status-documents" style={{ gap: 10, backgroundColor: theme.colors.background, padding: 16, borderRadius: 12 }}>
      <Text variant="body" weight="bold">
        Your documents
      </Text>
      {data.requirements.map((item) => (
        <View key={item.service_type} testID={`doc-${item.service_type}`}>
          <Text variant="body">{item.licence_label}</Text>
          <Text variant="small" color={COLOR[item.status] ?? theme.colors.textLight}>
            {item.label}: {documentStatusLabel(item.status)}
          </Text>
          {canUploadFromStatus(item) ? (
            <Button
              variant="outline"
              title={`Upload ${item.licence_label}`}
              testID={`status-upload-${item.service_type}`}
              loading={uploading === item.service_type}
              disabled={uploading !== null}
              onPress={() => void pick(item.service_type)}
              style={{ marginTop: 8 }}
            />
          ) : null}
        </View>
      ))}
      {rejected.map((d) => (
        <Text key={d.id} variant="small" color={theme.colors.textLight}>
          {d.document_name}: {d.rejection_reason}
        </Text>
      ))}
    </View>
  );
};

export default DocumentsChecklist;
