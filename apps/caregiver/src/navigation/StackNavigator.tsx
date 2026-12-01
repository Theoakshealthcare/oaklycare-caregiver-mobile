import { createStackNavigator } from "@react-navigation/stack";

import { useSession } from "../auth";
import { APP_TEAL_TOP_CHROME, WHITE_CHROME, chromeForRoute, chromeStore, useScreenChrome } from "../components/StatusBar/screenChrome";
import { useMe, useVerificationStatus } from "../hooks/queries";
import BankDetails from "../screens/account/BankDetails";
import Contact from "../screens/account/Contact";
import AccountData from "../screens/account/AccountData";
import ChangePassword from "../screens/account/ChangePassword";
import EditProfile from "../screens/account/EditProfile";
import Notifications from "../screens/account/Notifications";
import Profile from "../screens/account/Profile";
import Wallet from "../screens/account/Wallet";
import EarningPayment from "../screens/account/EarningPayment";
import PayslipDownloaded from "../screens/account/PayslipDownloaded";
import AccountCreated from "../screens/auth/AccountCreated";
import CreateAccount from "../screens/auth/CreateAccount";
import Login from "../screens/auth/Login";
import RecoverCode from "../screens/auth/RecoverCode";
import RecoverPassword from "../screens/auth/RecoverPassword";
import ResetPassword from "../screens/auth/ResetPassword";
import VerifyEmail from "../screens/auth/VerifyEmail";
import AINoteTaker from "../screens/chat/AINoteTaker";
import VoiceNoteReview from "../screens/chat/VoiceNoteReview";
import VisitDocumentation from "../screens/visit/VisitDocumentation";
import CallScreen from "../screens/chat/CallScreen";
import { CALLING_ENABLED } from "../config/calling";
import ChatScreen from "../screens/chat/ChatScreen";
import BookingDetails from "../screens/booking/BookingDetails";
import ClientProfile from "../screens/booking/ClientProfile";
import FallGuardReview from "../screens/booking/FallGuardReview";
import CarePlanClients from "../screens/careplan/CarePlanClients";
import CarePlanDetails from "../screens/careplan/CarePlanDetails";
import CarePlanProgress from "../screens/careplan/CarePlanProgress";
import CarePlanSuccess from "../screens/careplan/CarePlanSuccess";
import CarePlanTemplate from "../screens/careplan/CarePlanTemplate";
import CarePlans from "../screens/careplan/CarePlans";
import CreateCarePlan from "../screens/careplan/CreateCarePlan";
import VisitFlow from "../screens/visit/VisitFlow";
import AddVitals from "../screens/vitals/AddVitals";
import PatientVitals from "../screens/vitals/PatientVitals";
import VitalDetail from "../screens/vitals/VitalDetail";
import VitalHistory from "../screens/vitals/VitalHistory";
import VitalReportDownloaded from "../screens/vitals/VitalReportDownloaded";
import GateMessage from "../screens/GateMessage";
import OnboardingScreen from "../screens/onboarding-screen";
import CaregiverSetupStep1 from "../screens/setup/CaregiverSetupStep1";
import CaregiverSetupStep2 from "../screens/setup/CaregiverSetupStep2";
import ConsentScreen from "../screens/setup/ConsentScreen";
import IdentityVerification from "../screens/setup/IdentityVerification";
import ProfileSetupCompleted from "../screens/setup/ProfileSetupCompleted";
import VerificationStatusScreen from "../screens/setup/VerificationStatus";
import SplashScreen from "../screens/splash-screen";
import { authService } from "../services/auth.service";
import AppRuntime from "./AppRuntime";
import BottomNavigation from "./BottomNavigation";
import { kycEnabled } from "../identity/config";
import { useSetupSubmitted } from "../onboarding/setupSubmitted";
import { firstSignedOutRoute, resolveGate, type Gate } from "./gate";
import type { ScreenParamLists } from "./Navigations";

const Stack = createStackNavigator<ScreenParamLists>();

function useGate(): { gate: Gate; returning: boolean; retry: () => void } {
  const sessionStatus = useSession((s) => s.status);
  const returning = useSession((s) => s.returning);
  const me = useMe();
  const verified = me.data?.user_type === "caregiver" && me.data.is_verified;
  const status = useVerificationStatus(verified);
  const gate = resolveGate({
    session: sessionStatus,
    me: { data: me.data, isError: me.isError },
    status: { data: status.data, isError: status.isError },
    kycEnabled: kycEnabled(),
  });
  return {
    gate,
    returning,
    retry: () => {
      void me.refetch();
      void status.refetch();
    },
  };
}

