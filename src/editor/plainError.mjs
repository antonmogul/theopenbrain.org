/*
 * What the chapter editor says when a save fails (OPENBRAIN-71). The
 * editor's own errors are already plain words ("This paragraph no longer
 * exists.") and pass through. The server's reply ("API Error 500: {…}") and
 * the browser's ("Failed to fetch") are for the console, not for an author:
 * they become one plain line that says what to do.
 */
const RAW = /^API Error \d+|failed to fetch|networkerror|load failed/i;
const SIGNED_OUT = /^API Error 401|no access token|jwt expired/i;
const NOT_ALLOWED = /^API Error 403|"code":\s*"42501"|row-level security/i;

/** The server's or the browser's own words, not ours. */
export const isRawError = (err) =>
  RAW.test(String(err?.message || "")) || typeof err?.status === "number";

/**
 * @param {unknown} err       what was thrown
 * @param {string} [fallback] what to say for a failure with no plain reason
 * @returns {string}
 */
export function plainError(
  err,
  fallback = "That didn't save. Check your connection and try again."
) {
  const text = String(err?.message || "");
  if (SIGNED_OUT.test(text) || err?.status === 401)
    return "You've been signed out, so that wasn't saved. Copy anything you'd lose, then sign in again.";
  if (NOT_ALLOWED.test(text) || err?.status === 403)
    return "Your account isn't allowed to change this chapter.";
  if (!text || isRawError(err)) return fallback;
  return text;
}
