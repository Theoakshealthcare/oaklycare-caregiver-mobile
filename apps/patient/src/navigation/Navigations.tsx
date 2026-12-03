import { useNavigation } from "@react-navigation/native";
import type { StackNavigationProp } from "@react-navigation/stack";

import type { FgAssessment } from "@/src/domain/fallguard";
import type { VitalKind } from "@/src/domain/vitals";

export type TabId = "home" | "bookings" | "vitals" | "fall";

export type ScreenParamLists = {
  // Signed out
  Onboarding: undefined;
  Login: undefined;
  CreateAccount: undefined;
  VerifyEmail: { email: string };
  AccountCreated: undefined;
  RecoverPassword: undefined;
  /** `cleared` changes when the reset screen sends the person back, so the code boxes start empty again; `error` is what it found wrong with the code. */
  RecoverCode: { email: string; cleared?: number; error?: string };
  ResetPassword: { email: string; code: string };
  // Signed in, email not verified yet. Its own route name on purpose: the root navigation state outlives a gate switch
  // (signed out to unverified and back), and a shared name would carry the old screen into the other stack.
  GateVerifyEmail: { email: string };
  // Signed in
  Tabs: { tab?: TabId; at?: number } | undefined;
  Notifications: undefined;
  Profile: undefined;
  EditProfile: undefined;
  ChangePassword: undefined;
  Contact: undefined;
  AccountData: undefined;
  BookingStep1: undefined;
  BookingStep2: undefined;
  BookingSummary: undefined;
  /** Card or Bank Transfer, between the summary and the Paystack checkout. */
  PaymentDetails: undefined;
  /** `open`: open the Paystack checkout as soon as the screen shows (from "Proceed to Payment" and "Pay now"). */
  PaymentResult: { bookingId: string; open?: boolean };
  /** Care packages: who and which tasks, then conditions, then the matched plans with a live price. */
  PackageStart: undefined;
  PackageConditions: undefined;
  PackagePlans: undefined;
  /** Where, when and how to pay, then the order is made. */
  PackageCheckout: undefined;
  /** Pay for an order and learn the result. `open`: open Paystack as soon as the order is read (from Pay and Pay now). */
  PackagePayment: { orderId: string; open?: boolean };
  MyPackages: undefined;
  PackageOrder: { id: string };
  /** Cancel a package: the server's preview (when care ends, the refund it suggests), an optional reason, confirm. */
  PackageCancel: { id: string };
  /** Cancel a place nobody took (`slotId`), or the whole package when every place is empty (`slotId: null`): refund, reason, confirm. */
  PackageUnfilledCancel: { id: string; slotId: string | null };
  BookingDetails: { id: string };
  CancelBooking: { id: string };
  RescheduleBooking: { id: string };
  /** The visits of a recurring booking, and moving ONE of them (`dayId` is the visit's id, never its number). */
  VisitDays: { id: string };
  RescheduleVisitDay: { id: string; dayId: string };
  CaregiverDetail: { id: string };
  Chat: { id: string };
  VitalDetail: { kind: VitalKind };
  VitalHistory: undefined;
  VitalReport: undefined;
  VitalAccess: undefined;
  /** `resume`: restore the draft saved on this phone instead of starting again. */
  FallAssessment: { resume?: boolean } | undefined;
  /** `assessment` is the row already loaded (shown at once, then checked against the server); `assessmentId` alone loads it first. */
  FallResult: { assessment?: FgAssessment; assessmentId?: string; fresh?: boolean };
  FallHistory: undefined;
  /**
   * S4 consent, and the FallGuard settings. `mode` "ask" (default) is the screen before using FallGuard, "manage" is the settings
   * (read the text again, change, withdraw). `then`: "assessment" and "resume" open the assessment afterwards, "back" (default) returns.
   */
  FallConsent: { mode?: "ask" | "manage"; then?: "assessment" | "resume" | "back" } | undefined;
  /** "I need help now" from the FallGuard home; works with no network. */
  FallUrgent: undefined;
};

export type NavigationProp = StackNavigationProp<ScreenParamLists>;

export const useNav = () => useNavigation<NavigationProp>();
