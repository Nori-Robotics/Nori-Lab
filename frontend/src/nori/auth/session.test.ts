// Regression cover for the 2026-12-08 "{}" signup error.
//
// A user creating an account saw a form error reading exactly `{}`. The string
// is @supabase/auth-js's fallback: `_getErrorMessage` returns
// `JSON.stringify(body)` when the parsed error body has no `msg`/`message`/
// `error_description`/`error` string, and that becomes AuthApiError.message.
// These tests pin both halves: opaque messages are replaced, meaningful ones
// are never touched.

import { describe, expect, it } from "vitest";
import { authErrorMessage } from "./session";

/** Stand-in for AuthApiError — same shape the SDK throws (message + status + code). */
class FakeAuthApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

describe("authErrorMessage", () => {
  it("replaces the literal {} the SDK produces for an empty error body", () => {
    const msg = authErrorMessage(new FakeAuthApiError("{}", 401), "Sign up");
    expect(msg).not.toBe("{}");
    expect(msg).toContain("Sign up failed");
    expect(msg).toContain("HTTP 401");
  });

  it("names the action it was given", () => {
    expect(authErrorMessage(new FakeAuthApiError("{}", 500), "Sign in")).toContain(
      "Sign in failed"
    );
  });

  it("includes the error code when the SDK supplied one", () => {
    const msg = authErrorMessage(new FakeAuthApiError("{}", 429, "over_request_rate_limit"), "Sign up");
    expect(msg).toContain("HTTP 429");
    expect(msg).toContain("over_request_rate_limit");
  });

  it("keeps a real GoTrue message verbatim", () => {
    const real = "User already registered";
    expect(authErrorMessage(new FakeAuthApiError(real, 400, "user_already_exists"), "Sign up")).toBe(
      real
    );
  });

  it("keeps the unconfirmed-email message intact, so the resend affordance still matches", () => {
    const real = "Email not confirmed";
    const out = authErrorMessage(new FakeAuthApiError(real, 400, "email_not_confirmed"), "Sign in");
    expect(out).toBe(real);
    expect(/not confirmed|confirm your email/i.test(out)).toBe(true);
  });

  it.each(["", "   ", "[]", "[object Object]", '{"foo":1}'])(
    "treats %j as opaque",
    (raw) => {
      expect(authErrorMessage(new FakeAuthApiError(raw, 400), "Sign up")).toContain(
        "Sign up failed"
      );
    }
  );

  it("falls back to a connection message when there is no status (network failure)", () => {
    // looksLikeFetchResponse() false -> AuthRetryableFetchError with status 0,
    // but a bare thrown non-Error has neither.
    const msg = authErrorMessage({}, "Sign up");
    expect(msg).toContain("couldn't reach the authentication service");
  });
});
