// NORI: Additive file. Session/JWT helpers on top of the Supabase client.
//
// The Supabase JS SDK owns token storage and auto-refresh; these helpers expose the
// pieces the rest of the app needs: the current access token (for the `X-Nori-JWT`
// header), sign-in/sign-out, and a subscription to auth changes.

import type { Session } from "@supabase/supabase-js";
import { getSupabase, isSupabaseReady, whenSupabaseSettled } from "./supabase";

/**
 * Current Supabase access token (JWT), or null if signed out / not configured.
 * The SDK refreshes the token transparently, so reading it per-request is cheap and
 * always returns a valid (unexpired) token when a session exists.
 *
 * Waits for the auth bootstrap gate first: on a hard refresh, pages fire
 * authenticated fetches concurrently with NoriProvider's async init, and
 * answering `null` during that window sends requests without an auth header
 * (backend 401 "Missing or malformed Authorization header") despite a valid
 * persisted session. Waiting turns the race into a few-ms delay.
 */
export async function getAccessToken(): Promise<string | null> {
  await whenSupabaseSettled();
  if (!isSupabaseReady()) return null;
  const { data } = await getSupabase().auth.getSession();
  return data.session?.access_token ?? null;
}

export async function getSession(): Promise<Session | null> {
  if (!isSupabaseReady()) return null;
  const { data } = await getSupabase().auth.getSession();
  return data.session;
}

export async function signInWithPassword(email: string, password: string): Promise<Session> {
  const { data, error } = await getSupabase().auth.signInWithPassword({ email, password });
  if (error) throw error;
  if (!data.session) throw new Error("Sign-in succeeded but no session was returned.");
  return data.session;
}

export interface SignUpResult {
  /** Present only when the Supabase project has email confirmation disabled; when
   * present, NoriProvider observes it and provisions the customer automatically. */
  session: Session | null;
  /** True when a confirmation email was sent and the user must confirm before a
   * session exists (Supabase's default for new projects). */
  needsEmailConfirmation: boolean;
}

/** Register a new user via Supabase Auth. Whether a session is returned immediately
 * depends on the project's email-confirmation setting; the caller handles both.
 * When confirmation is ON, Supabase returns no session and sends an email whose
 * link lands on `emailRedirectTo` (must be allowlisted in Auth → URL Config). */
export async function signUp(email: string, password: string): Promise<SignUpResult> {
  const emailRedirectTo = `${window.location.origin}/nori/auth/callback`;
  const { data, error } = await getSupabase().auth.signUp({
    email,
    password,
    options: { emailRedirectTo },
  });
  if (error) throw error;
  return { session: data.session, needsEmailConfirmation: !data.session };
}

/** Re-send the signup confirmation email (strict email verification). Supabase
 * does not reveal whether the address is registered/unconfirmed, so callers must
 * show a non-enumerating message. Lands on the same callback route. */
export async function resendConfirmation(email: string): Promise<void> {
  const emailRedirectTo = `${window.location.origin}/nori/auth/callback`;
  const { error } = await getSupabase().auth.resend({
    type: "signup",
    email,
    options: { emailRedirectTo },
  });
  if (error) throw error;
}

export async function signOut(): Promise<void> {
  if (!isSupabaseReady()) return;
  await getSupabase().auth.signOut();
}

/** Send a password-reset email. Supabase does NOT reveal whether the address has an
 * account (returns success regardless), so the caller must show a non-enumerating
 * message. The link lands on `redirectTo` (must be an allowlisted URL in the
 * Supabase project's Auth → URL Configuration) with a recovery token the SDK turns
 * into a short-lived recovery session. */
export async function sendPasswordReset(email: string): Promise<void> {
  const redirectTo = `${window.location.origin}/nori/reset-password`;
  const { error } = await getSupabase().auth.resetPasswordForEmail(email, { redirectTo });
  if (error) throw error;
}

/** Set a new password for the CURRENT session (a signed-in user, or a recovery
 * session established by a reset link). Requires an active session — callers on
 * the signed-in path should re-authenticate with the current password first. */
export async function updatePassword(newPassword: string): Promise<void> {
  const { error } = await getSupabase().auth.updateUser({ password: newPassword });
  if (error) throw error;
}

/** Subscribe to auth-state changes. Returns an unsubscribe function. */
export function onAuthStateChange(cb: (session: Session | null) => void): () => void {
  const { data } = getSupabase().auth.onAuthStateChange((_event, session) => cb(session));
  return () => data.subscription.unsubscribe();
}

// ---------------------------------------------------------------------------
// Turning an auth failure into something a person can act on.
//
// 2026-12-08: a signup attempt showed the user a form error reading exactly
// `{}`. That string is not ours and not GoTrue's — it is @supabase/auth-js's
// fallback, and it means something much more specific than it looks.
//
// `handleError` checks the status FIRST (lib/fetch.js:29). For 500, 501, 502,
// 503, 504 and the Cloudflare 52x codes it throws immediately:
//
//     throw new AuthRetryableFetchError(_getErrorMessage(error), error.status)
//
// `error` there is the fetch Response, NOT the parsed body — the body is never
// read on this path. `_getErrorMessage` looks for `msg`/`message`/
// `error_description`/`error` on it, finds none (a Response exposes only
// non-enumerable getters), and falls back to `JSON.stringify(response)`, which
// for a Response is `{}` (lib/fetch.js:17).
//
// So `{}` does not mean "the server sent an empty body". It means "the auth
// endpoint returned 5xx", and whatever GoTrue actually said was discarded by
// the SDK before we could see it. There is nothing to recover client-side; the
// real message only exists in the project's Auth logs.
//
// Below 5xx the body IS parsed and a real message almost always survives, so
// those must pass through untouched.
//
// Surfacing the raw message also threw away the one thing that identified the
// failure: the HTTP status, which the SDK carries on the error but which never
// reached the screen, leaving a screenshot undiagnosable.
// ---------------------------------------------------------------------------

/** Messages that are technically strings but convey nothing to a reader. */
function isOpaque(message: string): boolean {
  const m = message.trim();
  // `{}` is a stringified Response (any 5xx; see above). `[]`/`[object Object]`
  // and any other stringified body are the same class of non-message.
  return (
    m === "" ||
    m === "{}" ||
    m === "[]" ||
    m === "[object Object]" ||
    (m.startsWith("{") && m.endsWith("}"))
  );
}

/**
 * A human-readable message for an error thrown by any auth call.
 *
 * `action` names what the user was attempting ("Sign up", "Sign in") and is
 * used only in the fallback, so the sentence reads as an event rather than a
 * code. Meaningful messages from the service are returned verbatim.
 */
export function authErrorMessage(err: unknown, action: string): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (!isOpaque(raw)) return raw;

  const status = (err as { status?: unknown })?.status;
  const code = (err as { code?: unknown })?.code;
  const ref = [
    typeof status === "number" && status > 0 ? `HTTP ${status}` : null,
    typeof code === "string" && code ? code : null,
  ]
    .filter(Boolean)
    .join(" · ");

  // No status at all means the request never reached the service.
  if (!ref) {
    return `${action} failed. The authentication service could not be reached. Please check your connection and try again.`;
  }
  // 5xx is the service's own failure and is usually transient; anything else
  // is a rejection we simply have no text for.
  const serverSide = typeof status === "number" && status >= 500;
  return serverSide
    ? `${action} failed. The authentication service is temporarily unavailable (${ref}). Please try again shortly.`
    : `${action} could not be completed (${ref}). Please try again.`;
}
