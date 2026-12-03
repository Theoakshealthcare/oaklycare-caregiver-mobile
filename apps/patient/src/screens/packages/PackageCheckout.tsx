import type React from "react";
import { useRef, useState } from "react";
import { Pressable, StyleSheet, View, type LayoutChangeEvent, type ScrollView } from "react-native";

import VisitLocationCard from "@/src/components/booking/VisitLocationCard";
import PriceSummary from "@/src/components/packages/PriceSummary";
import AuthPage from "@/src/components/ui/auth-page";
import Button from "@/src/components/ui/button";
import ChipSelect from "@/src/components/ui/chip-select";
import ConfirmDialog from "@/src/components/ui/confirm-dialog";
import ErrorDialog from "@/src/components/ui/ErrorDialog";
import Input from "@/src/components/ui/input";
import Select from "@/src/components/ui/select";
import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";
import { STATES } from "@/src/domain/bookingChoices";
import { choiceKey, orderBody, orderErrorMessage, priceChangedTotal, startDateChoices } from "@/src/domain/packageOrders";
import { PAYMENT_CHANNEL_LABELS, PAYMENT_CHANNELS } from "@/src/domain/paymentMethods";
import { formatKobo, termLabel, termNudge, visitKindsText } from "@/src/domain/packages";
import { hasCoordinates, locationIsStale } from "@/src/domain/visitLocation";
import { usePackageCheckout } from "@/src/hooks/packageCheckout";
import { usePackageDraft } from "@/src/hooks/packageDraft";
import { useCreatePackageOrder } from "@/src/hooks/usePackageOrders";
import { usePackageCatalogue, usePackageQuote } from "@/src/hooks/usePackages";
import { useNav } from "@/src/navigation/Navigations";

type Field = "location" | "state" | "city" | "address" | "picks";
/** The fields in the order they sit on the page, top first: a failed Pay scrolls to the first one with an error. */
const FIELD_ORDER: Field[] = ["picks", "state", "city", "address", "location"];

const Heading: React.FC<{ children: string }> = ({ children }) => (
  <Text weight="bold" style={{ fontSize: theme.sizes.subtitle }} accessibilityRole="header">
    {children}
  </Text>
);

/**
 * Checkout for a care package: what is being bought and its price (from the quote), the either/or specialist pick, when care
 * should start, where it happens, and how to pay. "Pay" makes the order (the server prices it again; the price shown is only sent as
 * a guard, so a price that changed is shown to the patient first) and opens Paystack.
 */
