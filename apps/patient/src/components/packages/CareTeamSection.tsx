import type React from "react";
import { StyleSheet, View } from "react-native";

import ProviderAvatar from "@/src/components/booking/ProviderAvatar";
import { Card, Chip } from "@/src/components/ui/card";
import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";
import { careTeamView, type CareTeamRow } from "@/src/domain/careTeam";
import type { PackageOrder } from "@/src/domain/packageOrders";

type Order = Pick<PackageOrder, "status" | "payment_status" | "staffing" | "care_team" | "term_months">;

const Row: React.FC<{ row: CareTeamRow }> = ({ row }) => (
  <View style={styles.row} accessible accessibilityLabel={row.label} testID={`care-team-row-${row.key}`}>
    <ProviderAvatar name={row.initial} size={48} radius={14} />
    <View style={styles.rowText}>
      <Text variant="small" color={theme.colors.textLight}>
        {row.role}
      </Text>
      <Text weight="bold" color={row.tone === "placed" ? theme.colors.text : theme.colors.textLight}>
        {row.title}
      </Text>
      {row.detail ? (
        <Text variant="small" color={theme.colors.textLight}>
          {row.detail}
        </Text>
      ) : null}
    </View>
  </View>
);

/**
 * "Your care team" in the My package detail: the carer and nurse positions of the current month with who holds each (first name
 * and role; the backend sends no photo), what is happening to the ones that are empty, and whether the package is fully or partly
 * staffed. Specialist visits are not staffed yet, so nothing is shown for them. Words and rules: `domain/careTeam.ts`.
 */
const CareTeamSection: React.FC<{ order: Order }> = ({ order }) => {
  const view = careTeamView(order);
  if (!view) return null;
  return (
    <Card tone={view.rows.length === 0 ? "tint" : "plain"} accessibilityLabel="Your care team">
      <View style={styles.head}>
        <Text weight="bold" accessibilityRole="header" style={styles.title}>
          Your care team
        </Text>
        {view.summary ? <Chip label={view.summary.chip} tone={view.summary.tone} /> : null}
      </View>
      {view.month ? (
        <Text variant="small" color={theme.colors.textLight}>
          {view.month}
        </Text>
      ) : null}
      {view.summary ? (
        <Text variant="small" color={theme.colors.textLight}>
          {view.summary.sentence}
        </Text>
      ) : null}
      {view.note ? (
        <Text variant="small" color={theme.colors.textLight}>
          {view.note}
        </Text>
      ) : null}
      {view.rows.map((row) => (
        <Row key={row.key} row={row} />
      ))}
    </Card>
  );
};

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: theme.spacing.sm },
  title: { flex: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: theme.spacing.md, paddingTop: theme.spacing.sm },
  rowText: { flex: 1, gap: 2 },
});

export default CareTeamSection;
