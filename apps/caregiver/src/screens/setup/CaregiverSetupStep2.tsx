"use client"

import { useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { View, Alert } from "react-native"
import * as DocumentPicker from "expo-document-picker"

import { theme } from "@/src/constants/theme"
import Text from "@/src/components/ui/text"
import Button from "@/src/components/ui/button"
import KeyboardScrollView from "@/src/components/ui/keyboard-scroll-view"
import StepIndicator, { ONBOARDING_STEP } from "@/src/components/ui/step-indicator"
import Select from "@/src/components/ui/select"
import RoleLicenceBlock, {
  missingLicenceMessage,
  rolesMissingLicence,
  rolesNeedingDocuments,
  type LicenceDetails,
} from "@/src/components/setup/RoleLicenceBlock"
import HeaderBack from "@/src/components/back/HeaderBack"
import { globalStyles, FORM_PADDING } from "@/src/constants/styles"
import Navigation from "@/src/hooks/use-navigation"
import {
  caregiverService,
  type CaregiverProfileStep2,
  type DocumentUploadResponse,
  type PickedFile,
} from "@/src/services/caregiver.service"
import { useCaregiverProfile, useFormOptions, useMyDocuments } from "@/src/hooks/queries"
import { messageForError } from "@/src/api/errors"
import { queryKeys } from "@/src/api/keys"
import { kycEnabled } from "@/src/identity/config"

const CaregiverSetupStep2 = () => {
  const { navigation } = Navigation()
  const queryClient = useQueryClient()
  const { data: formOptions } = useFormOptions()
  const myDocuments = useMyDocuments()
  const { data: profile } = useCaregiverProfile()

  const [formData, setFormData] = useState({
    specialization: "",
    years_of_experience: 0,
    preferred_work_hours: "",
    service_areas: [] as string[],
  })

  // "I apply as": null until the caregiver touches it, so a saved choice (resume or edit) shows until then.
  const [chosenRoles, setChosenRoles] = useState<string[] | null>(null)
  const applyingAs = chosenRoles ?? profile?.applying_as ?? []

  // One licence block per chosen role: what the caregiver typed, and what they uploaded for it in this session.
  const [licenceDetails, setLicenceDetails] = useState<Record<string, LicenceDetails>>({})
  const [uploadedFiles, setUploadedFiles] = useState<Record<string, DocumentUploadResponse[]>>({})
  const [uploadingRole, setUploadingRole] = useState<string | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})

  const save = useMutation({
    mutationFn: (payload: CaregiverProfileStep2) => caregiverService.updateProfileStep2(payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.verificationStatus })
      await queryClient.invalidateQueries({ queryKey: queryKeys.caregiverProfile })
      // Onboarding goes on to identity verification (when it is switched on) and then to consent; when an
      // admin asked for changes there is no consent step in this stack, the caregiver returns to the status
      // screen to resubmit.
      const hasConsent = navigation.getState()?.routeNames.includes("ConsentScreen")
      navigation.navigate(hasConsent ? (kycEnabled() ? "IdentityVerification" : "ConsentScreen") : "VerificationStatus")
    },
    onError: (error) => Alert.alert("Error", messageForError(error)),
  })

  const upload = useMutation({
    mutationFn: ({ role, file }: { role: string; file: PickedFile }) => {
      const about = licenceDetails[role]
      return caregiverService.uploadDocument(file, "license", {
        serviceType: role,
        issuingBody: about?.issuingBody,
        referenceNumber: about?.referenceNumber,
      })
    },
    onSuccess: async (doc, { role }) => {
      setUploadedFiles((prev) => ({ ...prev, [role]: [...(prev[role] ?? []), doc] }))
      if (errors[`licence_${role}`]) setErrors((prev) => ({ ...prev, [`licence_${role}`]: "" }))
      await queryClient.invalidateQueries({ queryKey: queryKeys.myDocuments })
      Alert.alert("Uploaded", "Your document was uploaded. An admin will review it.")
    },
    onError: (error) => Alert.alert("Upload failed", messageForError(error)),
    onSettled: () => setUploadingRole(null),
  })

  const updateFormData = <K extends keyof typeof formData>(field: K, value: (typeof formData)[K]) => {
    setFormData((prev) => ({ ...prev, [field]: value }))
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: "" }))
    }
  }

  const handleFileUpload = async (role: string) => {
    const result = await DocumentPicker.getDocumentAsync({
      type: ["application/pdf", "image/*"],
      copyToCacheDirectory: true,
    })
    const file = result.canceled ? undefined : result.assets[0]
    if (!file) return
    setUploadingRole(role)
    upload.mutate({ role, file: { uri: file.uri, name: file.name, mimeType: file.mimeType } })
  }

  const handleSaveAndContinue = () => {
    const newErrors: Record<string, string> = {}
    if (!formData.specialization) newErrors.specialization = "Specialization is required"
    if (!formData.years_of_experience || formData.years_of_experience < 1) {
      newErrors.years_of_experience = "Years of experience is required"
    }
    if (!formData.preferred_work_hours) newErrors.preferred_work_hours = "Preferred work hours are required"
    if (applyingAs.length === 0) newErrors.applying_as = "Select at least one role"
    if (formData.service_areas.length === 0) newErrors.service_areas = "At least one service area is required"
    // CG-J (owner 2026-12-02): each chosen role that needs a licence has one before Save (the API accepted it without, and the
    // under-review screen then said "Not uploaded yet" with no way to fix it)
    const chosenRoles = rolesNeedingDocuments(applyingAs, formOptions?.roles ?? [])
    for (const role of rolesMissingLicence(chosenRoles, uploadedFiles, myDocuments.data?.documents)) {
      newErrors[`licence_${role.value}`] = missingLicenceMessage(role)
    }
    setErrors(newErrors)
    if (Object.keys(newErrors).length === 0) save.mutate({ ...formData, applying_as: applyingAs as CaregiverProfileStep2["applying_as"] })
  }

  const experienceOptions = Array.from({ length: 20 }, (_, i) => ({
    label: `${i + 1} year${i > 0 ? "s" : ""}`,
    value: (i + 1).toString(),
  }))

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.white }}>
      <KeyboardScrollView>
        <View style={[globalStyles.container, FORM_PADDING, { flex: 1, paddingTop: 16 }]}>
          {/* After an app reload the setup stack opens on this step, with no step 1 under it: Back then opens step 1 (CG-G). */}
          <HeaderBack onFallback={() => navigation.reset({ index: 0, routes: [{ name: "CaregiverSetupStep1" }] })} />

          <View style={{ marginTop: 22, marginBottom: 14 }}>
            <Text variant="page" weight="bold">
              Set up your Account
            </Text>

            <StepIndicator step={ONBOARDING_STEP.work} />

            <Text variant="subtitle" weight="bold" style={{ marginTop: 12 }}>
              Work & Experience
            </Text>
          </View>

          <View style={[globalStyles.column, { gap: 22 }]}>
            <Select
              containerStyle={{ marginBottom: 0 }}
              label="Select Specialization"
              placeholder="Select your Specialization"
              value={formData.specialization}
              onValueChange={(value) => updateFormData("specialization", String(value))}
              options={(formOptions?.specializations ?? []).map((spec) => ({ label: spec, value: spec }))}
              error={errors.specialization}
            />

            <Select
              containerStyle={{ marginBottom: 0 }}
              label="Select years of Experience"
              placeholder="Select Experience"
              value={formData.years_of_experience.toString()}
              onValueChange={(value) => updateFormData("years_of_experience", Number.parseInt(String(value), 10))}
              options={experienceOptions}
              error={errors.years_of_experience}
            />

            <Select
              containerStyle={{ marginBottom: 0 }}
              testID="apply-as"
              label="I apply as"
              placeholder="Select your role(s)"
              multiple
              values={applyingAs}
              onValuesChange={(roles) => {
                setChosenRoles(roles.map(String))
                if (errors.applying_as) setErrors((prev) => ({ ...prev, applying_as: "" }))
              }}
              options={(formOptions?.roles ?? []).map((role) => ({ label: role.label, value: role.value }))}
              error={errors.applying_as}
            />

            {rolesNeedingDocuments(applyingAs, formOptions?.roles ?? []).map((role) => (
              <RoleLicenceBlock
                key={role.value}
                role={role}
                details={licenceDetails[role.value] ?? { issuingBody: "", referenceNumber: "" }}
                onChange={(details) => setLicenceDetails((prev) => ({ ...prev, [role.value]: details }))}
                uploadedNames={(uploadedFiles[role.value] ?? []).map((file) => file.document_name)}
                uploading={uploadingRole === role.value}
                onUpload={() => void handleFileUpload(role.value)}
                error={errors[`licence_${role.value}`] || undefined}
              />
            ))}

            <Select
              containerStyle={{ marginBottom: 0 }}
              label="Select preferred work hours"
              placeholder="Select Work Hours"
              value={formData.preferred_work_hours}
              onValueChange={(value) => updateFormData("preferred_work_hours", String(value))}
              options={(formOptions?.work_hours ?? []).map((hour) => ({ label: hour, value: hour }))}
              error={errors.preferred_work_hours}
            />

            <Select
              containerStyle={{ marginBottom: 0 }}
              label="Choose Service areas"
              placeholder="Select Service Areas"
              multiple
              values={formData.service_areas}
              onValuesChange={(areas) => updateFormData("service_areas", areas.map(String))}
              options={(formOptions?.service_areas ?? []).map((area) => ({ label: area, value: area }))}
              error={errors.service_areas}
            />
            <Button
              title="Save & Continue"
              onPress={handleSaveAndContinue}
              loading={save.isPending}
              style={{ marginTop: 0 }}
            />
          </View>
        </View>
      </KeyboardScrollView>
    </View>
  )
}

export default CaregiverSetupStep2
