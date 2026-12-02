import type React from "react";

import { Card, DetailRow } from "@/src/components/ui/card";
import Text from "@/src/components/ui/text";
import { theme } from "@/src/constants/theme";
import { formatDateTime } from "@/src/domain/format";
import { utcIso } from "@/src/domain/dates";
import { lagosToday, refundStatusText, type Cancellation } from "@/src/domain/packageLifecycle";
import { formatDay } from "@/src/domain/packageOrders";
import { formatKobo } from "@/src/domain/packages";

/**
 * A cancelled package (cancel guide, sections 2.3 and 4): when care ends, who cancelled, and where the refund stands. The suggested
 * amount is shown as a suggestion; "refunded" appears only when the server says `succeeded`.
 */
const CancellationSection: React.FC<{ cancellation: Cancellation }> = ({ cancellation: c }) => {
  const ends = c.effective_on;
  // Cancelled before the term started: `effective_on` is the cancel day, not an end of care that ever ran.
  // Care that ends the day it is cancelled (a package nobody ever came to): there is nothing left to continue.
  const endsOnCancelDay = !!ends && ends === lagosToday(Date.parse(utcIso(c.cancelled_at)));
  const careLine = c.months_used === 0
    ? "Cancelled before your care started, so no visits will happen."
    : endsOnCancelDay
    ? `Cancelled on ${formatDay(ends)}. No more visits will happen.`
    : ends
    ? ends >= lagosToday()
      ? `Your care continues until ${formatDay(ends)}. The months after it are cancelled.`
      : `Your care ended on ${formatDay(ends)}.`
    : null;
  const refund = c.refund;
  return (
    <Card>
      <Text weight="bold" accessibilityRole="header">
        Cancellation
      </Text>
      {careLine ? <Text variant="small">{careLine}</Text> : null}
      <DetailRow label="Cancelled" value={`${formatDateTime(utcIso(c.cancelled_at))}${c.cancelled_by === "admin" ? ", by Oakly" : ""}`} />
      {c.reason ? <DetailRow label="Reason" value={c.reason} /> : null}
      {refund ? (
        <>
          <Text variant="small" weight="bold" color={refund.status === "succeeded" ? theme.colors.successTitle : theme.colors.text} testID="refund-status">
            {refundStatusText(refund)}
          </Text>
          {refund.suggested_kobo !== null && refund.approved_kobo === null ? (
            <DetailRow label="Suggested refund" value={`${formatKobo(refund.suggested_kobo)} (Oakly approves the amount)`} />
          ) : null}
          {refund.approved_kobo !== null ? <DetailRow label="Approved refund" value={formatKobo(refund.approved_kobo)} /> : null}
          {refund.status !== "succeeded" && refund.refunded_kobo > 0 ? <DetailRow label="Sent so far" value={formatKobo(refund.refunded_kobo)} /> : null}
        </>
      ) : (
        <Text variant="small" color={theme.colors.textLight}>
          Nothing was paid that can be refunded.
        </Text>
      )}
    </Card>
  );
};

export default CancellationSection;
