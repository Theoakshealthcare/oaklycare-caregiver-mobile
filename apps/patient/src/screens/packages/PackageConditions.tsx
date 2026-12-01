import type React from "react";
import { View } from "react-native";

import StepBar from "@/src/components/booking/StepBar";
import ConditionChips from "@/src/components/packages/ConditionChips";
import AuthPage from "@/src/components/ui/auth-page";
import Button from "@/src/components/ui/button";
import QueryError from "@/src/components/ui/query-error";
import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";
import { countText, toggleCode } from "@/src/domain/packages";
import { usePackageDraft } from "@/src/hooks/packageDraft";
import { usePackageCatalogue } from "@/src/hooks/usePackages";
import { useNav } from "@/src/navigation/Navigations";

/**
 * Step 2 of 2: the common conditions, all optional ("skip this section" is the same as ticking none). A few of them, together
 * with tasks for both carers and nurses, lead the backend to the Combo package; the app does not know which: it sends the codes.
 */
const PackageConditions: React.FC = () => {
  const navigation = useNav();
  const catalogue = usePackageCatalogue();
  const { draft, answer } = usePackageDraft();

  const seePackages = () => navigation.navigate("PackagePlans");
  const skip = () => {
    answer({ conditionCodes: [] });
    seePackages();
  };

  return (
    <AuthPage booking title="Health conditions" subtitle="Tick any conditions that apply. This helps us match the right team. You can skip this step.">
      <StepBar step={2} total={2} />
      {catalogue.isError && !catalogue.data ? (
        <QueryError what="the conditions" error={catalogue.error} onRetry={() => void catalogue.refetch()} />
      ) : catalogue.data ? (
        <>
          <ConditionChips
            conditions={catalogue.data.conditions}
            selected={draft.conditionCodes}
            onToggle={(code) => answer({ conditionCodes: toggleCode(draft.conditionCodes, code) })}
          />
          <View style={{ gap: theme.spacing.sm }}>
            <Text variant="small" color={theme.colors.textLight}>
              {draft.conditionCodes.length === 0 ? "No conditions ticked." : `${countText(draft.conditionCodes.length, "condition")} ticked.`}
            </Text>
            <Button title="See my packages" onPress={seePackages} />
            <Button title="Skip this step" variant="outline" onPress={skip} />
          </View>
        </>
      ) : (
        <Text color={theme.colors.textLight}>Loading the conditions…</Text>
      )}
    </AuthPage>
  );
};

export default PackageConditions;
