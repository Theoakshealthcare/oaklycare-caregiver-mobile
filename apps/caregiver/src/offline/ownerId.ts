/**
 * The user id inside an access token (its `sub`), read on the phone with no network. The offline queue and the drafts are keyed by
 * it, so they work after the app was killed offline, when `GET /auth/me` cannot be asked. The token may be expired: only the
 * claim is read, and the server still verifies the token on every request.
 */
export function ownerIdFromToken(token: string | null | undefined): string | null {
  if (!token) return null;
  const part = token.split(".")[1];
  if (!part) return null;
  try {
    const base64 = part.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const json = atob(padded); // present in Hermes and in Node; the payload is ASCII (ids and numbers)
    const sub = (JSON.parse(json) as { sub?: unknown }).sub;
    return typeof sub === "string" && sub.length > 0 ? sub : null;
  } catch {
    return null;
  }
}
