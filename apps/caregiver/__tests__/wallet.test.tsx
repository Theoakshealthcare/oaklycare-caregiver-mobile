import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import React from "react";
import { type RefreshControlProps } from "react-native";

import { ApiError } from "../src/api/errors";
import { session } from "../src/auth";
import Wallet, { HIDDEN_BALANCE } from "../src/screens/account/Wallet";
import { walletService } from "../src/services/wallet.service";

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
jest.mock("../src/hooks/use-navigation", () => ({
  __esModule: true,
  default: () => ({ navigation: { navigate: mockNavigate, goBack: mockGoBack } }),
}));
jest.mock("@react-navigation/native", () => ({
  ...jest.requireActual("@react-navigation/native"),
  useNavigation: () => ({ canGoBack: () => true, goBack: jest.fn() }),
  useNavigationState: (select: (state: { index: number }) => unknown) => select({ index: 1 }),
  useFocusEffect: jest.fn(),
}));

// Amounts are integer kobo, as in capture 122 / 130 of the backend guide.
const wallet = {
  balance: 2500000,
  total_earned: 4000000,
  total_withdrawn: 1500000,
  currency: "NGN",
  available_balance: 2500000,
  pending_balance: 0,
  held_balance: 0,
  total_pending: 0,
  next_available_at: null,
  payout_cadence: "weekly",
  payout_min_kobo: 500000,
  payout_in_progress_kobo: 0,
  payout_account_hold: null,
  payout_held_kobo: 0,
  next_payout_on: "2026-10-19",
  payouts_blocked_until: null,
};
const bank = {
  bank_name: "Placeholder Bank",
  bank_code: "000",
  verified: true,
  account_number: "0000000000",
  account_name: "Placeholder Caregiver A",
  created_at: "2026-10-06T08:23:31.051733",
  updated_at: "2026-10-06T08:23:31.051735",
};

