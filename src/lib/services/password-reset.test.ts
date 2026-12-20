import { AuthApiError, type AuthError, AuthRetryableFetchError, AuthUnknownError } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { emailError, failedForAnyAddress, isRecoverySession, newPasswordErrors } from "@/lib/services/password-reset";

const NOW = new Date("2026-12-20T12:00:00Z");
const secondsBeforeNow = (seconds: number) => NOW.getTime() / 1000 - seconds;
const token = (claims: unknown) => `header.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.signature`;

describe("a recovery session", () => {
  it.each<[string, unknown, boolean]>([
    ["from a link opened just now", [{ method: "otp", timestamp: secondsBeforeNow(0) }], true],
    ["from a link opened exactly an hour ago", [{ method: "otp", timestamp: secondsBeforeNow(3600) }], true],
    ["from a link opened over an hour ago", [{ method: "otp", timestamp: secondsBeforeNow(3601) }], false],
    ["from a password", [{ method: "password", timestamp: secondsBeforeNow(0) }], false],
    ["without a time", [{ method: "otp" }], false],
    ["without a method", [], false],
    ["with a malformed list", "otp", false],
    ["with an empty entry", [null], false],
  ])("%s", (_, amr, expected) => {
    expect(isRecoverySession(token({ amr }), NOW)).toBe(expected);
  });

  it("is read from a token whose base64url text uses - and _", () => {
    const accessToken = token({ name: "ÿÿÿ>>>???", amr: [{ method: "otp", timestamp: secondsBeforeNow(0) }] });
    expect(accessToken).toMatch(/[-_]/);
    expect(isRecoverySession(accessToken, NOW)).toBe(true);
  });

  it.each(["", "fake-access-token", "a.b.c"])("is not read from an unreadable token: %j", (accessToken) => {
    expect(isRecoverySession(accessToken, NOW)).toBe(false);
  });
});

describe("the new password", () => {
  it.each<[string, string, string, object]>([
    ["6 characters", "abcdef", "abcdef", {}],
    ["72 bytes", "a".repeat(72), "a".repeat(72), {}],
    ["5 characters", "abcde", "abcde", { password: "Password must be at least 6 characters" }],
    ["73 bytes", "a".repeat(73), "a".repeat(73), { password: "Password can't be longer than 72 characters" }],
    [
      "37 letters of 2 bytes",
      "ż".repeat(37),
      "ż".repeat(37),
      { password: "Password can't be longer than 72 characters" },
    ],
    ["another confirmation", "abcdef", "abcdeg", { confirmPassword: "Passwords do not match" }],
    ["nothing", "", "", { password: "Password is required", confirmPassword: "Please confirm your password" }],
  ])("%s", (_, password, confirmation, expected) => {
    expect(newPasswordErrors(password, confirmation)).toEqual(expected);
  });
});

it.each([
  ["", "Email is required"],
  ["  ", "Email is required"],
  ["person", "Enter a valid email address"],
  ["person@example", "Enter a valid email address"],
  ["person@example.com", undefined],
])("the address %j", (email, expected) => {
  expect(emailError(email)).toBe(expected);
});

describe("a failed request may be reported only if it cannot depend on the address", () => {
  it.each<[string, AuthError, boolean]>([
    ["no response", new AuthRetryableFetchError("x", 0), true],
    ["502", new AuthRetryableFetchError("x", 502), true],
    ["503", new AuthRetryableFetchError("x", 503), true],
    ["504, perhaps while sending", new AuthRetryableFetchError("x", 504), false],
    ["500, the email could not be sent", new AuthRetryableFetchError("x", 500), false],
    ["too many requests", new AuthApiError("x", 429, "over_request_rate_limit"), true],
    ["too many emails", new AuthApiError("x", 429, "over_email_send_rate_limit"), false],
    ["an address outside the team", new AuthApiError("x", 400, "email_address_not_authorized"), false],
    ["an unknown error", new AuthUnknownError("x", null), false],
  ])("%s", (_, error, expected) => {
    expect(failedForAnyAddress(error)).toBe(expected);
  });
});
