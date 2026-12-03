import { notFound } from "next/navigation";

/**
 * Any console address no page answers (an unbuilt section such as /people, /admin/audit, /money/payments, or a typo).
 * Real routes are more specific, so they always win over this catch-all; it only hands the request to the console's
 * not-found page, which renders inside the console frame so the side nav stays.
 */
export default function UnknownConsolePage(): never {
  notFound();
}
