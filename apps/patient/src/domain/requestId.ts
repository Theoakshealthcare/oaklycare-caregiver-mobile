/**
 * A random v4-shaped id for the `request_id` of a reschedule (an idempotency key, not a secret). Hermes has no
 * `crypto.randomUUID` to rely on, so it is built from `Math.random`; two attempts colliding is as unlikely as with a UUID.
 */
export function newRequestId(): string {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}
