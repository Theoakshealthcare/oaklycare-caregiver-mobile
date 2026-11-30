/**
 * Typed client for the Oakly backend.
 *
 * Types come from `schema.d.ts`, generated from the backend's OpenAPI spec (`pnpm api:sync`).
 * A backend change that renames or removes a field breaks the build of every app that uses it.
 *
 *   const api = createOaklyClient({ baseUrl, getAccessToken, onUnauthorized });
 *   const { data, error, response } = await api.GET("/api/v1/auth/me");
 *
 * Errors follow FastAPI's shape: `{ detail: string | object }`. Use `errorMessage()` to show one.
 */
import createClient, { type Middleware } from "openapi-fetch";

import type { components, paths } from "./schema";

export type { components, paths };
export type Schemas = components["schemas"];

export interface OaklyClientOptions {
  /** Server origin, e.g. "https://api.oaklycare.com" (paths already include /api/v1). */
  baseUrl: string;
  /** Current access token, or null when signed out. */
  getAccessToken: () => string | null | Promise<string | null>;
  /**
   * Called once on a 401 for an authenticated request. Return a new access token to retry the
   * request once (e.g. after POST /auth/refresh), or null to give up (sign the user out).
   */
  onUnauthorized?: () => Promise<string | null>;
  fetch?: typeof globalThis.fetch;
  /** Give up on a request that has not answered after this many milliseconds. Default 20 s. */
  timeoutMs?: number;
  /** The same for a file upload, which is allowed longer. Default 120 s. */
  uploadTimeoutMs?: number;
  /** Refuse a 401 retry unless both tokens are readable and belong to the same user (see `sameSubject`). Default false. */
  requireSameUser?: boolean;
}

const RETRIED = "x-oakly-retried";

/** The `sub` (user id) inside a JWT access token, read with no network and no signature check; null for anything else. */
export function tokenSubject(token: string | null | undefined): string | null {
  const part = token?.split(".")[1];
  if (!part) return null;
  try {
    const base64 = part.replace(/-/g, "+").replace(/_/g, "/");
    const sub = (JSON.parse(atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4))) as { sub?: unknown }).sub;
    return typeof sub === "string" && sub.length > 0 ? sub : null;
  } catch {
    return null;
  }
}

/**
 * May a request that went out with `original` be sent again with `fresh` after a 401? Only for the same user. The refresh hands back
 * the tokens of whoever is signed in NOW: if the account switched while the request was on the wire, retrying would send the first
 * account's request (a care note, a reading) under the second account's token. With `strict` (the caregiver app) a token whose `sub`
 * cannot be decoded, on either side, fails CLOSED: no retry. Without it an opaque `original` has nothing to compare and is allowed
 * (the other apps and the tests that use opaque tokens).
 */
export function sameSubject(original: string | null | undefined, fresh: string | null | undefined, strict = false): boolean {
  const before = tokenSubject(original);
  if (before === null) return !strict;
  return tokenSubject(fresh) === before;
}

export const DEFAULT_TIMEOUT_MS = 20_000;
export const DEFAULT_UPLOAD_TIMEOUT_MS = 120_000;

/**
 * Wraps a fetch so a request with no answer after `ms` is abandoned. Without this, a stalled connection leaves
 * the app on a spinner for as long as the OS keeps the socket (minutes: the owner waited 60-300 s on staging).
 * The failure is a `TypeError("Network request timed out")`, which `isNetworkFailure` already reports as "never
 * completed", so every screen shows its usual "can't reach Oakly" message. The timer ends when the response
 * starts, so a slow body read is not cut off. A caller's own abort signal still works.
 */
export function withTimeout(getFetch: () => typeof globalThis.fetch, ms: number): typeof globalThis.fetch {
  return async (input, init) => {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, ms);
    const callerSignal = init?.signal ?? (input instanceof Request ? input.signal : undefined);
    const onCallerAbort = () => controller.abort();
    if (callerSignal?.aborted) controller.abort();
    else callerSignal?.addEventListener("abort", onCallerAbort, { once: true });
    try {
      return await getFetch()(input, { ...init, signal: controller.signal });
    } catch (error) {
      if (timedOut) throw new TypeError("Network request timed out");
      throw error;
    } finally {
      clearTimeout(timer);
      callerSignal?.removeEventListener("abort", onCallerAbort);
    }
  };
}

