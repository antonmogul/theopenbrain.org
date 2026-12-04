/*
 * useNotice — the app's one way to report a result (OPENBRAIN-72, D3).
 *
 * `notify` is what the browser's `alert()` was, as the ink toast the
 * dashboard, the deck list and the two editors each drew for themselves: one
 * line at the foot of the page, read out by a live region, with Dismiss and an
 * optional action (Undo). One NoticeHost, mounted once in App.vue (and by
 * Storybook's preview), draws it.
 *
 *   notify("Link copied.");
 *   notify("The version wasn't deleted. Try again.", { error: true });
 *   notify("Slide deleted.", { action: { label: "Undo", run: undo } });
 *
 * A new notice replaces the one on screen. A plain notice leaves after 6 s and
 * one with an action after 10 s; the clock stops while the pointer or the
 * keyboard is on it. An error stays until it is dismissed or replaced, or the
 * page changes: it may be the only word that something was not saved.
 *
 * Say what happened in the reader's words. The server's reply goes to the
 * console, never into the message.
 */
import { shallowRef } from "vue";

export const NOTICE_MS = 6000;
export const NOTICE_ACTION_MS = 10000;

/** The notice on screen: { id, message, error, action, duration } or null. */
export const notice = shallowRef(null);
let seq = 0;

/**
 * @param {string} message
 * @param {{ error?: boolean, action?: { label: string, run: () => unknown } | null,
 *   duration?: number }} [options] `duration` in ms; 0 keeps it until dismissed.
 * @returns {() => void} dismisses this notice, if it is still the one showing
 */
export function notify(
  message,
  { error = false, action = null, duration } = {}
) {
  const id = ++seq;
  notice.value = {
    id,
    message: String(message ?? ""),
    error: Boolean(error),
    action: action?.run ? action : null,
    duration:
      duration ?? (error ? 0 : action?.run ? NOTICE_ACTION_MS : NOTICE_MS),
  };
  return () => {
    if (notice.value?.id === id) notice.value = null;
  };
}

export function dismissNotice() {
  notice.value = null;
}
