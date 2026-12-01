import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";

import { ApiError, messageForError } from "@/src/api/errors";
import { queryKeys } from "@/src/api/keys";
import { packageOrdersService } from "@/src/services/packageOrders.service";

/** After the checkout closes: ask the backend this many times, this far apart (about 30 s, the backend guide's advice), then say it is not confirmed yet. */
export const packagePaymentPolling = { attempts: 10, intervalMs: 3_000 };

export type PackagePaymentState =
  /** Nothing asked yet (the checkout is open, or has not been opened). */
  | { kind: "waiting" }
  | { kind: "checking"; attempt: number }
  | { kind: "paid" }
  /** Paystack reported another amount or currency: the order is NOT paid, support reviews it. */
  | { kind: "unmatched" }
  /** Money arrived after the order expired: support reviews it. */
  | { kind: "late_money" }
  /** The cap ran out, or the backend could not be asked. Nothing is marked paid. */
  | { kind: "not_confirmed"; message: string | null };

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Confirms a package payment by asking the backend (`verify-payment`), never by trusting that the browser closed. `check()` polls
 * with a cap and settles on a terminal answer; a second call while one is running is ignored.
 */
export function usePackagePaymentCheck(orderId: string) {
  const client = useQueryClient();
  const [state, setState] = useState<PackagePaymentState>({ kind: "waiting" });
  const running = useRef(false);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const check = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    let lastError: string | null = null;
    const finish = (next: PackagePaymentState) => {
      void client.invalidateQueries({ queryKey: queryKeys.packageOrders });
      if (alive.current) setState(next);
    };
    try {
      for (let attempt = 1; attempt <= packagePaymentPolling.attempts; attempt++) {
        if (!alive.current) return;
        setState({ kind: "checking", attempt });
        try {
          const { outcome } = await packageOrdersService.verify(orderId);
          lastError = null;
          if (outcome === "paid" || outcome === "already_paid") return finish({ kind: "paid" });
          if (outcome === "amount_mismatch") return finish({ kind: "unmatched" });
          if (outcome === "paid_after_expiry") return finish({ kind: "late_money" });
          // "pending": Paystack says not paid (yet); ask again.
        } catch (error) {
          lastError = messageForError(error);
          // A refusal (not your order, no such order) will not change by asking again. A 5xx or no network might.
          if (error instanceof ApiError && error.status >= 400 && error.status < 500) break;
        }
        if (attempt < packagePaymentPolling.attempts) await wait(packagePaymentPolling.intervalMs);
      }
      if (alive.current) setState({ kind: "not_confirmed", message: lastError });
    } finally {
      running.current = false;
    }
  }, [orderId, client]);

  return { state, check };
}