async function renderWith(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return await render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

beforeEach(async () => {
  await session.signIn({ accessToken: "access", refreshToken: "refresh" });
  jest.spyOn(walletService, "getBankAccount").mockResolvedValue(bank);
});
afterEach(async () => {
  jest.restoreAllMocks();
  mockNavigate.mockClear();
  await act(async () => {
    await session.signOut();
  });
});

describe("Wallet screen", () => {
  it("shows a spinner while loading", async () => {
    jest.spyOn(walletService, "getWallet").mockReturnValue(new Promise(() => undefined));
    await renderWith(<Wallet />);
    expect(screen.getByTestId("wallet-loading")).toBeTruthy();
  });

  it("shows the error with a retry", async () => {
    const getWallet = jest
      .spyOn(walletService, "getWallet")
      .mockRejectedValueOnce(new ApiError(0, null, "x"))
      .mockResolvedValue(wallet);
    await renderWith(<Wallet />);
    expect(await screen.findByText(/Can't reach Oakly/)).toBeTruthy();
    await fireEvent.press(screen.getByText("Try again"));
    expect(await screen.findByTestId("wallet-balance")).toBeTruthy();
    expect(getWallet).toHaveBeenCalledTimes(2);
  });

  it("converts kobo to naira for the balance and totals", async () => {
    jest.spyOn(walletService, "getWallet").mockResolvedValue(wallet);
    await renderWith(<Wallet />);
    expect((await screen.findByTestId("wallet-balance")).props.children).toBe("₦25,000.00");
    expect(screen.getByText("₦40,000.00")).toBeTruthy();
  });

  it("shows pending with its local availability time and no hold line", async () => {
    jest.spyOn(walletService, "getWallet").mockResolvedValue({
      ...wallet, pending_balance: 4000000, total_pending: 4000000, next_available_at: "2026-10-08T19:48:51.599904",
    });
    await renderWith(<Wallet />);
    expect(await screen.findByTestId("wallet-pending")).toBeTruthy();
    expect(screen.getByTestId("wallet-pending").props.children).toMatch(/^₦40,000\.00 pending · available from /);
    expect(screen.queryByTestId("wallet-held")).toBeNull();
  });

  it("says the payout account is being checked, with the money waiting, and opens the bank screen", async () => {
    jest.spyOn(walletService, "getWallet").mockResolvedValue({ ...wallet, payout_account_hold: "pending", payout_held_kobo: 2500000 });
    await renderWith(<Wallet />);
    const text = (await screen.findByTestId("wallet-hold-text")).props.children as string;
    expect(text).toMatch(/^Your payout account is being checked\. /);
    expect(text).toMatch(/Your available balance of ₦25,000\.00 stays in your wallet until then\./);
    expect(screen.queryByText(/sent weekly to your bank account/)).toBeNull();
    await fireEvent.press(screen.getByTestId("wallet-hold-action"));
    expect(mockNavigate).toHaveBeenCalledWith("BankDetails");
  });

  it("says a rejected payout account was not accepted and offers to add one in the caregiver's own name", async () => {
    jest.spyOn(walletService, "getWallet").mockResolvedValue({ ...wallet, payout_account_hold: "rejected", payout_held_kobo: 2500000 });
    await renderWith(<Wallet />);
    const text = (await screen.findByTestId("wallet-hold-text")).props.children as string;
    expect(text).toMatch(/^Your payout account was not accepted\. /);
    expect(text).toMatch(/Add an account in your own name/);
    expect(screen.getByText("Add an account in your own name")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("wallet-hold-action"));
    expect(mockNavigate).toHaveBeenCalledWith("BankDetails");
  });

  it("shows no hold banner when the account is not held", async () => {
    jest.spyOn(walletService, "getWallet").mockResolvedValue(wallet);
    await renderWith(<Wallet />);
    await screen.findByTestId("wallet-balance");
    expect(screen.queryByTestId("wallet-hold")).toBeNull();
  });

  it("shows earnings on hold for review, worded apart from the account-hold banner (CG-AH)", async () => {
    jest.spyOn(walletService, "getWallet").mockResolvedValue({
      ...wallet, held_balance: 4000000, total_pending: 4000000, payout_account_hold: "pending", payout_held_kobo: 4000000,
    });
    await renderWith(<Wallet />);
    expect((await screen.findByTestId("wallet-held")).props.children).toBe("₦40,000.00 of earnings on hold for review");
    expect(screen.getByText("Not in your balance yet. Our team is reviewing these visits.")).toBeTruthy();
    // The same amount in the banner is the AVAILABLE balance the account check keeps back: it must not read like the line above.
    const banner = screen.getByTestId("wallet-hold-text").props.children as string;
    expect(banner).toContain("Your available balance of ₦40,000.00 stays in your wallet until then.");
    expect(banner).not.toMatch(/on hold|waiting to be paid out/);
    expect(screen.queryByTestId("wallet-pending")).toBeNull();
  });

  it("shows the weekly payout info card and no withdraw button", async () => {
    jest.spyOn(walletService, "getWallet").mockResolvedValue(wallet);
    await renderWith(<Wallet />);
    await screen.findByTestId("wallet-balance");
    expect(screen.queryByText(/withdraw$/i)).toBeNull();
    expect(
      screen.getByText("Payouts are sent weekly to your bank account once your available balance is at least ₦5,000."),
    ).toBeTruthy();
  });

  it("uses Figma's total cards, and each opens the Earning Payment list", async () => {
    jest.spyOn(walletService, "getWallet").mockResolvedValue(wallet);
    await renderWith(<Wallet />);
    await screen.findByTestId("wallet-balance");
    expect(screen.getByText("Total Amount Paid in")).toBeTruthy();
    expect(screen.getByText("Total Amount Withdrawn")).toBeTruthy();
    expect(screen.getByText("₦15,000.00")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Total Amount Paid in"));
    expect(mockNavigate).toHaveBeenCalledWith("EarningPayment");
    mockNavigate.mockClear();
    await fireEvent.press(screen.getByLabelText("Total Amount Withdrawn"));
    expect(mockNavigate).toHaveBeenCalledWith("EarningPayment");
  });

  it("is titled Payment & Earning with the teal Wallet Balance (NGN) card, and the eye hides and shows the figure", async () => {
    jest.spyOn(walletService, "getWallet").mockResolvedValue(wallet);
    await renderWith(<Wallet />);
    expect(await screen.findByText("Payment & Earning")).toBeTruthy();
    // The title is drawn before the wallet loads: wait for the data-dependent card, not just the header.
    expect(await screen.findByText("Wallet Balance (NGN)")).toBeTruthy();
    expect((await screen.findByTestId("wallet-balance")).props.children).toBe("₦25,000.00");
    expect(screen.queryByText("Available balance")).toBeNull();
    await fireEvent.press(screen.getByLabelText("Hide balance"));
    expect(screen.getByTestId("wallet-balance").props.children).toBe(HIDDEN_BALANCE);
    expect(screen.queryByText("₦25,000.00")).toBeNull();
    await fireEvent.press(screen.getByLabelText("Show balance"));
    expect(screen.getByTestId("wallet-balance").props.children).toBe("₦25,000.00");
  });

  it("shows the saved bank account and opens the payment details screen", async () => {
    jest.spyOn(walletService, "getWallet").mockResolvedValue(wallet);
    await renderWith(<Wallet />);
    expect(await screen.findByText("Placeholder Caregiver A")).toBeTruthy();
    expect(screen.getByText("0000000000 (Placeholder Bank)")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Edit payment details"));
    expect(mockNavigate).toHaveBeenCalledWith("BankDetails");
    expect(screen.queryByText("Add Payment Method")).toBeNull();
  });

  it("invites the caregiver to add payment details when none are saved", async () => {
    jest.spyOn(walletService, "getWallet").mockResolvedValue(wallet);
    (walletService.getBankAccount as jest.Mock).mockResolvedValue(null);
    await renderWith(<Wallet />);
    await fireEvent.press(await screen.findByText("Add Payment Method"));
    expect(mockNavigate).toHaveBeenCalledWith("BankDetails");
  });
});

describe("Wallet screen: payouts paused", () => {
  it("shows when payouts are paused after a bank change", async () => {
    const until = new Date(Date.now() + 20 * 3600 * 1000).toISOString().replace("Z", "");
    jest.spyOn(walletService, "getWallet").mockResolvedValue({ ...wallet, payouts_blocked_until: until });
    await renderWith(<Wallet />);
    expect(await screen.findByTestId("wallet-paused")).toHaveTextContent(/Payouts are paused until .* because your bank account was added or changed\./);
  });

  it("is ONE banner while paused: the pause and the weekly rule together, not two stacked", async () => {
    const until = new Date(Date.now() + 20 * 3600 * 1000).toISOString().replace("Z", "");
    jest.spyOn(walletService, "getWallet").mockResolvedValue({ ...wallet, payouts_blocked_until: until });
    await renderWith(<Wallet />);
    expect(await screen.findByTestId("wallet-paused")).toHaveTextContent(/After that they are sent weekly once your available balance is at least ₦5,000\./);
    expect(screen.queryByText(/^Payouts are sent weekly to your bank account/)).toBeNull();
  });

  it("hides the notice once the pause has passed", async () => {
    const past = new Date(Date.now() - 3600 * 1000).toISOString().replace("Z", "");
    jest.spyOn(walletService, "getWallet").mockResolvedValue({ ...wallet, payouts_blocked_until: past });
    await renderWith(<Wallet />);
    await screen.findByTestId("wallet-balance");
    expect(screen.queryByTestId("wallet-paused")).toBeNull();
  });

  it("asks an account without a bank code to be verified again", async () => {
    (walletService.getBankAccount as jest.Mock).mockResolvedValue({ ...bank, bank_code: null, verified: false });
    jest.spyOn(walletService, "getWallet").mockResolvedValue(wallet);
    await renderWith(<Wallet />);
    expect(await screen.findByText("Verify account")).toBeTruthy();
  });
});

describe("a Finance decision shows on an open wallet (I-1)", () => {
  const { useFocusEffect } = jest.requireMock("@react-navigation/native") as { useFocusEffect: jest.Mock };
  /** What the screen gave `useFocusEffect` last: React Navigation calls it each time the screen comes into view. */
  const focus = async () => {
    const effect = useFocusEffect.mock.calls.at(-1)?.[0] as () => void;
    await act(async () => effect());
  };

  it("reads the wallet and the payout account again when the screen comes back into view, not on its first showing", async () => {
    const getWallet = jest
      .spyOn(walletService, "getWallet")
      .mockResolvedValueOnce({ ...wallet, payout_account_hold: "pending", payout_held_kobo: 2500000 })
      .mockResolvedValue(wallet);
    const getBank = walletService.getBankAccount as jest.Mock;
    await renderWith(<Wallet />);
    expect(await screen.findByTestId("wallet-hold-text")).toBeTruthy();
    await focus(); // the first showing: the queries have just fetched
    expect(getWallet).toHaveBeenCalledTimes(1);
    expect(getBank).toHaveBeenCalledTimes(1);

    await focus(); // back from another screen, after Finance approved the account
    expect(getWallet).toHaveBeenCalledTimes(2);
    expect(getBank).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(screen.queryByTestId("wallet-hold-text")).toBeNull());
  });

  it("reads them again when the app comes back to the foreground, however fresh the copy", async () => {
    const { focusManager } = jest.requireActual("@tanstack/react-query") as typeof import("@tanstack/react-query");
    const getWallet = jest.spyOn(walletService, "getWallet").mockResolvedValue(wallet);
    await renderWith(<Wallet />);
    await screen.findByTestId("wallet-balance");
    expect(getWallet).toHaveBeenCalledTimes(1);
    await act(async () => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    await waitFor(() => expect(getWallet).toHaveBeenCalledTimes(2));
    expect(walletService.getBankAccount).toHaveBeenCalledTimes(2);
    focusManager.setFocused(undefined);
  });

  it("keeps the pull spinner off while a focus refetch runs; only a pull shows it", async () => {
    const spinner = () => (screen.getByTestId("account-scroll").props as { refreshControl: { props: RefreshControlProps } }).refreshControl;
    const getWallet = jest.spyOn(walletService, "getWallet").mockResolvedValue(wallet);
    await renderWith(<Wallet />);
    await screen.findByTestId("wallet-balance");
    await focus(); // the first showing

    // Back on the screen with a slow answer: the refetch runs quietly (on the simulator the spinner flashed and pushed the page down).
    let finish: (value: typeof wallet) => void = () => undefined;
    getWallet.mockImplementation(() => new Promise((resolve) => (finish = resolve)));
    await focus();
    expect(getWallet).toHaveBeenCalledTimes(2);
    // React Query hands state changes over on a timer: let that tick run, so a spinner tied to "refetching" would be on by now.
    await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(spinner().props.refreshing).toBe(false);
    await act(async () => finish(wallet));

    // The person's own pull shows it until both reads are back.
    getWallet.mockImplementation(() => new Promise((resolve) => (finish = resolve)));
    await act(async () => spinner().props.onRefresh?.());
    expect(spinner().props.refreshing).toBe(true);
    await act(async () => finish(wallet));
    await waitFor(() => expect(spinner().props.refreshing).toBe(false));
  });
});