export function createOaklyClient(options: OaklyClientOptions) {
  // Resolved per call, so a fetch installed after the client was built is used.
  const baseFetch = () => options.fetch ?? globalThis.fetch;
  const timedFetch = withTimeout(baseFetch, options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const client = createClient<paths>({ baseUrl: options.baseUrl, fetch: timedFetch });
  // Unread clones of authenticated requests, keyed by the request openapi-fetch sends.
  const unread = new WeakMap<Request, Request>();

  const auth: Middleware = {
    async onRequest({ request }) {
      const token = await options.getAccessToken();
      if (token && !request.headers.has("Authorization")) {
        request.headers.set("Authorization", `Bearer ${token}`);
      }
      // fetch consumes the request body, so keep an unread copy in case a 401 needs a retry.
      if (options.onUnauthorized && request.headers.has("Authorization")) {
        unread.set(request, request.clone());
      }
      return request;
    },
    // Return undefined to keep the response as is. openapi-fetch rejects any returned value that is not
    // `instanceof` the global Response, and React Native's fetch returns responses that fail that check,
    // so handing the original back broke every call in the app (login included).
    async onResponse({ request, response }) {
      if (
        response.status !== 401 ||
        !options.onUnauthorized ||
        !request.headers.has("Authorization") ||
        request.headers.has(RETRIED)
      ) {
        return undefined;
      }
      const original = unread.get(request);
      unread.delete(request);
      if (!original) return undefined;
      const fresh = await options.onUnauthorized();
      if (!fresh) return undefined;
      // Never re-send under another account: the 401 stands (the caller treats it as "try again later", under the right account).
      if (!sameSubject(request.headers.get("Authorization")?.replace(/^Bearer /i, ""), fresh, options.requireSameUser)) return undefined;
      const retry = new Request(original, { headers: new Headers(original.headers) });
      retry.headers.set("Authorization", `Bearer ${fresh}`);
      retry.headers.set(RETRIED, "1");
      // Typed structurally: on React Native this is often NOT a global Response, even though the DOM
      // types say fetch always returns one.
      const retried: Pick<Response, "text" | "status" | "statusText" | "headers"> = await timedFetch(retry);
      if (retried instanceof Response) return retried;
      // Same React Native mismatch: rebuild it as a global Response so openapi-fetch accepts it.
      return new Response(await retried.text(), {
        status: retried.status,
        statusText: retried.statusText,
        headers: retried.headers,
      });
    },
  };
  client.use(auth);

  const send = withTimeout(baseFetch, options.uploadTimeoutMs ?? DEFAULT_UPLOAD_TIMEOUT_MS);
  const baseUrl = options.baseUrl.replace(/\/+$/, "");

  /**
   * Multipart upload (`FormData` body), sent with plain `fetch(url, init)` and never through a
   * `Request` object. openapi-fetch wraps every call in `new Request(url, { body })`, and React Native's
   * `Request` cannot carry a `{ uri, name, type }` file part: the call dies before leaving the device
   * and surfaces as a bogus network error. Content-Type is deliberately not set, so fetch adds
   * `multipart/form-data` with the boundary. Auth matches the client: bearer token, and one
   * refresh-and-retry on 401 (the same FormData is re-sent; a file part is a descriptor, not a stream).
   *
   * A rejection from `fetch` means the request never completed (offline, DNS, refused, timeout) and is
   * passed up as is. Resolves like openapi-fetch: `{ data }` on 2xx, `{ error }` otherwise, plus `response`.
   */
  async function sendBody<T = unknown>(
    path: string,
    body: BodyInit,
    method: "POST" | "PUT" | "PATCH",
    contentType?: string,
  ): Promise<{ data?: T; error?: unknown; response: Response }> {
    const url = `${baseUrl}${path}`;
    const attempt = (token: string | null): Promise<Response> => {
      const headers: Record<string, string> = { Accept: "application/json" };
      if (contentType) headers["Content-Type"] = contentType;
      if (token) headers.Authorization = `Bearer ${token}`;
      return send(url, { method, headers, body });
    };

    const token = await options.getAccessToken();
    let response = await attempt(token);
    if (response.status === 401 && token && options.onUnauthorized) {
      const fresh = await options.onUnauthorized();
      if (fresh && sameSubject(token, fresh, options.requireSameUser)) response = await attempt(fresh);
    }

    const text = await response.text();
    let parsed: unknown = undefined;
    if (text) {
      try {
        parsed = JSON.parse(text) as unknown;
      } catch {
        parsed = undefined;
      }
    }
    // The caller names the response type from the generated schema; the body is not validated here.
    return response.ok ? { data: parsed as T | undefined, response } : { error: parsed ?? {}, response };
  }

  async function uploadMultipart<T = unknown>(
    path: string,
    form: FormData,
    method: "POST" | "PUT" | "PATCH" = "POST",
  ): Promise<{ data?: T; error?: unknown; response: Response }> {
    return sendBody<T>(path, form, method);
  }

  /**
   * A raw request body (an audio recording), sent the same way as `uploadMultipart`: plain `fetch(url, init)`, never a `Request`,
   * with the bearer token and one refresh-and-retry on 401 (the same bytes are re-sent). `Content-Type` is the file's own type.
   * A rejection from `fetch` means the request never completed and is passed up as is.
   */
  async function uploadBytes<T = unknown>(
    path: string,
    bytes: Uint8Array,
    contentType: string,
    method: "POST" | "PUT" | "PATCH" = "PUT",
  ): Promise<{ data?: T; error?: unknown; response: Response }> {
    return sendBody<T>(path, bytes as unknown as BodyInit, method, contentType);
  }

  return Object.assign(client, { uploadMultipart, uploadBytes });
}

export type OaklyClient = ReturnType<typeof createOaklyClient>;

/** Human-readable message from a FastAPI error body (`detail` may be a string, list or object). */
export function errorMessage(error: unknown, fallback = "Something went wrong. Please try again."): string {
  if (!error || typeof error !== "object") return fallback;
  const detail = (error as { detail?: unknown }).detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    const first = detail[0] as { msg?: unknown } | undefined;
    return typeof first?.msg === "string" ? first.msg : fallback;
  }
  if (detail && typeof detail === "object") {
    const message = (detail as { message?: unknown }).message;
    if (typeof message === "string") return message;
  }
  return fallback;
}

