import {
  getCurrentScope,
  onScopeDispose,
  reactive,
  ref,
  shallowRef,
  watch,
} from "vue";
import {
  apiRequest,
  authedRequest,
  isApiConfigured,
} from "@/services/api/client";

/**
 * A lecture a student opened by its link, /lecture/<token> (OPENBRAIN-59):
 * the slides as they were published when the teacher made the session, and
 * the reader's own note on each slide.
 *
 * rpc/get_lecture (stable, so a GET) answers anyone who has the link with
 * { id, title, held_on, deck_title, slides, notes }; `notes` holds only the
 * caller's own and is empty for a visitor who isn't signed in. A bad token,
 * a deleted session, or the function not pushed yet is `unavailable`: it
 * never falls back to another deck.
 *
 * A note is saved by rpc/save_lecture_note, which reads the chapter anchor
 * from the slide itself, so the page never says where a note belongs. Notes
 * autosave SAVE_DELAY_MS after the last keystroke, one request at a time per
 * slide; `flush()` sends what is waiting (slide change, tab hidden, leaving).
 */

const TOKEN_RE = /^[0-9a-f]{32}$/;
export const SAVE_DELAY_MS = 800;
export const NOTE_MAX = 20000;

const isMissing = (err) =>
  err?.status === 404 || /PGRST20[25]/.test(String(err?.response || ""));

/** A sentence for a note that didn't save. */
export function noteErrorMessage(err) {
  const body = String(err?.response || err?.message || "");
  if (/note_too_long/.test(body)) return "This note is too long to save.";
  if (/lecture_not_found/.test(body))
    return "This lecture is no longer available, so the note can't be saved.";
  if (/slide_not_found/.test(body))
    return "This slide is no longer part of the lecture.";
  if (err?.status === 401 || err?.status === 403 || /42501/.test(body))
    return "Sign in again to save your notes.";
  return "Not saved. Check your connection.";
}

export function useLecture(
  tokenGetter,
  { load: loadRequest = apiRequest, save: saveRequest = authedRequest } = {}
) {
  const status = ref("loading"); // loading | ready | unavailable | error
  const lecture = shallowRef(null); // { id, title, heldOn, deckTitle }
  const entries = shallowRef([]);
  // slide id → the text in the box (what the reader sees, saved or not).
  const notes = reactive({});
  // slide id → "saved" | "pending" | "saving" | "error"
  const saveState = reactive({});
  const saveError = reactive({});

  const timers = new Map();
  const inFlight = new Map();
  const saved = new Map(); // slide id → the text the server has
  let run = 0;

  const token = () => String(tokenGetter?.() ?? "");

  function clearNotes() {
    for (const key of Object.keys(notes)) delete notes[key];
    for (const key of Object.keys(saveState)) delete saveState[key];
    for (const key of Object.keys(saveError)) delete saveError[key];
    timers.forEach((t) => clearTimeout(t));
    timers.clear();
    saved.clear();
  }

  // The server's notes, without touching a box the reader is typing in.
  function takeNotes(list) {
    for (const row of Array.isArray(list) ? list : []) {
      if (!row?.slide_id) continue;
      const text = String(row.content ?? "");
      saved.set(row.slide_id, text);
      const state = saveState[row.slide_id];
      if (state === "pending" || state === "saving" || state === "error")
        continue;
      notes[row.slide_id] = text;
      saveState[row.slide_id] = "saved";
    }
  }

  /** Load the lecture. `quiet` keeps the slides up (after signing in). */
  async function load({ quiet = false } = {}) {
    const mine = ++run;
    const t = token();
    if (!TOKEN_RE.test(t) || !isApiConfigured()) {
      clearNotes();
      lecture.value = null;
      entries.value = [];
      status.value = "unavailable";
      return;
    }
    if (!quiet) {
      status.value = "loading";
      clearNotes();
    }
    try {
      const result = await loadRequest(`rpc/get_lecture?p_token=${t}`);
      if (mine !== run) return;
      const slides = Array.isArray(result?.slides) ? result.slides : [];
      if (!result || typeof result !== "object" || !slides.length) {
        lecture.value = null;
        entries.value = [];
        status.value = "unavailable";
        return;
      }
      lecture.value = {
        id: result.id ?? null,
        title: result.title || result.deck_title || "Lecture",
        heldOn: result.held_on || "",
        deckTitle: result.deck_title || "",
      };
      entries.value = slides;
      takeNotes(result.notes);
      status.value = "ready";
    } catch (err) {
      if (mine !== run) return;
      if (quiet) return;
      status.value = isMissing(err) ? "unavailable" : "error";
    }
  }

  async function send(slideId) {
    timers.delete(slideId);
    // One request per slide at a time: the latest text goes when it returns.
    if (inFlight.has(slideId)) return inFlight.get(slideId);
    const text = String(notes[slideId] ?? "");
    if (text === (saved.get(slideId) ?? "")) {
      saveState[slideId] = "saved";
      return true;
    }
    saveState[slideId] = "saving";
    delete saveError[slideId];
    const t = token();
    const request = (async () => {
      try {
        await saveRequest("rpc/save_lecture_note", {
          method: "POST",
          body: JSON.stringify({
            p_token: t,
            p_slide_id: slideId,
            p_content: text,
          }),
        });
        if (t !== token()) return true;
        saved.set(slideId, text.trim() === "" ? "" : text);
        return true;
      } catch (err) {
        if (t !== token()) return false;
        saveState[slideId] = "error";
        saveError[slideId] = noteErrorMessage(err);
        return false;
      } finally {
        inFlight.delete(slideId);
      }
    })();
    inFlight.set(slideId, request);
    const ok = await request;
    if (!ok || t !== token()) return ok;
    // Typed on while it was saving: save again.
    if (String(notes[slideId] ?? "") !== text && !timers.has(slideId))
      return send(slideId);
    if (!timers.has(slideId)) saveState[slideId] = "saved";
    return ok;
  }

  /** The reader typed: keep the text and save it shortly. */
  function setNote(slideId, text) {
    if (!slideId) return;
    notes[slideId] = String(text ?? "").slice(0, NOTE_MAX);
    saveState[slideId] = "pending";
    clearTimeout(timers.get(slideId));
    timers.set(
      slideId,
      setTimeout(() => void send(slideId), SAVE_DELAY_MS)
    );
  }

  /** Save everything that is waiting, now. */
  function flush() {
    const waiting = [...timers.keys()];
    waiting.forEach((id) => clearTimeout(timers.get(id)));
    return Promise.all(waiting.map((id) => send(id)));
  }

  /** Try a note that failed again. */
  const retryNote = (slideId) => send(slideId);

  watch(token, () => load(), { immediate: true });

  if (getCurrentScope())
    onScopeDispose(() => {
      void flush();
      run += 1;
    });

  return {
    status,
    lecture,
    entries,
    notes,
    saveState,
    saveError,
    setNote,
    flush,
    retryNote,
    reload: () => load({ quiet: true }),
    retry: () => load(),
  };
}
