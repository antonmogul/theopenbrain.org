/*
 * useConfirm — the app's one way to ask "are you sure?" (OPENBRAIN-72, D3).
 *
 * `askToConfirm` is what the browser's `confirm()` was, as the dashboard's own
 * ConfirmDialog: it returns a promise of true (confirmed) or false (Cancel,
 * Escape, the close button, the backdrop). One ConfirmHost, mounted once in
 * App.vue (and by Storybook's preview), draws whichever question is open.
 *
 *   if (!(await askToConfirm({
 *     title: "Delete this version?",
 *     message: "This can't be undone.",
 *     confirmLabel: "Delete version",
 *   }))) return;
 *
 * Options: title, message, confirmLabel, cancelLabel, variant
 * ("danger" | "warn" | "info"; danger by default, as ConfirmDialog).
 *
 * Questions asked while one is open wait their turn. With no host on the page
 * the answer is false, the safe one, and a warning says why.
 *
 * Not named `confirm`: that shadows the browser's, and
 * src/__tests__/noBrowserDialogs.test.js fails on any call that looks like it.
 */
import { nextTick, shallowRef } from "vue";

/** The question on screen: the options plus `resolve`, or null. */
export const confirmRequest = shallowRef(null);
const waiting = [];
let hosts = 0;

function showNext() {
  confirmRequest.value = waiting.shift() || null;
}

/**
 * @param {string | { title?: string, message?: string, confirmLabel?: string,
 *   cancelLabel?: string, variant?: "danger" | "warn" | "info" }} options
 * @returns {Promise<boolean>}
 */
export function askToConfirm(options = {}) {
  const asked = typeof options === "string" ? { message: options } : options;
  return new Promise((resolve) => {
    if (!hosts) {
      console.warn(
        "askToConfirm: no <ConfirmHost> is mounted, so the answer is no.",
        asked
      );
      resolve(false);
      return;
    }
    waiting.push({ ...asked, resolve });
    if (!confirmRequest.value) showNext();
  });
}

/** The host's answer to the question on screen. */
export function answerConfirm(yes) {
  const request = confirmRequest.value;
  if (!request) return;
  confirmRequest.value = null;
  request.resolve(Boolean(yes));
  // The next question opens on a later tick, so the dialog closes and opens
  // again: focus goes back to the asker, then to the new Cancel.
  if (waiting.length) nextTick(() => confirmRequest.value || showNext());
}

/** ConfirmHost calls this while mounted; the return value unregisters it. */
export function registerConfirmHost() {
  hosts += 1;
  return () => {
    hosts -= 1;
    if (hosts > 0) return;
    // Nobody is left to draw the questions: answer them all "no".
    const open = [confirmRequest.value, ...waiting.splice(0)].filter(Boolean);
    confirmRequest.value = null;
    open.forEach((request) => request.resolve(false));
  };
}
