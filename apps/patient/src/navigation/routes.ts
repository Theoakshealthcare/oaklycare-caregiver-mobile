import type { StackNavigationOptions } from "@react-navigation/stack";
import type React from "react";

import AccountCreated from "@/src/screens/auth/AccountCreated";
import CreateAccount from "@/src/screens/auth/CreateAccount";
import Login from "@/src/screens/auth/Login";
import Onboarding from "@/src/screens/auth/Onboarding";
import RecoverCode from "@/src/screens/auth/RecoverCode";
import RecoverPassword from "@/src/screens/auth/RecoverPassword";
import ResetPassword from "@/src/screens/auth/ResetPassword";
import VerifyEmail from "@/src/screens/auth/VerifyEmail";
import BookingDetails from "@/src/screens/booking/BookingDetails";
import BookingStep1 from "@/src/screens/booking/BookingStep1";
import BookingStep2 from "@/src/screens/booking/BookingStep2";
import BookingSummary from "@/src/screens/booking/BookingSummary";
import CancelBooking from "@/src/screens/booking/CancelBooking";
import RescheduleBooking from "@/src/screens/booking/RescheduleBooking";
import RescheduleVisitDay from "@/src/screens/booking/RescheduleVisitDay";
import VisitDays from "@/src/screens/booking/VisitDays";
import PaymentDetails from "@/src/screens/booking/PaymentDetails";
import PaymentResult from "@/src/screens/booking/PaymentResult";
import MyPackages from "@/src/screens/packages/MyPackages";
import PackageCancel from "@/src/screens/packages/PackageCancel";
import PackageCheckout from "@/src/screens/packages/PackageCheckout";
import PackageConditions from "@/src/screens/packages/PackageConditions";
import PackageOrder from "@/src/screens/packages/PackageOrder";
import PackageUnfilledCancel from "@/src/screens/packages/PackageUnfilledCancel";
import PackagePayment from "@/src/screens/packages/PackagePayment";
import PackagePlans from "@/src/screens/packages/PackagePlans";
import PackageStart from "@/src/screens/packages/PackageStart";
import FallAssessment from "@/src/screens/fall/FallAssessment";
import FallConsent from "@/src/screens/fall/FallConsent";
import FallHistory from "@/src/screens/fall/FallHistory";
import FallResult from "@/src/screens/fall/FallResult";
import FallUrgent from "@/src/screens/fall/FallUrgent";
import Notifications from "@/src/screens/home/Notifications";
import AccountData from "@/src/screens/profile/AccountData";
import ChangePassword from "@/src/screens/profile/ChangePassword";
import Contact from "@/src/screens/profile/Contact";
import EditProfile from "@/src/screens/profile/EditProfile";
import Profile from "@/src/screens/profile/Profile";
import CaregiverDetail from "@/src/screens/tracking/CaregiverDetail";
import Chat from "@/src/screens/tracking/Chat";
import VitalAccess from "@/src/screens/vitals/VitalAccess";
import VitalDetail from "@/src/screens/vitals/VitalDetail";
import VitalHistory from "@/src/screens/vitals/VitalHistory";
import VitalReport from "@/src/screens/vitals/VitalReport";

import type { ScreenParamLists } from "./Navigations";
import Tabs from "./Tabs";

export interface ScreenDef {
  name: keyof ScreenParamLists;
  // Screens take different route params; the navigator checks the names through ScreenParamLists.
  component: React.ComponentType<any>;
  /** Stack options for the screen (the manual entry sheet is a transparent modal). */
  options?: StackNavigationOptions;
}

/**
 * Every screen a signed-out person can reach. The navigator registers exactly this list, and a test pins it, so a
 * screen that is out of v1 (wallet, provider list, prescriptions, nutritionist, physio, ratings, video
 * call, AI note taker, support chat, wearables, subscriptions, referrals, family details, drug reminders) cannot be
 * reached by adding a route somewhere else and forgetting it here.
 */
export const AUTH_SCREENS: ScreenDef[] = [
  { name: "Onboarding", component: Onboarding },
  { name: "Login", component: Login },
  { name: "CreateAccount", component: CreateAccount },
  { name: "VerifyEmail", component: VerifyEmail },
  { name: "AccountCreated", component: AccountCreated },
  { name: "RecoverPassword", component: RecoverPassword },
  { name: "RecoverCode", component: RecoverCode },
  { name: "ResetPassword", component: ResetPassword },
];

/** Every screen of the signed-in app (the four tabs live inside `Tabs`). */
export const APP_SCREENS: ScreenDef[] = [
  { name: "Tabs", component: Tabs },
  { name: "Notifications", component: Notifications },
  { name: "Profile", component: Profile },
  { name: "EditProfile", component: EditProfile },
  { name: "ChangePassword", component: ChangePassword },
  { name: "Contact", component: Contact },
  { name: "AccountData", component: AccountData },
  { name: "BookingStep1", component: BookingStep1 },
  { name: "BookingStep2", component: BookingStep2 },
  { name: "BookingSummary", component: BookingSummary },
  { name: "PaymentDetails", component: PaymentDetails },
  { name: "PaymentResult", component: PaymentResult },
  // Care packages: the questionnaire, the matched plans with their price, checkout, payment, and the patient's own packages.
  { name: "PackageStart", component: PackageStart },
  { name: "PackageConditions", component: PackageConditions },
  { name: "PackagePlans", component: PackagePlans },
  { name: "PackageCheckout", component: PackageCheckout },
  { name: "PackagePayment", component: PackagePayment },
  { name: "MyPackages", component: MyPackages },
  { name: "PackageOrder", component: PackageOrder },
  { name: "PackageCancel", component: PackageCancel },
  { name: "PackageUnfilledCancel", component: PackageUnfilledCancel },
  // The details sheet and the cancel dialogs are drawn over the bookings list, as the designs show them.
  { name: "BookingDetails", component: BookingDetails, options: { presentation: "transparentModal", animation: "slide_from_bottom", cardStyle: { backgroundColor: "transparent" } } },
  { name: "CancelBooking", component: CancelBooking, options: { presentation: "transparentModal", animation: "fade", cardStyle: { backgroundColor: "transparent" } } },
  { name: "RescheduleBooking", component: RescheduleBooking, options: { presentation: "transparentModal", animation: "fade", cardStyle: { backgroundColor: "transparent" } } },
  { name: "VisitDays", component: VisitDays, options: { presentation: "transparentModal", animation: "slide_from_bottom", cardStyle: { backgroundColor: "transparent" } } },
  { name: "RescheduleVisitDay", component: RescheduleVisitDay, options: { presentation: "transparentModal", animation: "fade", cardStyle: { backgroundColor: "transparent" } } },
  { name: "CaregiverDetail", component: CaregiverDetail },
  { name: "Chat", component: Chat },
  { name: "VitalDetail", component: VitalDetail },
  { name: "VitalHistory", component: VitalHistory },
  { name: "VitalReport", component: VitalReport },
  { name: "VitalAccess", component: VitalAccess },
  { name: "FallAssessment", component: FallAssessment },
  { name: "FallResult", component: FallResult },
  { name: "FallHistory", component: FallHistory },
  { name: "FallConsent", component: FallConsent },
  { name: "FallUrgent", component: FallUrgent },
];

/** The unverified-email step: signed in, but only able to verify or sign out. */
export const VERIFY_SCREENS: ScreenDef[] = [{ name: "GateVerifyEmail", component: VerifyEmail }];
