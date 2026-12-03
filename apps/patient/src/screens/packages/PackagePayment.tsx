import type { StackScreenProps } from "@react-navigation/stack";
import { useQueryClient } from "@tanstack/react-query";
import type React from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, StyleSheet, View } from "react-native";

import { messageForError } from "@/src/api/errors";
import { queryKeys } from "@/src/api/keys";
import Button from "@/src/components/ui/button";
import ErrorDialog from "@/src/components/ui/ErrorDialog";
import Icon from "@/src/components/ui/icon";
import SuccessIllustration from "@/src/components/ui/success-illustration";
import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";
import { kindSentence, orderKind, orderLinkMessage, orderLinkOutcome, orderTotalText } from "@/src/domain/packageOrders";
import { usePaymentReturn } from "@/src/hooks/paymentReturn";
import { usePackageCheckout } from "@/src/hooks/packageCheckout";
import { usePackageOrder } from "@/src/hooks/usePackageOrders";
import { packagePaymentPolling, usePackagePaymentCheck } from "@/src/hooks/usePackagePaymentCheck";
import type { ScreenParamLists } from "@/src/navigation/Navigations";
import { packageOrdersService } from "@/src/services/packageOrders.service";
import { openCheckout } from "@/src/services/checkout";

type Props = StackScreenProps<ScreenParamLists, "PackagePayment">;

const Centered: React.FC<{ children: React.ReactNode }> = ({ children }) => <View style={styles.container}>{children}</View>;

/**
 * Pay for a package order and find out whether it worked. Paystack's page opens in the system browser; when it closes (or the
 * return link opens the app) the backend is asked, with a capped poll. Nothing is shown as paid until the backend says so.
 * The order carries its own checkout link (`payment_url`), so "Pay now" also works after an app restart; when it has none (Paystack
 * would not start the payment) the Pay-now link is asked for.
 */
