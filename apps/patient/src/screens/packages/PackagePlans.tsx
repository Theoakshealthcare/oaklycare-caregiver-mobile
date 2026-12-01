import type React from "react";
import { useEffect } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";

import Checklist from "@/src/components/packages/Checklist";
import PriceSummary from "@/src/components/packages/PriceSummary";
import TermPicker from "@/src/components/packages/TermPicker";
import TierCard from "@/src/components/packages/TierCard";
import AuthPage from "@/src/components/ui/auth-page";
import Button from "@/src/components/ui/button";
import { Card, EmptyState } from "@/src/components/ui/card";
import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";
import { addonsFor, canQuote, formatKobo, isStaleSelection, packageErrorMessage, termLabel, termNudge, toggleCode, type Tier } from "@/src/domain/packages";
import { usePackageCheckout } from "@/src/hooks/packageCheckout";
import { usePackageDraft } from "@/src/hooks/packageDraft";
import { usePageOpener } from "@/src/hooks/usePageOpener";
import { usePackageCatalogue, usePackageQuote } from "@/src/hooks/usePackages";
import { useNav } from "@/src/navigation/Navigations";

const Heading: React.FC<{ children: string; hint?: string }> = ({ children, hint }) => (
  <View style={{ gap: theme.spacing.xs }}>
    <Text weight="bold" style={{ fontSize: theme.sizes.subtitle }} accessibilityRole="header">
      {children}
    </Text>
    {hint ? (
      <Text variant="small" color={theme.colors.textLight}>
        {hint}
      </Text>
    ) : null}
  </View>
);

/**
 * The packages the backend matched to the questionnaire: the family and why, a card for each plan with its price, the term
 * (with the upfront discount it earns), the extras, and a live price from `POST /packages/quote` for exactly what is chosen.
 * "Continue" (once a plan is chosen) goes to checkout.
 */
