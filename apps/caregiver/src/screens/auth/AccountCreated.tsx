import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";

import { theme } from "../../constants/theme";
import Text from "../../components/ui/text";
import Button from "../../components/ui/button";
import Icon from "../../components/ui/icon";
import SuccessIllustration from "../../components/ui/success-illustration";
import Navigation from "@/src/hooks/use-navigation";
import { globalStyles } from "@/src/constants/styles";
import { takePendingSignIn } from "@/src/auth/pendingSignIn";
import { authService } from "@/src/services/auth.service";

/**
 * The "account created" page (CG-C, owner batch 2026-12-03). Figma said the SETUP was complete and the learning journey would begin,
 * but setup comes next and Learn is off, so the page says the account is ready and what comes next.
 */
export const ACCOUNT_CREATED_TITLE = "Your account is ready";
export const ACCOUNT_CREATED_BODY = "Next, set up your profile so you can start getting visit requests.";
export const ACCOUNT_CREATED_BUTTON = "Continue";

const AccountCreated = () => {
  const { navigation } = Navigation();
  const [busy, setBusy] = useState(false);

  // "Continue": the account was just verified, so sign in with what was typed on the sign-up form and the auth
  // gate opens the setup. When that is not possible (the app was restarted, or the sign-in failed) the Login screen does the same.
  const handleSetUp = async () => {
    if (busy) return;
    const credentials = takePendingSignIn();
    if (!credentials) {
      navigation.navigate("Login");
      return;
    }
    setBusy(true);
    try {
      await authService.login(credentials.email, credentials.password);
    } catch {
      setBusy(false);
      navigation.navigate("Login");
    }
  };

  return (
    <View style={[globalStyles.container, { flex: 1 }]}>
      <Pressable onPress={() => navigation.navigate("Login")} style={globalStyles.row} accessibilityRole="button">
        <Icon name="close-circle-outline" size={24} />
        <Text>Close</Text>
      </Pressable>

      <ScrollView contentContainerStyle={{ flexGrow: 1, alignItems: "center", paddingTop: theme.spacing.xl }}>
        <SuccessIllustration />

        <View style={{ width: "85%", marginTop: 32 }}>
          <Text variant="page" weight="bold" color={theme.colors.successTitle} center>
            {ACCOUNT_CREATED_TITLE}
          </Text>
        </View>

        <View style={{ width: "78%", marginTop: 12 }}>
          <Text variant="fine" color={theme.colors.textLight} center>
            {ACCOUNT_CREATED_BODY}
          </Text>
        </View>

        <Button
          title={ACCOUNT_CREATED_BUTTON}
          onPress={() => void handleSetUp()}
          loading={busy}
          style={{ width: "72%", minHeight: 52, borderRadius: 26, marginTop: 36 }}
        />
      </ScrollView>
    </View>
  );
};

export default AccountCreated;
