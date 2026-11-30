import React from "react";
import { View } from "react-native";

import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";
import { useMyDocuments } from "@/src/hooks/queries";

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

/** Per role the caregiver applies as: the licence asked for and where it stands, with the reviewer's reason when one was refused. */
const DocumentsChecklist: React.FC = () => {
  const { data } = useMyDocuments();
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