const PackagePlans: React.FC = () => {
  const navigation = useNav();
  const catalogue = usePackageCatalogue();
  const { draft, patch } = usePackageDraft();
  const quote = usePackageQuote(draft);
  const { open, dialog } = usePageOpener();

  // A person who lands here with nothing answered (a restored screen, a stale link) goes back to the start.
  const answered = canQuote(draft);
  useEffect(() => {
    if (!answered) navigation.navigate("PackageStart");
  }, [answered, navigation]);

  const heading = { title: "Your care package", subtitle: "Pick a plan, how long to pay for, and any extras" };
  const data = quote.data;
  const cat = catalogue.data;

  const body = () => {
    if (!answered) return null;
    const error = quote.error ?? catalogue.error;
    if ((quote.isError && !data) || (catalogue.isError && !cat)) {
      return (
        <View style={{ gap: theme.spacing.md }}>
          <EmptyState title="We couldn't load your package" message={packageErrorMessage(error)} />
          {isStaleSelection(quote.error) ? (
            <Button title="Start again" onPress={() => navigation.navigate("PackageStart")} />
          ) : (
            <Button title="Try again" onPress={() => void Promise.all([quote.refetch(), catalogue.refetch()])} />
          )}
        </View>
      );
    }
    if (!data || !cat) {
      return (
        <View accessibilityRole="progressbar" accessibilityLabel="Finding your package" style={styles.loading}>
          <ActivityIndicator color={theme.colors.primary} />
          <Text color={theme.colors.textLight}>Finding the right package…</Text>
        </View>
      );
    }
    const extras = addonsFor(cat.addons, data.family);
    const selected = data.selected;
    const updating = quote.isPlaceholderData || (quote.isFetching && !quote.isLoading);
    return (
      <View style={{ gap: theme.spacing.lg }}>
        <Card tone="tint">
          <Text variant="small" color={theme.colors.textLight}>
            We matched you with
          </Text>
          <Text variant="h3" weight="bold" color={theme.colors.primary}>
            {data.family_display_name}
          </Text>
          <Text variant="small">{data.selection_message}</Text>
        </Card>

        <Heading hint="Prices are per month.">Choose a plan</Heading>
        <View style={{ gap: theme.spacing.md }} accessibilityRole="radiogroup">
          {data.options.map((option) => (
            <TierCard
              key={option.plan.tier}
              option={option}
              catalogue={cat}
              selected={draft.tier === option.plan.tier}
              finalAtCheckout={data.final_price_at_checkout}
              onSelect={() => patch({ tier: option.plan.tier as Tier })}
            />
          ))}
        </View>

        <Heading hint="Pay for more months at once and the price drops.">How long do you want to pay for?</Heading>
        <TermPicker maxTermMonths={cat.max_term_months} discounts={cat.term_discounts} value={draft.termMonths} onChange={(termMonths) => patch({ termMonths })} />

        {extras.length > 0 ? (
          <Checklist
            title="Extras"
            hint="Added to every month."
            items={extras.map((a) => ({ code: a.code, label: `${a.display_name}, ${formatKobo(a.monthly_price_kobo)} a month` }))}
            selected={draft.addonCodes}
            onToggle={(code) => patch({ addonCodes: toggleCode(draft.addonCodes, code) })}
          />
        ) : null}

        <Heading>Your price</Heading>
        {selected ? (
          <View style={updating ? styles.updating : undefined} accessibilityLabel={updating ? "Updating your price" : undefined}>
            <PriceSummary option={selected} nudge={termNudge(cat.term_discounts, draft.termMonths)} finalAtCheckout={data.final_price_at_checkout} />
          </View>
        ) : (
          <Text color={theme.colors.textLight}>Choose a plan to see your total.</Text>
        )}
        {quote.isError ? (
          <Text color={theme.colors.secondary} accessibilityRole="alert">
            {packageErrorMessage(quote.error)}
          </Text>
        ) : null}
        {!cat.schedule_confirmed ? (
          <Text variant="small" color={theme.colors.textLight}>
            The daily hours shown are what we plan to offer and are still to be confirmed.
          </Text>
        ) : null}

        <Card tone="warm">
          <Text weight="bold">{cat.vip.display_name}</Text>
          <Text variant="small">Need something different? Talk to us on WhatsApp.</Text>
          <Button small variant="outline" title="Chat on WhatsApp" onPress={() => open("WhatsApp", cat.vip.whatsapp_url)} />
        </Card>
      </View>
    );
  };

  // Each trip to checkout starts a fresh form with a new idempotency key.
  const checkout = () => {
    usePackageCheckout.getState().reset();
    navigation.navigate("PackageCheckout");
  };

  // Pinned under the page: what the chosen plan, term and extras come to, so the total is in view while the choices change.
  const selectedPrice = data?.selected?.price;
  const footer = selectedPrice ? (
    <View style={styles.totalBar} accessibilityLabel={`Total ${formatKobo(selectedPrice.total_kobo)} for ${termLabel(selectedPrice.term_months)}`}>
      <View>
        <Text variant="small" color={theme.colors.textLight}>
          {`Total for ${termLabel(selectedPrice.term_months)}`}
        </Text>
        <Text variant="h3" weight="bold">
          {formatKobo(selectedPrice.total_kobo)}
        </Text>
      </View>
      <Button title="Continue" onPress={checkout} style={styles.continue} />
    </View>
  ) : null;

  return (
    <AuthPage booking {...heading} footer={footer}>
      {body()}
      {dialog}
    </AuthPage>
  );
};

const styles = StyleSheet.create({
  loading: { alignItems: "center", gap: theme.spacing.sm, paddingVertical: theme.spacing.xl },
  updating: { opacity: 0.5 },
  continue: { minWidth: 140 },
  // Runs edge to edge over the bar's side padding, with a line above it, so scrolled content is clearly behind it.
  totalBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: theme.spacing.md, marginHorizontal: -20, paddingHorizontal: 20, paddingTop: theme.spacing.sm, borderTopWidth: 1, borderTopColor: theme.colors.border, backgroundColor: theme.colors.white },
});

export default PackagePlans;