const PackageCheckout: React.FC = () => {
  const navigation = useNav();
  const { draft } = usePackageDraft();
  const { form, patch, rekey } = usePackageCheckout();
  const catalogue = usePackageCatalogue();
  const quote = usePackageQuote(draft);
  const create = useCreatePackageOrder();
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  // Set by the first Pay with missing details. From then on each field and the footer keep their error line's height, so a
  // message that clears as the person types does not move the page under their finger (SP-20).
  const [checked, setChecked] = useState(false);
  const [dialog, setDialog] = useState<string | null>(null);
  const [changedTotal, setChangedTotal] = useState<number | null>(null);
  // Where each field sits in the form, so a failed Pay can bring the first error into view: on a 375 pt phone the specialist
  // error under its options was hidden behind the pinned footer (SP2-04).
  const scrollRef = useRef<ScrollView>(null);
  const formTop = useRef(0);
  const fieldY = useRef<Partial<Record<Field, number>>>({});
  const placed = (field: Field, e: LayoutChangeEvent) => {
    fieldY.current[field] = e.nativeEvent.layout.y;
  };

  const selected = quote.data?.selected ?? null;
  const choices = quote.data?.choices_required ?? [];
  const set = (fields: Parameters<typeof patch>[0], field?: Field) => {
    patch(fields);
    if (field) setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const pay = () => {
    if (!selected || !catalogue.data) return;
    const found: Partial<Record<Field, string>> = {};
    if (choices.some((c) => !form.picks[choiceKey(c)])) found.picks = "Choose your specialist visit";
    if (!form.state.trim()) found.state = "State is required";
    if (!form.city.trim()) found.city = "City is required";
    if (!form.address.trim()) found.address = "House address is required";
    if (!hasCoordinates(form) || locationIsStale(form)) found.location = "Tap “Find this address” (or “Use my current location” if you are at the care address) so we know where to send the care team";
    setErrors(found);
    if (Object.keys(found).length > 0) {
      setChecked(true);
      const first = FIELD_ORDER.find((f) => found[f] && fieldY.current[f] !== undefined);
      // Just under the top edge, so the field's label shows too.
      if (first) scrollRef.current?.scrollTo({ y: Math.max(0, formTop.current + (fieldY.current[first] ?? 0) - theme.spacing.md), animated: true });
      return;
    }
    const body = orderBody(form.idempotencyKey, draft, form, choices, selected.price.total_kobo);
    if (!body) return;
    create.mutate(body, {
      onSuccess: (order) => {
        // The cart is done: Back from the payment screen goes to Home, not into an emptied form.
        navigation.reset({ index: 1, routes: [{ name: "Tabs" }, { name: "PackagePayment", params: { orderId: order.id, open: true } }] });
      },
      onError: (error) => {
        const total = priceChangedTotal(error);
        if (total !== null) {
          setChangedTotal(total);
          return;
        }
        setDialog(orderErrorMessage(error));
      },
    });
  };

  // "The price changed": the new total is shown and the quote read again; paying again is a NEW checkout with a new key.
  const reviewPrice = () => {
    setChangedTotal(null);
    rekey();
    void quote.refetch();
  };

  const heading = { title: "Checkout", subtitle: "Check your package, then pay securely" };
  if (!draft.tier || !draft.taskCodes.length) {
    return (
      <AuthPage booking {...heading}>
        <Text color={theme.colors.textLight}>Choose a package first.</Text>
        <Button title="Choose a package" onPress={() => navigation.navigate("PackageStart")} />
      </AuthPage>
    );
  }
  if (!selected || !catalogue.data) {
    return (
      <AuthPage booking {...heading}>
        <Text color={theme.colors.textLight} accessibilityRole="progressbar">
          {quote.isError ? "We couldn't load your package. Go back and try again." : "Loading your package…"}
        </Text>
      </AuthPage>
    );
  }
  const days = startDateChoices();
  const hasErrors = Object.values(errors).some(Boolean);

  return (
    <AuthPage
      booking
      {...heading}
      gap={20}
      scrollRef={scrollRef}
      onFormLayout={(y) => (formTop.current = y)}
      footer={
        <View style={{ gap: theme.spacing.sm }}>
          {hasErrors || checked ? (
            // The fields with a problem can be far above the Pay button: say so here, where the finger is. Once shown, the line
            // keeps its place (hidden when everything is filled) so the Pay button does not jump.
            <Text
              variant="small"
              center
              color={theme.colors.secondary}
              accessibilityRole={hasErrors ? "alert" : undefined}
              accessibilityElementsHidden={!hasErrors}
              importantForAccessibility={hasErrors ? "auto" : "no-hide-descendants"}
              style={hasErrors ? undefined : { opacity: 0 }}
            >
              Check the fields marked in red.
            </Text>
          ) : null}
          <Button title={`Pay ${formatKobo(selected.price.total_kobo)}`} onPress={pay} loading={create.isPending} />
        </View>
      }
    >
      <Heading>Your package</Heading>
      <View style={{ gap: theme.spacing.sm }}>
        <Text weight="bold">{`${selected.plan.display_name}, ${termLabel(selected.price.term_months)}`}</Text>
        <Text variant="small" color={theme.colors.textLight}>
          {selected.plan.summary}
        </Text>
        {quote.data?.addons.length ? (
          <Text variant="small" color={theme.colors.textLight}>{`Extras: ${quote.data.addons.map((a) => a.display_name).join(", ")}`}</Text>
        ) : null}
      </View>
      <PriceSummary option={selected} nudge={termNudge(catalogue.data.term_discounts, draft.termMonths)} finalAtCheckout={quote.data?.final_price_at_checkout ?? false} />

      {choices.map((choice) => (
        <View key={choiceKey(choice)} style={{ gap: theme.spacing.sm }} testID="checkout-field-picks" onLayout={(e) => placed("picks", e)}>
          <Heading>Choose your specialist visit</Heading>
          <Text variant="small" color={theme.colors.textLight}>
            {`One visit a month: ${visitKindsText(catalogue.data, choice.kinds)}. Oakly arranges it for you.`}
          </Text>
          <View accessibilityRole="radiogroup" style={{ gap: theme.spacing.sm }}>
            {choice.kinds.map((kind) => {
              const picked = form.picks[choiceKey(choice)] === kind;
              const label = visitKindsText(catalogue.data, [kind]);
              return (
                <Pressable
                  key={kind}
                  accessibilityRole="radio"
                  accessibilityLabel={label}
                  accessibilityState={{ selected: picked }}
                  onPress={() => set({ picks: { ...form.picks, [choiceKey(choice)]: kind } }, "picks")}
                  style={[styles.option, picked && styles.optionOn]}
                >
                  <Text weight="bold">{label}</Text>
                </Pressable>
              );
            })}
          </View>
          {errors.picks ? (
            <Text variant="small" color={theme.colors.secondary} accessibilityRole="alert">
              {errors.picks}
            </Text>
          ) : null}
        </View>
      ))}

      <ChipSelect label="When should care start?" options={days} value={form.startsOn} onChange={(startsOn) => set({ startsOn })} />

      <Heading>Where do you need care?</Heading>
      <View testID="checkout-field-state" onLayout={(e) => placed("state", e)}>
        <Select label="State" required placeholder="Select" options={STATES} value={form.state} onChange={(v) => set({ state: v }, "state")} error={errors.state} reserveErrorSpace={checked} />
      </View>
      <View testID="checkout-field-city" onLayout={(e) => placed("city", e)}>
        <Input label="City" required placeholder="e.g. Ikeja" value={form.city} onChangeText={(v) => set({ city: v }, "city")} error={errors.city} reserveErrorSpace={checked} />
      </View>
      <View testID="checkout-field-address" onLayout={(e) => placed("address", e)}>
        <Input label="House Address" required placeholder="Street, number, landmark" value={form.address} onChangeText={(v) => set({ address: v }, "address")} error={errors.address} reserveErrorSpace={checked} />
      </View>
      <View testID="checkout-field-location" onLayout={(e) => placed("location", e)}>
        <VisitLocationCard draft={form} patch={(fields) => patch(fields)} error={errors.location} onResolved={() => setErrors((prev) => ({ ...prev, location: undefined }))} />
      </View>

      <Heading>How do you want to pay?</Heading>
      <Text variant="small" color={theme.colors.textLight}>
        You pay on Paystack&apos;s secure page. If you pick nothing, Paystack shows its own choices.
      </Text>
      <View accessibilityRole="radiogroup" style={{ gap: theme.spacing.sm }}>
        {PAYMENT_CHANNELS.map((channel) => {
          const picked = form.channel === channel;
          return (
            <Pressable
              key={channel}
              accessibilityRole="radio"
              accessibilityLabel={PAYMENT_CHANNEL_LABELS[channel]}
              accessibilityState={{ selected: picked }}
              onPress={() => patch({ channel: picked ? undefined : channel })}
              style={[styles.option, picked && styles.optionOn]}
            >
              <Text weight="bold">{PAYMENT_CHANNEL_LABELS[channel]}</Text>
            </Pressable>
          );
        })}
      </View>

      <ConfirmDialog
        visible={changedTotal !== null}
        title="The price has changed"
        message={changedTotal !== null ? `The total is now ${formatKobo(changedTotal)}. Nothing was charged. Please check the new price before you pay.` : undefined}
        confirmLabel="Show the new price"
        cancelLabel="Not now"
        onConfirm={reviewPrice}
        onCancel={() => setChangedTotal(null)}
      />
      <ErrorDialog visible={dialog !== null} title="Could not start your package" message={dialog ?? ""} onClose={() => setDialog(null)} />
    </AuthPage>
  );
};

const styles = StyleSheet.create({
  option: { backgroundColor: theme.colors.primaryLight, borderRadius: theme.borderRadius.lg, borderWidth: 1.5, borderColor: "transparent", paddingHorizontal: theme.spacing.md, paddingVertical: theme.spacing.md },
  optionOn: { borderColor: theme.colors.primary },
});

export default PackageCheckout;
