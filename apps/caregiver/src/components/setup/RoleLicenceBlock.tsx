import React from "react";
import { TouchableOpacity, View } from "react-native";

import FieldLabel from "@/src/components/ui/field-label";
import Input from "@/src/components/ui/input";
import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";
import type { RoleOption } from "@/src/services/caregiver.service";

export interface LicenceDetails {
  issuingBody: string;
  referenceNumber: string;
}

interface Props {
  role: RoleOption;
  details: LicenceDetails;
  onChange: (details: LicenceDetails) => void;
  /** File names already uploaded for this role in this session. */
  uploadedNames: string[];
  uploading: boolean;
  onUpload: () => void;
}

/** The title of a role's document block: the server's wording for the licence, else a plain fallback. */
export function licenceTitle(role: RoleOption): string {
  return role.licenceLabel ?? `${role.label} licence`;
}

/** The roles that get a document block: every chosen role, in the order the server lists them. */
export function rolesNeedingDocuments(chosen: string[], options: RoleOption[]): RoleOption[] {
  return options.filter((o) => chosen.includes(o.value));
}

/**
 * One role's document block on setup step 2: the licence the server asks for (its own wording; the app names no
 * regulator), who issued it and its number as typed, and the upload. A role that needs no licence says the upload is
 * optional.
 */
const RoleLicenceBlock: React.FC<Props> = ({ role, details, onChange, uploadedNames, uploading, onUpload }) => (
  <View style={{ gap: 12 }} testID={`licence-${role.value}`}>
    <View>
      <FieldLabel>{licenceTitle(role)}</FieldLabel>
      <Text variant="small" color={theme.colors.textLight}>
        {role.licenceRequired ? `Required to apply as ${role.label}.` : `Optional for ${role.label}.`}
      </Text>
    </View>
    <Input
      label={role.issuingBodyLabel}
      placeholder={role.issuingBodyLabel}
      value={details.issuingBody}
      onChangeText={(issuingBody) => onChange({ ...details, issuingBody })}
      maxLength={120}
    />
    <Input
      label={role.referenceNumberLabel}
      placeholder={role.referenceNumberLabel}
      value={details.referenceNumber}
      onChangeText={(referenceNumber) => onChange({ ...details, referenceNumber })}
      maxLength={80}
      autoCapitalize="characters"
    />
    <TouchableOpacity
      onPress={onUpload}
      disabled={uploading}
      testID={`upload-${role.value}`}
      style={{
        borderWidth: 1,
        borderColor: theme.colors.primary,
        borderStyle: "dashed",
        borderRadius: 16,
        minHeight: 48,
        paddingVertical: 12,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text variant="body" color={theme.colors.textLight}>
        {uploading ? "Uploading..." : `Upload ${licenceTitle(role)}`}
      </Text>
    </TouchableOpacity>
    {uploadedNames.map((name, index) => (
      <Text key={`${name}-${index}`} variant="small" color={theme.colors.success}>
        ✓ {name}
      </Text>
    ))}
  </View>
);

export default RoleLicenceBlock;
