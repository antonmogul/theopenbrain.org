// OPENBRAIN-67: a password reset could be asked for and never finished,
// because nothing read what the email's link brought back.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MIN_PASSWORD,
  passwordProblem,
  readRecoveryHash,
} from "@/utils/passwordRecovery";
import {
  completeRecoveryREST,
  getSessionFromStorage,
  getStorageKey,
  resetPasswordREST,
} from "@/utils/authHelpers";

const GOOD =
  "#access_token=tok-a&expires_in=3600&refresh_token=tok-r&token_type=bearer&type=recovery";

describe("readRecoveryHash", () => {
  it("reads a reset link's token", () => {
    expect(readRecoveryHash(GOOD)).toEqual({
      kind: "recovery",
      accessToken: "tok-a",
      refreshToken: "tok-r",
      expiresIn: 3600,
    });
  });

  it("knows a used or timed-out link", () => {
    expect(
      readRecoveryHash(
        "#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired"
      )
    ).toEqual({ kind: "expired" });
  });

  it("leaves every other hash alone", () => {
    for (const hash of [
      "",
      "#",
      "#photoreceptors",
      "#3",
      // A sign-up confirmation or magic link is not a reset.
      "#access_token=tok-a&refresh_token=tok-r&type=signup",
      "#type=recovery",
      undefined,
    ])
      expect(readRecoveryHash(hash)).toBe(null);
  });
});

describe("passwordProblem", () => {
  it("asks for the same length as Settings and for two matching entries", () => {
    expect(MIN_PASSWORD).toBe(8);
    expect(passwordProblem("short", "short")).toContain("at least 8");
    expect(passwordProblem("long enough", "long enoguh")).toContain(
      "don't match"
    );
    expect(passwordProblem("long enough", "long enough")).toBe("");
  });
});

describe("the reset requests", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal("fetch", vi.fn());
  });
  afterEach(() => vi.unstubAllGlobals());

  const reply = (status, body) => ({
    ok: status < 400,
    status,
    json: async () => body,
  });

  it("asks for the link to come back to /reset-password", async () => {
    fetch.mockResolvedValue(reply(200, {}));
    await resetPasswordREST("maya@example.org");
    const [url, options] = fetch.mock.calls[0];
    expect(url).toContain("/auth/v1/recover?redirect_to=");
    expect(decodeURIComponent(url)).toContain(
      `${window.location.origin}/reset-password`
    );
    expect(JSON.parse(options.body)).toEqual({ email: "maya@example.org" });
  });

  it("saves the password with the link's token and signs the reader in", async () => {
    fetch.mockResolvedValue(
      reply(200, { id: "u1", email: "maya@example.org" })
    );
    const link = readRecoveryHash(GOOD);
    const { error } = await completeRecoveryREST(link, "a new password");

    expect(error).toBe(null);
    const [url, options] = fetch.mock.calls[0];
    expect(url).toMatch(/\/auth\/v1\/user$/);
    expect(options.method).toBe("PUT");
    expect(options.headers.Authorization).toBe("Bearer tok-a");
    expect(JSON.parse(options.body)).toEqual({ password: "a new password" });

    const session = getSessionFromStorage();
    expect(session.access_token).toBe("tok-a");
    expect(session.refresh_token).toBe("tok-r");
    expect(session.user.id).toBe("u1");
    expect(session.expires_at).toBeGreaterThan(Date.now() / 1000);
  });

  it("signs nobody in when the link is refused", async () => {
    fetch.mockResolvedValue(reply(401, { msg: "invalid JWT" }));
    const { error } = await completeRecoveryREST(
      readRecoveryHash(GOOD),
      "a new password"
    );
    expect(error.status).toBe(401);
    expect(localStorage.getItem(getStorageKey())).toBe(null);
  });
});