// ---- Multipart file parts (the expo/fetch trap) ----

/**
 * Multipart file parts that the React Native `fetch` of an Expo app can actually send.
 *
 * The trap: an Expo app's global `fetch` is `expo/fetch` (installed by `expo/src/winter/runtime.native.ts`),
 * not React Native's own. Its FormData conversion (`convertFormDataAsync`) accepts a string, a `Blob` or
 * any object with a `bytes()` method. React Native's classic `{ uri, name, type }` file descriptor is none
 * of those, so `fetch` throws `Unsupported FormDataPart implementation` before any request is made and
 * nothing reaches the server. Jest tests that mock `fetch` never see it.
 *
 * `filePart` builds a part `expo/fetch` accepts: `name` and `type` become the part's filename and
 * Content-Type, and `bytes()` reads the file only when the request is sent. The reader is injected so
 * this package keeps no native dependency; each app passes
 * `(uri) => new File(uri).bytes()` from `expo-file-system`.
 */

/** A local file as the pickers report it. */
export interface FilePartDescriptor {
  uri: string;
  name: string;
  type: string;
}

/** Reads a local file (a `file://` uri) into memory. */
export type ReadFileBytes = (uri: string) => Promise<Uint8Array>;

/** What `expo/fetch` accepts as a FormData file part (an object with `bytes()` plus `name` and `type`). */
export interface FilePart {
  readonly uri: string;
  readonly name: string;
  readonly type: string;
  bytes(): Promise<Uint8Array>;
}

export function filePart(file: FilePartDescriptor, readBytes: ReadFileBytes): FilePart {
  return {
    uri: file.uri,
    name: file.name,
    type: file.type,
    bytes: () => readBytes(file.uri),
  };
}

/** Appends a file part to a FormData (the DOM typings only know `Blob`, hence the cast). */
export function appendFilePart(form: FormData, field: string, part: FilePart): void {
  form.append(field, part as unknown as Blob);
}

// ---- Did the request never complete? ----

/**
 * Did a request fail because it never completed (offline, DNS, refused connection, timeout), as opposed
 * to a failure inside our own code (building the request, reading a file)?
 *
 * Each `fetch` reports "never completed" in its own way, so a plain `instanceof TypeError` is not enough:
 *   - React Native's fetch:  `TypeError: Network request failed` (or `... timed out`).
 *   - `expo/fetch`:          a plain `Error` whose message starts `fetch failed:`, e.g.
 *                            `fetch failed: UnexpectedException: Could not connect to the server.`
 *                            Only the native request raises this, so it always means the request ran.
 *   - Node (undici):         `TypeError: fetch failed`.
 *   - Browsers:              `TypeError: Failed to fetch` (Chrome), `Load failed` (Safari),
 *                            `NetworkError when attempting to fetch resource.` (Firefox).
 *
 * A programming or client error, such as expo/fetch's `Error: Unsupported FormDataPart implementation`
 * thrown while converting the body, matches none of them and must not blame the connection.
 */
