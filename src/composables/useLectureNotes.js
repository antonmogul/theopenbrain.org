import { ref } from "vue";
import { apiRequest, getSession } from "@/services/api/client";

/**
 * The signed-in reader's lecture notes for one chapter (OPENBRAIN-59), for
 * the reader to show beside the paragraphs their slides came from.
 *
 * rpc/my_lecture_notes (stable, so a GET) returns only the caller's own
 * rows, each with its lecture's title, date and link. Nothing is asked for a
 * reader who isn't signed in. Until
 * 20261203650000_lecture_sessions.sql is pushed the function is missing:
 * that is remembered for the page load, so a chapter asks once and then
 * stays quiet, and the reader simply has no lecture notes.
 */

let missing = false;

const isMissing = (err) =>
  err?.status === 404 || /PGRST20[25]/.test(String(err?.response || ""));

/** Tests start from a clean page load. */
export function resetLectureNotesProbe() {
  missing = false;
}

export function useLectureNotes({ request = apiRequest } = {}) {
  const lectureNotes = ref([]);
  let run = 0;

  /** The reader's lecture notes for a chapter; [] when there are none. */
  async function fetchLectureNotes(moduleSlug) {
    const mine = ++run;
    if (!moduleSlug || missing || !getSession()?.access_token) {
      lectureNotes.value = [];
      return [];
    }
    try {
      const rows = await request(
        `rpc/my_lecture_notes?p_module_slug=${encodeURIComponent(moduleSlug)}`
      );
      if (mine !== run) return lectureNotes.value;
      lectureNotes.value = Array.isArray(rows) ? rows : [];
    } catch (err) {
      if (mine !== run) return lectureNotes.value;
      if (isMissing(err)) missing = true;
      else console.warn("[lecture notes] couldn't load", err?.status || err);
      lectureNotes.value = [];
    }
    return lectureNotes.value;
  }

  function clearLectureNotes() {
    run += 1;
    lectureNotes.value = [];
  }

  return { lectureNotes, fetchLectureNotes, clearLectureNotes };
}
