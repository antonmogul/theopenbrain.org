// What a password reset link brings back (OPENBRAIN-67).
//
// Supabase's email link ends on the app with its result in the URL hash:
//   #access_token=…&refresh_token=…&expires_in=3600&type=recovery   (good)
//   #error=access_denied&error_code=otp_expired&error_description=… (stale)
// Nothing in the app read either, so a reset could be asked for and never
// finished. The page it lands on depends on the project's redirect list, so
// the router sends any page that arrives with one of these to
// /reset-password.

/**
 * @param {string} hash - `location.hash` or a route's `hash`, with or without "#"
 * @returns {{ kind: "recovery", accessToken: string, refreshToken: string,
 *   expiresIn: number } | { kind: "expired" } | null}
 */
export function readRecoveryHash(hash) {
  const text = String(hash || "").replace(/^#/, "");
  if (!text.includes("=")) return null;
  const params = new URLSearchParams(text);

  if (params.get("type") === "recovery" && params.get("access_token")) {
    return {
      kind: "recovery",
      accessToken: params.get("access_token"),
      refreshToken: params.get("refresh_token") || "",
      expiresIn: Number(params.get("expires_in")) || 3600,
    };
  }
  // A used or timed-out link. Supabase gives the same answer for both.
  if (params.get("error_code") === "otp_expired") return { kind: "expired" };
  return null;
}

/** The fewest characters a new password may have (Settings asks the same). */
export const MIN_PASSWORD = 8;

/** Why this pair of entries can't be saved, in plain words; "" when it can. */
export function passwordProblem(password, again) {
  if (password.length < MIN_PASSWORD)
    return `Use at least ${MIN_PASSWORD} characters.`;
  if (password !== again) return "The two passwords don't match.";
  return "";
}