const StackNavigator = () => {
  const { gate, returning, retry } = useGate();
  const setupSubmitted = useSetupSubmitted();
  // Everything before the signed-in app is edge-to-edge white (Figma); the app proper keeps its teal bands.
  const beforeApp = gate.kind === "signedOut" || gate.kind === "verifyEmail" || gate.kind === "setup" || gate.kind === "status";
  useScreenChrome(beforeApp ? WHITE_CHROME : APP_TEAL_TOP_CHROME);

  switch (gate.kind) {
    case "loading":
      return <SplashScreen />;
    case "error":
      return (
        <GateMessage
          title="We couldn't load your account"
          message="Check your internet connection and try again."
          actionLabel="Try again"
          onAction={retry}
          onSignOut={() => void authService.logout()}
        />
      );
    case "wrongAccount":
      return (
        <GateMessage
          title="This app is for caregivers"
          message="You're signed in with a different type of account. Please use the correct Oakly app, or sign in with a caregiver account."
          onSignOut={() => void authService.logout()}
        />
      );
    case "signedOut":
      return (
        <Stack.Navigator key="signedOut" screenOptions={{ headerShown: false }} initialRouteName={firstSignedOutRoute(returning)}>
          <Stack.Screen name="Onboarding" component={OnboardingScreen} />
          <Stack.Screen name="Login" component={Login} />
          <Stack.Screen name="CreateAccount" component={CreateAccount} />
          <Stack.Screen name="VerifyEmail" component={VerifyEmail} />
          <Stack.Screen name="AccountCreated" component={AccountCreated} />
          <Stack.Screen name="RecoverPassword" component={RecoverPassword} />
          <Stack.Screen name="RecoverCode" component={RecoverCode} />
          <Stack.Screen name="ResetPassword" component={ResetPassword} />
        </Stack.Navigator>
      );
    case "verifyEmail":
      return (
        <Stack.Navigator key="verifyEmail" screenOptions={{ headerShown: false }}>
          <Stack.Screen name="VerifyEmail" component={VerifyEmail} initialParams={{ email: gate.email }} />
        </Stack.Navigator>
      );
    case "setup":
      return (
        <Stack.Navigator key="setup" screenOptions={{ headerShown: false }} initialRouteName={gate.initialRoute}>
          <Stack.Screen name="CaregiverSetupStep1" component={CaregiverSetupStep1} />
          <Stack.Screen name="CaregiverSetupStep2" component={CaregiverSetupStep2} />
          <Stack.Screen name="IdentityVerification" component={IdentityVerification} />
          <Stack.Screen name="ConsentScreen" component={ConsentScreen} />
        </Stack.Navigator>
      );
    case "status":
      // Consent was just submitted: the "Profile Setup Completed" page comes before the status screen.
      if (setupSubmitted && gate.status === "under_review") {
        return (
          <Stack.Navigator key="setupCompleted" screenOptions={{ headerShown: false }}>
            <Stack.Screen name="ProfileSetupCompleted" component={ProfileSetupCompleted} />
          </Stack.Navigator>
        );
      }
      return (
        <Stack.Navigator key="status" screenOptions={{ headerShown: false }}>
          <Stack.Screen name="VerificationStatus" component={VerificationStatusScreen} />
          {/* When an admin asks for changes the caregiver edits their details, then resubmits consent. */}
          <Stack.Screen name="CaregiverSetupStep1" component={CaregiverSetupStep1} />
          <Stack.Screen name="CaregiverSetupStep2" component={CaregiverSetupStep2} />
          {/* Reached from the status screen when identity is still to do (design 11.3, last paragraph). */}
          <Stack.Screen name="IdentityVerification" component={IdentityVerification} />
        </Stack.Navigator>
      );
    case "app":
      return (
        <>
          <Stack.Navigator
            key="app"
            screenOptions={{ headerShown: false }}
            screenListeners={({ route }) => ({
              // The strip under the status bar follows the screen that is showing (teal header or white page).
              focus: () => {
                const { top, bottom, barStyle } = chromeForRoute(route.name);
                chromeStore.setState({ top, bottom, barStyle });
              },
            })}
          >
            <Stack.Screen name="BottomNavigation" component={BottomNavigation} />
            <Stack.Screen name="BookingDetails" component={BookingDetails} />
            <Stack.Screen name="VisitFlow" component={VisitFlow} />
            <Stack.Screen name="ChatScreen" component={ChatScreen} />
            {CALLING_ENABLED ? <Stack.Screen name="CallScreen" component={CallScreen} /> : null}
            <Stack.Screen name="AINoteTaker" component={AINoteTaker} />
            <Stack.Screen name="VoiceNoteReview" component={VoiceNoteReview} />
            <Stack.Screen name="VisitDocumentation" component={VisitDocumentation} />
            <Stack.Screen name="Notifications" component={Notifications} />
            <Stack.Screen name="Profile" component={Profile} />
            <Stack.Screen name="EditProfile" component={EditProfile} />
            <Stack.Screen name="ChangePassword" component={ChangePassword} />
            <Stack.Screen name="AccountData" component={AccountData} />
            <Stack.Screen name="Wallet" component={Wallet} />
            <Stack.Screen name="EarningPayment" component={EarningPayment} />
            <Stack.Screen name="PayslipDownloaded" component={PayslipDownloaded} />
            <Stack.Screen name="BankDetails" component={BankDetails} />
            <Stack.Screen name="Contact" component={Contact} />
            <Stack.Screen name="ClientProfile" component={ClientProfile} />
            <Stack.Screen name="FallGuardReview" component={FallGuardReview} />
            <Stack.Screen name="PatientVitals" component={PatientVitals} />
            <Stack.Screen name="VitalDetail" component={VitalDetail} />
            <Stack.Screen name="VitalHistory" component={VitalHistory} />
            <Stack.Screen name="VitalReportDownloaded" component={VitalReportDownloaded} />
            <Stack.Screen name="AddVitals" component={AddVitals} />
            <Stack.Screen name="CarePlans" component={CarePlans} />
            <Stack.Screen name="CarePlanTemplate" component={CarePlanTemplate} />
            <Stack.Screen name="CarePlanClients" component={CarePlanClients} />
            <Stack.Screen name="CreateCarePlan" component={CreateCarePlan} />
            <Stack.Screen name="CarePlanSuccess" component={CarePlanSuccess} />
            <Stack.Screen name="CarePlanDetails" component={CarePlanDetails} />
            <Stack.Screen name="CarePlanProgress" component={CarePlanProgress} />
          </Stack.Navigator>
          {/* Location tracking, push-tap routing and the in-app banner: approved caregivers only. */}
          <AppRuntime />
        </>
      );
  }
};

export default StackNavigator;
