import { formatNaira } from "@/src/home/homeModel";
import type { CaregiverTransaction, WalletSummary } from "@/src/services/wallet.service";
import { parseBackendDate } from "@/src/utils/dates";

/** The wallet endpoints speak integer kobo (100 kobo = 1 naira); only /caregiver/home speaks naira. */
export function formatKobo(kobo: number): string {
  return formatNaira(kobo / 100);
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const LAGOS_OFFSET_MS = 60 * 60 * 1000; // Africa/Lagos is UTC+1 all year (no daylight saving).

/** A date shifted so its UTC fields read as the Africa/Lagos calendar day (the backend's "day"). */
function lagos(date: Date): Date {
  return new Date(date.getTime() + LAGOS_OFFSET_MS);
}

function dayKey(d: Date): string {
  return `${d.getUTCFullYear()}-${d.getUTCMonth()}-${d.getUTCDate()}`;
}

export type Tone = "success" | "pending" | "error";

export interface TransactionView {
  id: string;
  title: string;
  subtitle: string;
  amount: string;
  statusLabel: string;
  tone: Tone;
}

export const MIN_PAYOUT_NAIRA_TEXT = "₦5,000";

/** "Thu, 8 Oct, 8:48 pm" in the phone's local time; the backend sends naive UTC. */
export function availableFromText(iso: string, locale = "en-NG"): string {
  const date = parseBackendDate(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(locale, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

export interface WalletBalances {
  available: string;
  pending: { amount: string; availableFrom: string | null } | null;
  held: { amount: string } | null;
}

export function walletBalances(summary: WalletSummary): WalletBalances {
  const from = summary.next_available_at ? availableFromText(summary.next_available_at) : "";
  return {
    available: formatKobo(summary.available_balance),
    pending:
      summary.pending_balance > 0
        ? { amount: formatKobo(summary.pending_balance), availableFrom: from || null }
        : null,
    held: summary.held_balance > 0 ? { amount: formatKobo(summary.held_balance) } : null,
  };
}

const STATUS: Record<string, { label: string; tone: Tone }> = {
  successful: { label: "Successful", tone: "success" },
  pending: { label: "Requested", tone: "pending" },
  failed: { label: "Failed", tone: "error" },
};

/** Earnings use their own lifecycle: pending_clearance -> successful, or held / voided (backend guide). */
const EARNING_STATUS: Record<string, { label: string; tone: Tone }> = {
  pending_clearance: { label: "Pending", tone: "pending" },
  held: { label: "Under review", tone: "pending" },
  successful: { label: "Available", tone: "success" },
  voided: { label: "Cancelled", tone: "error" },
};

export function transactionView(tx: CaregiverTransaction): TransactionView {
  const isWithdrawal = tx.type === "withdrawal";
  const table = isWithdrawal ? STATUS : EARNING_STATUS;
  const status = table[tx.status] ?? { label: tx.status, tone: "pending" as Tone };
  const earningTitle = tx.type === "late_cancel_compensation" ? "Late cancellation compensation" : "Visit earning";
  const waiting = tx.status === "pending_clearance" && tx.available_at ? availableFromText(tx.available_at) : "";
  // Historic withdrawals are only requested: Oakly now sends payouts weekly.
  const title = isWithdrawal ? (tx.status === "pending" ? "Withdrawal requested" : "Withdrawal") : (tx.narration ?? earningTitle);
  // The narration is usually "Visit <booking code>" and the reference is that same code: do not print it twice.
  const reference = tx.reference && !title.includes(tx.reference) ? tx.reference : "";
  return {
    id: tx.id,
    title,
    subtitle: isWithdrawal
      ? [tx.bank_name, tx.account_number].filter(Boolean).join(" ")
      : waiting
        ? `Available from ${waiting}`
        : tx.status === "held"
          ? "Oakly is reviewing this visit before it is paid"
          : reference,
    amount: `${isWithdrawal ? "-" : "+"}${formatKobo(tx.amount)}`,
    statusLabel: status.label,
    tone: status.tone,
  };
}

export interface TransactionGroup {
  label: string;
  items: TransactionView[];
}

/** Groups transactions by Lagos calendar day, newest day first. */
export function groupTransactions(txs: CaregiverTransaction[], now: Date = new Date()): TransactionGroup[] {
  const today = lagos(now);
  const yesterday = new Date(today.getTime() - 24 * 60 * 60 * 1000);
  const sorted = [...txs].sort(
    (a, b) => parseBackendDate(b.created_at).getTime() - parseBackendDate(a.created_at).getTime(),
  );
  const groups = new Map<string, TransactionGroup>();
  for (const tx of sorted) {
    const day = lagos(parseBackendDate(tx.created_at));
    const key = dayKey(day);
    let group = groups.get(key);
    if (!group) {
      const label =
        key === dayKey(today)
          ? "Today"
          : key === dayKey(yesterday)
            ? "Yesterday"
            : `${DAYS[day.getUTCDay()]} ${day.getUTCDate()} ${(MONTHS[day.getUTCMonth()] ?? "").slice(0, 3)} ${day.getUTCFullYear()}`;
      group = { label, items: [] };
      groups.set(key, group);
    }
    group.items.push(transactionView(tx));
  }
  return [...groups.values()];
}

function monthValue(year: number, monthIndex: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, "0")}`;
}

/** YYYY-MM for the month the payslip endpoint expects. */
export function currentMonth(now: Date = new Date()): string {
  const d = lagos(now);
  return monthValue(d.getUTCFullYear(), d.getUTCMonth());
}

/** "November 2026" for a YYYY-MM month value (the value itself when it is not one). */
export function monthLabel(value: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(value);
  const name = m ? MONTHS[Number(m[2]) - 1] : undefined;
  return m && name ? `${name} ${m[1]}` : value;
}

/** "November" for a YYYY-MM month value: the Earning Payment month chip and the payslip page title (the value itself when it is not one). */
export function monthName(value: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(value);
  return (m && MONTHS[Number(m[2]) - 1]) || value;
}

export function monthOptions(now: Date = new Date(), count = 6): { value: string; label: string }[] {
  const d = lagos(now);
  const options: { value: string; label: string }[] = [];
  for (let i = 0; i < count; i += 1) {
    const index = d.getUTCMonth() - i;
    const year = d.getUTCFullYear() + Math.floor(index / 12);
    const month = ((index % 12) + 12) % 12;
    options.push({ value: monthValue(year, month), label: `${MONTHS[month]} ${year}` });
  }
  return options;
}

/** "Thu, 8 Oct, 8:48 pm" when payouts are paused (account just changed), else null. `now` is injectable for tests. */
export function payoutsPausedUntil(iso: string | null | undefined, now: number = Date.now()): string | null {
  if (!iso) return null;
  const date = parseBackendDate(iso);
  if (Number.isNaN(date.getTime()) || date.getTime() <= now) return null;
  return availableFromText(iso);
}

export interface PayoutHold {
  state: "pending" | "rejected";
  /** The one-sentence state, in plain words. */
  title: string;
  /** What to do next (or what to expect), and the money that is waiting. */
  detail: string;
}

/**
 * The payout account is held for a name review (backend guide 10.3 "Held payout on the wallet"): `pending` = Finance is checking
 * it, `rejected` = not accepted. In both no payout is made. `null` when the account is not held (or there is none).
 */
export function payoutHold(summary: Pick<WalletSummary, "payout_account_hold" | "payout_held_kobo">): PayoutHold | null {
  const state = summary.payout_account_hold;
  if (state !== "pending" && state !== "rejected") return null;
  // CG-AH: this is the AVAILABLE balance kept back by the account check, not the earnings on hold for review (`held_balance`).
  const waiting = summary.payout_held_kobo > 0 ? ` Your available balance of ${formatKobo(summary.payout_held_kobo)} stays in your wallet until then.` : "";
  return state === "pending"
    ? {
        state,
        title: "Your payout account is being checked",
        detail: `We will pay into it as soon as our team confirms it is yours.${waiting}`,
      }
    : {
        state,
        title: "Your payout account was not accepted",
        detail: `We could not confirm it is yours. Add an account in your own name so we can pay you.${waiting}`,
      };
}

/**
 * CG-AH: `held_balance` is visit earnings Finance is reviewing (e.g. a short visit). They are not in the balance above, and are a
 * different sum from the available balance a payout-account check keeps back (`payoutHold`), so the two lines must not read alike.
 */
export const heldEarningsLine = (amount: string) => `${amount} of earnings on hold for review`;
export const HELD_EARNINGS_NOTE = "Not in your balance yet. Our team is reviewing these visits.";

export const PAUSE_REASON = "because your bank account was added or changed";

export const ACCOUNT_NUMBER_LENGTH = 10;

export type BankAccountState = "none" | "needs_resave" | "ready";

/** Accounts saved before the verified flow have no bank_code and cannot be paid until saved again. */
export function bankAccountState(account: { bank_code?: string | null; verified: boolean } | null | undefined): BankAccountState {
  if (!account) return "none";
  return account.verified && account.bank_code ? "ready" : "needs_resave";
}

/** Returns a problem with the typed number, or null when it can be checked. */
export function accountNumberProblem(value: string): string | null {
  return /^\d{10}$/.test(value) ? null : `An account number has ${ACCOUNT_NUMBER_LENGTH} digits.`;
}

/** Case-insensitive "contains" filter for the bank picker. */
export function filterBanks<T extends { name: string }>(banks: readonly T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  return q ? banks.filter((b) => b.name.toLowerCase().includes(q)) : [...banks];
}