const EXPO_FETCH_PREFIX = /^fetch failed(?::|$)/;
const EXPO_FETCH_ABORTED = /^fetch failed: The operation was aborted\.?$/;
const TYPE_ERROR_NETWORK = /^(Network request (failed|timed out)|Failed to fetch|Load failed|NetworkError when attempting to fetch resource\.?)$/;

export function isNetworkFailure(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const { message } = error;
  if (EXPO_FETCH_PREFIX.test(message)) return !EXPO_FETCH_ABORTED.test(message);
  return error instanceof TypeError && TYPE_ERROR_NETWORK.test(message);
}

// ---- Post-visit windows: chat and visit notes (backend #81) ----

/** `detail.code` of a coded FastAPI error body (`{ detail: { code, message } }`), else null. Read the code, never the sentence. */
export function errorCode(error: unknown): string | null {
  if (!error || typeof error !== "object") return null;
  const detail = (error as { detail?: unknown }).detail;
  if (!detail || typeof detail !== "object" || Array.isArray(detail)) return null;
  const code = (detail as { code?: unknown }).code;
  return typeof code === "string" ? code : null;
}

/** `409` on `POST /booking/chat/{id}/send`: the chat is closed (24 h after the visit, or the booking was cancelled). Nothing was saved. */
export const CHAT_CLOSED = "chat_closed";
/** `409` on `POST /booking/notes/{id}/create`: outside "in progress + 2 h after completion". */
export const VISIT_NOT_ACTIVE = "visit_not_active";
/** `404` on reading the caregiver's own notes after `notes_readable_until`. */
export const NOT_FOUND = "not_found";

export const isChatClosedError = (error: unknown): boolean => errorCode(error) === CHAT_CLOSED;
export const isVisitNotActiveError = (error: unknown): boolean => errorCode(error) === VISIT_NOT_ACTIVE;
export const isNotFoundCoded = (error: unknown): boolean => errorCode(error) === NOT_FOUND;

/** The API sends UTC timestamps without a zone (`2026-11-26T06:06:02.106091`); read them as UTC. Null for missing or unreadable. */
export function parseUtc(raw: string | null | undefined): Date | null {
  if (!raw) return null;
  const text = raw.trim().replace(" ", "T");
  const date = new Date(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(text) ? text : `${text}Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** The booking fields the windows read. Every one is optional: an older backend sends none of them, and a missing field means open. */
export interface WindowFields {
  status?: string | null;
  chat_open?: boolean | null;
  chat_closes_at?: string | null;
  notes_open?: boolean | null;
  notes_closes_at?: string | null;
  notes_readable_until?: string | null;
}

export type ChatWindow =
  | { open: true; /** Set once the visit is completed and the chat will close; null while there is no fixed end. */ closesAt: Date | null }
  | { open: false; reason: "cancelled" | "visit_over" };

/**
 * Whether the booking chat accepts messages. `chat_open === false` closes it; a missing field leaves it open (the server
 * has the last word: a send after the cutoff is a 409 `chat_closed`). A cancelled or declined booking says so by `status`.
 * A `chat_closes_at` already in the past closes it on the screen too, so a screen left open does not offer a send that
 * is certain to fail (the phone's clock can be wrong, so the server's `chat_open` stays the authority whenever it is sent).
 */
export function chatWindow(booking: WindowFields | null | undefined, now: number = Date.now()): ChatWindow {
  if (!booking) return { open: true, closesAt: null };
  const cancelled = booking.status === "cancelled" || booking.status === "declined";
  if (cancelled) return { open: false, reason: "cancelled" };
  if (booking.chat_open === false) return { open: false, reason: "visit_over" };
  const closesAt = parseUtc(booking.chat_closes_at);
  if (booking.chat_open == null && closesAt && closesAt.getTime() <= now) return { open: false, reason: "visit_over" };
  return { open: true, closesAt };
}

export interface NotesWindow {
  /** A note can be added now. A missing `notes_open` leaves it open (as before the windows existed). */
  open: boolean;
  /** The visit is completed and the add window ends at this time: show "You can add notes until ...". */
  closesAt: Date | null;
  /** After this time the caregiver can no longer read their notes for the visit (404 `not_found`). */
  readableUntil: Date | null;
}

export function notesWindow(booking: WindowFields | null | undefined): NotesWindow {
  if (!booking) return { open: true, closesAt: null, readableUntil: null };
  return {
    open: booking.notes_open !== false,
    closesAt: booking.status === "completed" ? parseUtc(booking.notes_closes_at) : null,
    readableUntil: parseUtc(booking.notes_readable_until),
  };
}
