import type { Tier } from "./types";

/**
 * Tier colour tokens of the handover (section 10; contrast 4.5:1 or better on white, verified there) and each tier's icon and
 * label. The word is ALWAYS drawn next to the colour (SR-15: colour is never the only carrier of meaning).
 */
export const TIER_STYLES: Record<Tier | "URGENT", { label: string; color: string; icon: "check-circle" | "alert" | "alert-octagon" | "alarm-light" }> = {
  LOW: { label: "Low risk", color: "#1E7B34", icon: "check-circle" },
  INTERMEDIATE: { label: "Intermediate risk", color: "#B45F06", icon: "alert" },
  HIGH: { label: "High risk", color: "#C0392B", icon: "alert-octagon" },
  URGENT: { label: "Urgent", color: "#7B0000", icon: "alarm-light" },
};

export const tierMessageKey = (tier: Tier): string => `result.${tier.toLowerCase()}`;