const PackagePayment: React.FC<Props> = ({ navigation, route }) => {
  const { orderId, open } = route.params;
  const order = usePackageOrder(orderId);
  const { state, check } = usePackagePaymentCheck(orderId);
  const channel = usePackageCheckout((s) => s.form.channel);
  const client = useQueryClient();
  const [browserOpen, setBrowserOpen] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [dialog, setDialog] = useState<string | null>(null);
  // The order can no longer be paid (expired, someone else's), or is under review: the sentence replaces "Pay now".
  const [closed, setClosed] = useState<string | null>(null);
  const [linkFailed, setLinkFailed] = useState(false);
  const autoOpened = useRef(false);
  const fetchingRef = useRef(false);

  const pay = useCallback(async () => {
    if (fetchingRef.current) return;
    let url = order.data?.payment_url ?? null;
    if (!url) {
      fetchingRef.current = true;
      setFetching(true);
      try {
        const fresh = await packageOrdersService.paymentLink(orderId, channel);
        client.setQueryData(queryKeys.packageOrder(orderId), fresh);
        url = fresh.payment_url;
        setLinkFailed(false);
      } catch (error) {
        const outcome = orderLinkOutcome(error);
        if (outcome === "paid") void check();
        else if (outcome === "closed" || outcome === "review") {
          void client.invalidateQueries({ queryKey: queryKeys.packageOrders });
          setClosed(orderLinkMessage(error));
        } else {
          setLinkFailed(true);
          setDialog(orderLinkMessage(error));
        }
        return;
      } finally {
        fetchingRef.current = false;
        setFetching(false);
      }
    }
    if (!url) {
      setLinkFailed(true);
      return;
    }
    try {
      setBrowserOpen(true);
      if ((await openCheckout(url)) === "closed") {
        setBrowserOpen(false);
        void check();
      }
    } catch (error) {
      setBrowserOpen(false);
      setDialog(messageForError(error));
    }
  }, [order.data?.payment_url, orderId, channel, client, check]);

  // Arriving from "Pay": open the checkout once, as soon as the order has been read.
  useEffect(() => {
    // Only once the order has been read AGAIN since this screen opened: a copy kept from the detail screen can be older than a payment.
    if (open && order.data && order.isFetchedAfterMount && !autoOpened.current) {
      autoOpened.current = true;
      const kind = orderKind(order.data);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- opens the checkout once, on arrival; the state it sets is "the browser is open"
      if (kind === "payable") void pay();
      else if (kind === "paid") void check();
    }
  }, [open, order.data, order.isFetchedAfterMount, pay, check]);

  // A browser that cannot report its own close (Android Custom Tabs): ask when the app comes back to the front.
  useEffect(() => {
    if (!browserOpen) return;
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active") {
        setBrowserOpen(false);
        void check();
      }
    });
    return () => subscription.remove();
  }, [browserOpen, check]);

  // The payment return link opened the app on this screen: ask the backend now.
  const returned = usePaymentReturn((s) => s.pending[orderId] === true);
  const consumeReturn = usePaymentReturn((s) => s.consume);
  useEffect(() => {
    if (!returned) return;
    consumeReturn(orderId);
    void check();
  }, [returned, orderId, consumeReturn, check]);

  const goHome = () => navigation.navigate("Tabs", { tab: "home", at: Date.now() });
  // The package list sits under the package, so Back from it goes to the list (it went to Home after a renewal, SP2-07).
  const viewPackage = () => navigation.reset({ index: 2, routes: [{ name: "Tabs" }, { name: "MyPackages" }, { name: "PackageOrder", params: { id: orderId } }] });
  const kind = order.data ? orderKind(order.data) : null;

  if (state.kind === "paid" || (state.kind === "waiting" && kind === "paid")) {
    return (
      <Centered>
        <SuccessIllustration />
        <Text variant="page" weight="bold" color={theme.colors.paymentSuccess} center>
          {"Payment Successful.\nPackage Confirmed"}
        </Text>
        <Text variant="small" color={theme.colors.textLight} center>
          {kindSentence("paid")}
        </Text>
        {order.data ? (
          <Text variant="small" color={theme.colors.textLight} center>{`${order.data.order_code} · ${orderTotalText(order.data)} paid`}</Text>
        ) : null}
        <Button title="View my package" style={styles.button} onPress={viewPackage} />
      </Centered>
    );
  }

  if (state.kind === "unmatched" || state.kind === "late_money" || kind === "unmatched" || kind === "late_money") {
    const sentence = state.kind === "late_money" || kind === "late_money" ? kindSentence("late_money") : kindSentence("unmatched");
    return (
      <Centered>
        <Icon name="information" size={40} color={theme.colors.white} circleColor={theme.colors.secondary} />
        <Text variant="h2" weight="bold" center>
          Payment under review
        </Text>
        <Text color={theme.colors.textLight} center>
          {sentence}
        </Text>
        <Button title="View my package" style={styles.button} onPress={viewPackage} />
        <Button title="Go to Home" variant="outline" style={styles.button} onPress={goHome} />
      </Centered>
    );
  }

  if (state.kind === "checking") {
    return (
      <Centered>
        <ActivityIndicator size="large" color={theme.colors.primary} />
        <Text variant="h3" weight="bold" center>
          Confirming your payment…
        </Text>
        <Text variant="small" color={theme.colors.textLight} center>{`Checking with our payment provider (${state.attempt} of ${packagePaymentPolling.attempts}).`}</Text>
      </Centered>
    );
  }

  if (fetching || (!order.data && !order.isError)) {
    return (
      <Centered>
        <ActivityIndicator size="large" color={theme.colors.primary} />
        <Text variant="h3" weight="bold" center>
          {fetching ? "Preparing your payment…" : "Loading your package…"}
        </Text>
      </Centered>
    );
  }

  if (order.isError && !order.data) {
    return (
      <Centered>
        <Text variant="h2" weight="bold" center>
          We couldn&apos;t load your package
        </Text>
        <Text color={theme.colors.textLight} center>
          {messageForError(order.error)}
        </Text>
        <Button title="Try again" style={styles.button} onPress={() => void order.refetch()} />
        <Button title="Go to Home" variant="outline" style={styles.button} onPress={goHome} />
      </Centered>
    );
  }

  if (closed || kind === "expired" || kind === "cancelled") {
    return (
      <Centered>
        <Icon name="information" size={40} color={theme.colors.white} circleColor={theme.colors.secondary} />
        <Text variant="h2" weight="bold" center>
          This package can&apos;t be paid
        </Text>
        <Text color={theme.colors.textLight} center>
          {closed ?? kindSentence(kind ?? "expired")}
        </Text>
        <Button title="Start a new package" style={styles.button} onPress={() => navigation.navigate("PackageStart")} />
        <Button title="View my package" variant="outline" style={styles.button} onPress={viewPackage} />
      </Centered>
    );
  }

  const notConfirmed = state.kind === "not_confirmed";
  return (
    <Centered>
      <Icon name={notConfirmed ? "time-outline" : "card-outline"} size={40} color={theme.colors.white} circleColor={notConfirmed ? theme.colors.secondary : theme.colors.primary} />
      <Text variant="h2" weight="bold" center>
        {notConfirmed ? "Payment not confirmed yet" : linkFailed ? "We could not start your payment" : "Complete your payment"}
      </Text>
      <Text color={theme.colors.textLight} center>
        {notConfirmed
          ? (state.message ?? "We have not received a payment for this package yet. If you just paid, it can take a minute to show. Nothing is charged for a package you do not pay for.")
          : linkFailed
            ? "We could not get your payment link just now. Nothing was charged. Please try again."
            : "Pay in the secure payment page. Come back here when you are done."}
      </Text>
      <Button title={linkFailed ? "Try again" : "Pay now"} style={styles.button} onPress={() => void pay()} />
      <Button title={notConfirmed ? "Check again" : "I have paid, check now"} variant="outline" style={styles.button} onPress={() => void check()} />
      <Button title="View my package" variant="outline" style={styles.button} onPress={viewPackage} />
      <ErrorDialog visible={dialog !== null} title="Could not open the payment page" message={dialog ?? ""} onClose={() => setDialog(null)} />
    </Centered>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.white, justifyContent: "center", alignItems: "center", padding: theme.spacing.lg, gap: theme.spacing.md },
  button: { alignSelf: "stretch" },
});

export default PackagePayment;
