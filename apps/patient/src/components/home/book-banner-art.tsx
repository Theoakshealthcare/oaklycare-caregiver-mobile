import type React from "react";
import { View } from "react-native";

import { theme } from "@/src/constants/theme";

/**
 * The leaf artwork on the "Book a Service" banner (Figma): a teal blob and two coral petals in the top-right corner and
 * another pair at the bottom-left, drawn with plain views so no image asset is needed. The banner clips what overflows.
 * Positions are points from the banner's own corner (read from the Figma frame).
 */
const CORAL = theme.colors.secondary;
/** The Figma banner's height; the banner itself only has it as a minimum (it grows with the text size). */
export const FIGMA_HEIGHT = 132;
/** Where the bottom-left group starts, from the top of its Figma-high band. */
const BOTTOM_GROUP_TOP = 102;
/** How far the bottom-left group reaches up from the banner's bottom edge: the copy keeps clear of it when it grows (AND-03). */
export const ART_BOTTOM_CLEARANCE = FIGMA_HEIGHT - BOTTOM_GROUP_TOP;
const TEAL = theme.colors.primary;

/** One half of the heart: round on three corners, pointed at the bottom corner next to the other half. */
const petal = (left: number, top: number, side: "left" | "right") => ({
  position: "absolute" as const,
  left,
  top,
  width: 27,
  height: 37,
  borderRadius: 14,
  ...(side === "left" ? { borderBottomRightRadius: 2 } : { borderBottomLeftRadius: 2 }),
  backgroundColor: CORAL,
  transform: [{ rotate: side === "left" ? "6deg" : "-6deg" }],
});

const blob = (left: number, top: number, size: number) => ({
  position: "absolute" as const,
  left,
  top,
  width: size,
  height: size,
  borderRadius: size / 2,
  backgroundColor: TEAL,
});

interface Props {
  /** Banner width in points; the top-right group is placed from the right edge. */
  width: number;
}

const BookBannerArt: React.FC<Props> = ({ width }) => {
  const right = width - 334; // the Figma banner is 334 pt wide
  return (
    <View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0 }}>
      <View style={blob(272 + right, -9, 38)} />
      <View style={petal(290 + right, 5, "left")} />
      <View style={petal(317 + right, 6, "right")} />
      {/* The bottom-left group keeps to the bottom corner when the banner grows with large text (AND-03): it is laid out in a
          band as tall as the Figma banner, pinned to the bottom. */}
      <View testID="banner-art-bottom" style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: FIGMA_HEIGHT }}>
        <View style={blob(-8, BOTTOM_GROUP_TOP + 16, 24)} />
        <View style={blob(46, BOTTOM_GROUP_TOP + 16, 30)} />
        <View style={petal(5, BOTTOM_GROUP_TOP, "left")} />
        <View style={petal(31, BOTTOM_GROUP_TOP, "right")} />
      </View>
    </View>
  );
};

export default BookBannerArt;
