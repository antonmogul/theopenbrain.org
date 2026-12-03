import { ref } from "vue";
import { authedRequest } from "@/services/api/client";
import { isMissingTable } from "@/composables/useDecks";

/**
 * A deck's lectures (OPENBRAIN-58): dated sessions of a published deck,
 * each with its own link, /lecture/<token>. The same lecture given twice is
 * two sessions. A session shows its deck's published slides, and the deck is
 * locked from the day of its first lecture (OPENBRAIN-65), so what a held
 * lecture shows cannot change.
 *
 * Rows live in public.lecture_sessions
 * (supabase/migrations/20261203650000_lecture_sessions.sql): a creator, or
 * the professor who owns the deck, reads, renames, re-dates and deletes
 * them; making one goes through create_lecture_session(). Deleting the only
 * held session unlocks the deck. Until that migration is pushed
 * the table is missing: `missingTable` says so and the dialog asks for
 * `supabase db push` instead of offering a retry.
 */
const COLUMNS = "id,deck_id,title,held_on,share_token,created_at";

export const MISSING_LECTURES_MESSAGE =
  "Lectures need a database update. Run `supabase db push` for 20261203650000_lecture_sessions.sql.";

/** A user-facing sentence for a failed lecture request. */
export function lectureErrorMessage(err, fallback = "That didn't work.") {
  const body = String(err?.response || err?.message || "");
  if (isMissingTable(err)) return MISSING_LECTURES_MESSAGE;
  if (/deck_not_published/.test(body))
    return "Publish the deck first: a lecture shows the published slides.";
  if (/lecture_sessions_title_check/.test(body))
    return "The lecture needs a title.";
  if (err?.status === 401 || err?.status === 403 || /42501/.test(body))
    return "Only the deck's owner or a creator can manage its lectures. Check you are still signed in.";
  if (err instanceof TypeError || /Failed to fetch|NetworkError/i.test(body))
    return "Couldn't reach the database. Check your connection and try again.";
  return fallback;
}

/** Today as YYYY-MM-DD in the teacher's own time zone. */
export function todayIso(now = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** "3 Dec 2026" from a YYYY-MM-DD date, read as a calendar day (no zone shift). */
export function formatLectureDate(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso ?? ""));
  if (!match) return "";
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  );
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** The link students open. */
export function lectureUrl(token, origin) {
  const base =
    origin ?? (typeof location === "undefined" ? "" : location.origin);
  return `${base}/lecture/${token || ""}`;
}

export function useLectureSessions() {
  const sessions = ref([]);
  const status = ref("idle"); // idle | loading | ready | missing-table | error
  const error = ref("");
  const busy = ref(false);
  let run = 0;

  /** The deck's sessions, newest date first. */
  async function load(deckId) {
    const mine = ++run;
    if (!deckId) {
      sessions.value = [];
      status.value = "idle";
      return;
    }
    status.value = "loading";
    error.value = "";
    try {
      const rows = await authedRequest(
        `lecture_sessions?deck_id=eq.${deckId}&select=${COLUMNS}&order=held_on.desc,created_at.desc`
      );
      if (mine !== run) return;
      sessions.value = Array.isArray(rows) ? rows : [];
      status.value = "ready";
    } catch (err) {
      if (mine !== run) return;
      sessions.value = [];
      status.value = isMissingTable(err) ? "missing-table" : "error";
      error.value = lectureErrorMessage(err, "The lectures couldn't load.");
    }
  }

  async function write(action, fallback) {
    busy.value = true;
    error.value = "";
    try {
      return await action();
    } catch (err) {
      error.value = lectureErrorMessage(err, fallback);
      if (isMissingTable(err)) status.value = "missing-table";
      return null;
    } finally {
      busy.value = false;
    }
  }

  /** A session of the published deck; resolves its row, or null. */
  function create({ deckId, title, heldOn }) {
    return write(async () => {
      const result = await authedRequest("rpc/create_lecture_session", {
        method: "POST",
        body: JSON.stringify({
          p_deck_id: deckId,
          p_title: title,
          p_held_on: heldOn,
        }),
      });
      const row = Array.isArray(result) ? result[0] : result;
      if (!row?.id) throw new Error("No lecture came back.");
      sessions.value = [row, ...sessions.value].sort((a, b) =>
        String(b.held_on).localeCompare(String(a.held_on))
      );
      return row;
    }, "The lecture couldn't be created.");
  }

  /** Delete a session; its students' notes go with it. */
  function remove(id) {
    return write(async () => {
      const rows = await authedRequest(`lecture_sessions?id=eq.${id}`, {
        method: "DELETE",
        headers: { Prefer: "return=representation" },
      });
      if (Array.isArray(rows) && rows.length === 0)
        throw Object.assign(new Error("Nothing was deleted."), {
          status: 403,
        });
      sessions.value = sessions.value.filter((s) => s.id !== id);
      return true;
    }, "The lecture couldn't be deleted.");
  }

  return { sessions, status, error, busy, load, create, remove };
}
