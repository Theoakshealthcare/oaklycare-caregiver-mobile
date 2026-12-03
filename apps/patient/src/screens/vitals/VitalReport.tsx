import type React from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { useBottomBand, useTopBand } from "@/src/components/StatusBar/screenChrome";
import Icon from "@/src/components/ui/icon";
import SuccessIllustration from "@/src/components/ui/success-illustration";
import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";
import { useNav } from "@/src/navigation/Navigations";

/**
 * "Vital Report Ready". Figma said "Downloaded Successfully", but iOS does not tell the app whether the share sheet saved the file
 * or was closed, so the page says only that the report was made and how to get it again (as CG-X did for the caregiver payslip).
 */
export const REPORT_READY_TITLE = "Vital Report Ready";
export const REPORT_READY_BODY = "Your report opened in the share menu. If you closed it without saving, tap Download Report again.";

/** The full-screen frame after the report was handed to the share sheet. */
const VitalReport: React.FC = () => {
  const navigation = useNav();
  // The page tint runs edge to edge, over the status bar and under the home indicator too (as on the payment result frames).
  useTopBand(theme.colors.pageTint);
  useBottomBand(theme.colors.pageTint);
  return (
    <View style={styles.screen}>
      <Pressable accessibilityRole="button" accessibilityLabel="Close" hitSlop={10} onPress={() => navigation.goBack()} style={styles.close}>
        <Icon name="close-circle-outline" size={26} />
      </Pressable>
      <View style={styles.body}>
        <SuccessIllustration />
        <Text variant="h3" weight="bold" color={theme.colors.successTitle} center>
          {REPORT_READY_TITLE}
        </Text>
        <Text variant="small" color={theme.colors.textLight} center style={styles.note}>
          {REPORT_READY_BODY}
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.colors.pageTint, padding: theme.spacing.lg, paddingTop: theme.spacing.xxl },
  close: { alignSelf: "flex-start" },
  note: { maxWidth: 300 },
  body: { flex: 1, alignItems: "center", justifyContent: "center", gap: theme.spacing.lg, paddingBottom: theme.spacing.xxl * 2 },
});

export default VitalReport;
