import type React from "react";

import { Card } from "@/src/components/ui/card";
import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";
import type { PackageOrder } from "@/src/domain/packageOrders";

/**
 * Where the care team and the visit schedule of a package will be shown. They do not exist yet (staffing is a later backend
 * slice), so nothing is drawn from data: only an honest line. When the backend sends the team and the visits, replace the body of
 * this component with them; the detail screen already calls it with the order.
 */
const CareTeamSection: React.FC<{ order: Pick<PackageOrder, "status" | "payment_status"> }> = ({ order }) => {
  const paid = order.status === "active" && order.payment_status === "paid";
  return (
    <Card tone="tint">
      <Text weight="bold" accessibilityRole="header">
        Care team and visits
      </Text>
      <Text variant="small" color={theme.colors.textLight}>
        {paid
          ? "Oakly will contact you to arrange your care. Your care team and visit dates will show here when they are ready."
          : "Your care team and visit dates will show here once the package is paid and arranged."}
      </Text>
    </Card>
  );
};

export default CareTeamSection;
