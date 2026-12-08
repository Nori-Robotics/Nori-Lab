// Regression cover for the 2026-12-08 "{}" signup error.
//
// A user creating an account saw a form error reading exactly `{}` (HTTP 500).
// That string is @supabase/auth-js's fallback for ANY 5xx: handleError checks
// the status first and stringifies the fetch Response itself, never the body,
// and a Response stringifies to `{}`. These tests pin both halves: opaque
// messages are replaced, meaningful ones are never touched.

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
  it("replaces the literal {} the SDK produces for a 5xx, and says it is transient", () => {
    // The reported case: signup, HTTP 500.
    const msg = authErrorMessage(new FakeAuthApiError("{}", 500), "Sign up");
    expect(msg).not.toBe("{}");
    expect(msg).toContain("Sign up failed");
    expect(msg).toContain("temporarily unavailable");
    expect(msg).toContain("HTTP 500");
  });

  it("does not call a non-5xx transient", () => {
    const msg = authErrorMessage(new FakeAuthApiError("{}", 401), "Sign up");
    expect(msg).toContain("HTTP 401");
    expect(msg).not.toContain("temporarily unavailable");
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

  it("carries no instruction to report a code to us", () => {
    const msg = authErrorMessage(new FakeAuthApiError("{}", 500), "Sign up");
    expect(msg).not.toMatch(/send us|contact|support|this code/i);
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
        "could not be completed"
      );
    }
  );

  it("treats status 0 as no status (the SDK uses it for a failed fetch)", () => {
    const msg = authErrorMessage(new FakeAuthApiError("{}", 0), "Sign up");
    expect(msg).toContain("could not be reached");
    expect(msg).not.toContain("HTTP 0");
  });

  it("falls back to a connection message when there is no status (network failure)", () => {
    // looksLikeFetchResponse() false -> AuthRetryableFetchError with status 0;
    // a status of 0 is not a real HTTP status, so it must not be printed.
    const msg = authErrorMessage({}, "Sign up");
    expect(msg).toContain("could not be reached");
  });
});
