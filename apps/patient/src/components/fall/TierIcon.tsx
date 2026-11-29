import { MaterialCommunityIcons } from "@expo/vector-icons";
import type React from "react";

import { TIER_STYLES, type Tier } from "@/src/domain/fallguard";

/** The tier's icon (check, triangle, octagon, siren; handover section 10). Decorative: the tier word is always drawn beside it. */
const TierIcon: React.FC<{ tier: Tier | "URGENT"; size?: number; color?: string }> = ({ tier, size = 28, color }) => (
  <MaterialCommunityIcons name={TIER_STYLES[tier].icon} size={size} color={color ?? TIER_STYLES[tier].color} accessibilityElementsHidden importantForAccessibility="no" />
);

export default TierIcon;
