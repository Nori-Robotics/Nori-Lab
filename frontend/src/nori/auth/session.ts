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
// last-resort fallback. Its `_getErrorMessage` tries `msg`, `message`,
// `error_description`, `error` on the parsed response body and, finding none of
// them a string, returns `JSON.stringify(body)` (lib/fetch.js:17); that value
// becomes the AuthApiError's message (lib/fetch.js:74). So an error response
// whose JSON body is empty — a gateway rejection rather than a GoTrue one —
// reaches the user as the two characters `{}`.
//
// Two things were wrong with surfacing that verbatim. It tells the user
// nothing, and it threw away the one piece of information that WOULD have
// identified the failure: the HTTP status, which the SDK carries on
// AuthApiError.status but which never reached the screen. A screenshot of the
// error was therefore undiagnosable without the project's auth logs.
//
// So: keep any message that carries meaning, and replace the ones that do not
// with a sentence plus the status code.
// ---------------------------------------------------------------------------

/** Messages that are technically strings but convey nothing to a reader. */
function isOpaque(message: string): boolean {
  const m = message.trim();
  // `{}` and `[]` come from JSON.stringify of an empty body; `[object Object]`
  // from a String() of one. Bare `{...}` is a stringified body we also can't show.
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
 * `action` names what the user was trying to do ("Sign up", "Sign in") and is
 * used only in the fallback, so the sentence reads as something that happened
 * rather than as a code.
 */
export function authErrorMessage(err: unknown, action: string): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (!isOpaque(raw)) return raw;

  // Opaque. Say what we know — which is the status, when there is one.
  const status = (err as { status?: unknown })?.status;
  const code = (err as { code?: unknown })?.code;
  const detail = [
    typeof status === "number" ? `HTTP ${status}` : null,
    typeof code === "string" && code ? code : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return detail
    ? `${action} failed — the authentication service returned an error with no message (${detail}). Please try again; if it keeps happening, send us this code.`
    : `${action} failed — couldn't reach the authentication service. Check your connection and try again.`;
}
