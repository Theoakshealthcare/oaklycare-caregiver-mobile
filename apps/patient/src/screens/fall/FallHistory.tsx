import type React from "react";

import TierIcon from "@/src/components/fall/TierIcon";
import { Card, EmptyState } from "@/src/components/ui/card";
import QueryError from "@/src/components/ui/query-error";
import Screen from "@/src/components/ui/screen";
import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";
import { utcIso } from "@/src/domain/dates";
import { formatDateTime } from "@/src/domain/format";
import { TIER_STYLES, type FgAssessment } from "@/src/domain/fallguard";
import { useFallguardHistory } from "@/src/hooks/useFallguard";
import { useNav } from "@/src/navigation/Navigations";

export const historyLabel = (a: FgAssessment): string =>
  a.kind === "scored" && a.tier ? TIER_STYLES[a.tier].label : a.kind === "under60" ? "Referral (under 60)" : "Earlier check";

/** S15: the past assessments, newest first, with the tier, date and versions. Tap one to open its result. */
const FallHistory: React.FC = () => {
  const navigation = useNav();
  const history = useFallguardHistory();
  return (
    <Screen title="My assessments" centerTitle scroll>
      {history.isError ? <QueryError what="your assessments" error={history.error} onRetry={() => void history.refetch()} /> : null}
      {history.data?.length === 0 ? <EmptyState title="No assessments yet" message="Your results will be listed here after you complete one." /> : null}
      {(history.data ?? []).map((a) => (
        <Card key={a.id} onPress={() => navigation.navigate("FallResult", { assessment: a })} accessibilityLabel={`${historyLabel(a)}${a.review ? `, ${a.review.label}` : ""}, ${a.createdAt ? formatDateTime(utcIso(a.createdAt)) : ""}`}>
          <Text weight="bold" color={a.tier ? TIER_STYLES[a.tier].color : undefined}>
            {historyLabel(a)}
          </Text>
          {a.tier ? <TierIcon tier={a.tier} size={22} /> : null}
          {a.review ? <Text variant="small" weight="bold" color={theme.colors.primary}>{a.review.label}</Text> : null}
          <Text variant="small" color={theme.colors.textLight}>
            {a.createdAt ? formatDateTime(utcIso(a.createdAt)) : ""}
          </Text>
          {a.questionnaireVersion ? (
            <Text variant="fine" color={theme.colors.textLight}>{`Questions ${a.questionnaireVersion}`}</Text>
          ) : null}
        </Card>
      ))}
    </Screen>
  );
};

export default FallHistory;
