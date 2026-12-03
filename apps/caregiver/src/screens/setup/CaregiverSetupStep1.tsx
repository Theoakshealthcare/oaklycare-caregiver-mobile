"use client"

import { useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { View, Alert } from "react-native"

import { theme } from "@/src/constants/theme"
import Text from "@/src/components/ui/text"
import Button from "@/src/components/ui/button"
import KeyboardScrollView from "@/src/components/ui/keyboard-scroll-view"
import DateField from "@/src/components/ui/date-field"
import StepIndicator, { onboardingStepCount, ONBOARDING_STEP } from "@/src/components/ui/step-indicator"
import Input from "@/src/components/ui/input"
import PhoneInput from "@/src/components/ui/phone-input"
import Select from "@/src/components/ui/select"
import HeaderBack from "@/src/components/back/HeaderBack"
import { globalStyles, FORM_PADDING } from "@/src/constants/styles"
import Navigation from "@/src/hooks/use-navigation"
import { caregiverService, type CaregiverProfile, type CaregiverProfileStep1 } from "@/src/services/caregiver.service"
import { useCaregiverProfile, useFormOptions } from "@/src/hooks/queries"
import { messageForError } from "@/src/api/errors"
import { queryKeys } from "@/src/api/keys"
import { authService } from "@/src/services/auth.service"
import { isPhoneBlank, phoneForSave, toPhoneFieldValue } from "@/src/utils/phone"

type Gender = CaregiverProfileStep1["gender"]

// Fallback only until GET /caregiver/form-options answers.
const NIGERIAN_STATES = [
  "Abia", "Adamawa", "Akwa Ibom", "Anambra", "Bauchi", "Bayelsa", "Benue", "Borno", "Cross River", "Delta", "Ebonyi", "Edo", "Ekiti", "Enugu", "Federal Capital Territory", "Gombe", "Imo", "Jigawa", "Kaduna", "Kano", "Katsina", "Kebbi", "Kogi", "Kwara", "Lagos", "Nasarawa", "Niger", "Ogun", "Ondo", "Osun", "Oyo", "Plateau", "Rivers", "Sokoto", "Taraba", "Yobe", "Zamfara"
]

const GENDERS: readonly string[] = ["male", "female", "other"]

/**
 * What the server already holds for step 1, as the form shows it. After Back from step 2 or an app reload the form opened empty
 * although the data was saved, and the carer had to type it all again (L-1).
 */
export function step1FromProfile(profile: CaregiverProfile | undefined) {
  const dob = profile?.date_of_birth ?? ""
  return {
    date_of_birth: /^\d{4}-\d{2}-\d{2}/.test(dob) ? dob.slice(0, 10) : "",
    gender: (GENDERS.includes(profile?.gender ?? "") ? profile?.gender : "") as Gender | "",
    state: profile?.state ?? "",
    address: profile?.address ?? "",
    emergency_contact_phone: toPhoneFieldValue(profile?.emergency_contact_phone),
  }
}

const CaregiverSetupStep1 = () => {
  const { navigation } = Navigation()
  const queryClient = useQueryClient()
  const { data: formOptions } = useFormOptions()
  const { data: profile } = useCaregiverProfile()

  // What the carer typed wins over what was saved; a field they have not touched shows the saved value (as step 2 does).
  const [edits, setEdits] = useState<Partial<ReturnType<typeof step1FromProfile>>>({})
  const formData = { ...step1FromProfile(profile), ...edits }

  const [errors, setErrors] = useState<Record<string, string>>({})

  const save = useMutation({
    mutationFn: (payload: CaregiverProfileStep1) => caregiverService.updateProfileStep1(payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.verificationStatus })
      await queryClient.invalidateQueries({ queryKey: queryKeys.caregiverProfile })
      navigation.navigate("CaregiverSetupStep2")
    },
    onError: (error) => Alert.alert("Error", messageForError(error)),
  })

  const updateFormData = (field: keyof typeof formData, value: string) => {
    setEdits((prev) => ({ ...prev, [field]: value }))
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: "" }))
    }
  }

  const handleSaveAndContinue = () => {
    const newErrors: Record<string, string> = {}
    if (!formData.date_of_birth) newErrors.date_of_birth = "Date of birth is required"
    if (!formData.gender) newErrors.gender = "Gender is required"
    if (!formData.state) newErrors.state = "State is required"
    if (!formData.address.trim()) newErrors.address = "House address is required"
    if (isPhoneBlank(formData.emergency_contact_phone)) newErrors.emergency_contact_phone = "Emergency contact is required"
    setErrors(newErrors)
    if (Object.keys(newErrors).length > 0 || !formData.gender) return

    save.mutate({
      date_of_birth: formData.date_of_birth,
      gender: formData.gender,
      state: formData.state,
      address: formData.address.trim(),
      emergency_contact_phone: phoneForSave(formData.emergency_contact_phone),
    })
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.white }}>
      <KeyboardScrollView>
        <View style={[globalStyles.container, FORM_PADDING, { flex: 1, paddingTop: 16 }]}>
          {/* Step 1 is the first screen of the setup stack, so Back has no earlier page: it offers to sign out (Figma draws Back here). */}
          <HeaderBack
            onFallback={() =>
              Alert.alert("Sign out?", "Your details are saved. You can carry on with the setup when you sign back in.", [
                { text: "Stay", style: "cancel" },
                { text: "Sign out", style: "destructive", onPress: () => void authService.logout() },
              ])
            }
          />

          <View style={{ marginTop: 22, marginBottom: 14 }}>
            <Text variant="page" weight="bold">
              Set up your Account
            </Text>
            <Text variant="body" color={theme.colors.textLight}>
              Set up your account in {onboardingStepCount()} steps
            </Text>

            <StepIndicator step={ONBOARDING_STEP.profile} />
          </View>

          <View style={[globalStyles.column, { gap: 22 }]}>
            <DateField
              containerStyle={{ marginBottom: 0 }}
              testID="dob-field"
              label="Date of Birth"
              placeholder="Enter your DOB"
              value={formData.date_of_birth}
              onChange={(iso) => updateFormData("date_of_birth", iso)}
              error={errors.date_of_birth}
              maximumDate={new Date()}
              initialDate={new Date(new Date().getFullYear() - 30, 0, 1)}
            />

            <Select
              containerStyle={{ marginBottom: 0 }}
              label="Gender"
              placeholder="Select your Gender"
              value={formData.gender}
              onValueChange={(value) => updateFormData("gender", String(value))}
              options={[
                { label: "Male", value: "male" },
                { label: "Female", value: "female" },
                { label: "Other", value: "other" },
              ]}
              error={errors.gender}
            />

            <Select
              containerStyle={{ marginBottom: 0 }}
              label="State"
              placeholder="Select State"
              value={formData.state}
              onValueChange={(value) => updateFormData("state", String(value))}
              options={
                (formOptions?.states && formOptions.states.length > 0
                  ? formOptions.states
                  : NIGERIAN_STATES
                ).map((state) => ({ label: state, value: state }))
              }
              error={errors.state}
            />

            <Input
              label="House Address"
              placeholder="Enter your House Address"
              value={formData.address}
              onChangeText={(text) => updateFormData("address", text)}
              error={errors.address}
            />

            <PhoneInput
              label="Emergency Contact Phone Number"
              value={formData.emergency_contact_phone}
              onChangeText={(text) => updateFormData("emergency_contact_phone", text)}
              error={errors.emergency_contact_phone}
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

export default CaregiverSetupStep1
