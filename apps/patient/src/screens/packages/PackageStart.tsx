import type React from "react";
import { useState } from "react";
import { ActivityIndicator, View } from "react-native";

import StepBar from "@/src/components/booking/StepBar";
import Checklist from "@/src/components/packages/Checklist";
import AuthPage from "@/src/components/ui/auth-page";
import Button from "@/src/components/ui/button";
import QueryError from "@/src/components/ui/query-error";
import Select from "@/src/components/ui/select";
import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";
import { countText, PACKAGE_RELATIONS, toggleCode } from "@/src/domain/packages";
import { usePackageDraft } from "@/src/hooks/packageDraft";
import { usePackageCatalogue } from "@/src/hooks/usePackages";
import { useNav } from "@/src/navigation/Navigations";

type Field = "forWhom" | "tasks";

/**
 * Step 1 of 2 of the care package questionnaire (Care Services Document): who the care is for and which tasks are needed.
 * There is no question about the kind of provider: the backend chooses the package family from the tasks and conditions.
 */
const PackageStart: React.FC = () => {
  const navigation = useNav();
  const catalogue = usePackageCatalogue();
  const { draft, answer } = usePackageDraft();
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});

  const next = () => {
    const found: Partial<Record<Field, string>> = {};
    if (!draft.forWhom) found.forWhom = "Tell us who the care is for";
    if (draft.taskCodes.length === 0) found.tasks = "Choose at least one task";
    setErrors(found);
    if (Object.keys(found).length === 0) navigation.navigate("PackageConditions");
  };

  const heading = { title: "Care Packages", subtitle: "Tell us what care is needed and we will match you with the right package" };

  if (catalogue.isError && !catalogue.data) {
    return (
      <AuthPage booking {...heading}>
        <QueryError what="the care packages" error={catalogue.error} onRetry={() => void catalogue.refetch()} />
      </AuthPage>
    );
  }
  if (!catalogue.data) {
    return (
      <AuthPage booking {...heading}>
        <View accessibilityRole="progressbar" accessibilityLabel="Loading the care packages" style={{ alignItems: "center", paddingVertical: theme.spacing.xl }}>
          <ActivityIndicator color={theme.colors.primary} />
        </View>
      </AuthPage>
    );
  }

  const { tasks } = catalogue.data;
  return (
    <AuthPage booking {...heading}>
      <StepBar step={1} total={2} />
      <Select
        label="Who is the care for?"
        required
        placeholder="Select"
        options={PACKAGE_RELATIONS}
        value={draft.forWhom}
        onChange={(v) => {
          answer({ forWhom: v });
          setErrors((prev) => ({ ...prev, forWhom: undefined }));
        }}
        error={errors.forWhom}
      />
      <View style={{ gap: theme.spacing.sm }}>
        <Text weight="bold" style={{ fontSize: theme.sizes.subtitle }} accessibilityRole="header">
          What help is needed?
        </Text>
        <Text variant="small" color={theme.colors.textLight}>
          Tick everything that applies. You can tick from both lists.
        </Text>
      </View>
      <Checklist
        title="Everyday care"
        hint="Done by a carer"
        items={tasks.carer}
        selected={draft.taskCodes}
        onToggle={(code) => {
          answer({ taskCodes: toggleCode(draft.taskCodes, code) });
          setErrors((prev) => ({ ...prev, tasks: undefined }));
        }}
      />
      <Checklist
        title="Nursing care"
        hint="Done by a nurse"
        items={tasks.nurse}
        selected={draft.taskCodes}
        onToggle={(code) => {
          answer({ taskCodes: toggleCode(draft.taskCodes, code) });
          setErrors((prev) => ({ ...prev, tasks: undefined }));
        }}
      />
      {errors.tasks ? (
        <Text color={theme.colors.secondary} accessibilityRole="alert">
          {errors.tasks}
        </Text>
      ) : null}
      <Button title={draft.taskCodes.length > 0 ? `Continue (${countText(draft.taskCodes.length, "task")})` : "Continue"} onPress={next} />
    </AuthPage>
  );
};

export default PackageStart;
