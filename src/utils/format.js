/**
 * Date/time formatting helpers.
 *
 * These consolidate the several `formatDate` copies that were scattered across
 * views and components. They are intentionally SEPARATE functions, not one
 * "smart" formatter — the call sites genuinely wanted different output (terse
 * vs verbose relative time, chat timestamps, absolute dates). Each call site
 * picks the variant that matches what it already rendered, so no displayed
 * string changes.
 */

/**
 * The one locale for every date the app writes: day first, month as a word
 * ("5 Nov 2026", "5 Nov, 15:04"), whatever the reader's machine is set to.
 * A date written by the machine's own locale reads as 11/5 on one computer
 * and 5/11 on the next. src/__tests__/dayFirstDates.test.js fails on a date
 * formatted any other way (OPENBRAIN-72, OPENBRAIN-74).
 */
export const DAY_FIRST = "en-GB";

const MIN = 60000;
const HOUR = 3600000;
const DAY = 86400000;
const WEEK = 604800000;

/**
 * Terse relative time: "just now" / "5m ago" / "3h ago" / "2d ago", then
 * "20 Nov 2026" past a week. It used to be the browser's own numeric date,
 * which reads as 11/20/2026 or 20/11/2026 depending on the machine
 * (OPENBRAIN-72). (StudentDashboardView's formatRelativeDate.)
 */
export function relativeShort(dateString) {
  if (!dateString) return "";
  const date = new Date(dateString);
  const diff = Date.now() - date.getTime();
  const mins = Math.floor(diff / MIN);
  const hours = Math.floor(diff / HOUR);
  const days = Math.floor(diff / DAY);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  if (hours < 24) return `${hours}h ago`;
  if (days < 7) return `${days}d ago`;
  return date.toLocaleDateString(DAY_FIRST, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/**
 * Verbose relative time: "Never" (no date) / "Just now" / "5 min ago" /
 * "3 hours ago" / "Yesterday", then "5 Nov" (+ year if not current), day
 * first like the rest of the book's dates.
 * (DashboardView + ProfessorDashboardView's formatDate.)
 */
export function relativeLong(dateString) {
  if (!dateString) return "Never";
  const date = new Date(dateString);
  const now = new Date();
  const diff = now - date;
  if (diff < MIN) return "Just now";
  if (diff < HOUR) return `${Math.floor(diff / MIN)} min ago`;
  if (diff < DAY) return `${Math.floor(diff / HOUR)} hours ago`;
  if (diff < 2 * DAY) return "Yesterday";
  return date.toLocaleDateString(DAY_FIRST, {
    month: "short",
    day: "numeric",
    year: date.getFullYear() !== now.getFullYear() ? "numeric" : undefined,
  });
}

/**
 * Chat-style timestamp: the time of day ("15:04") if under 24 hours, the
 * weekday ("Mon") if under a week, else the date, day first ("5 Nov").
 * (ChatTab + AITutorSidebar's formatDate.)
 */
export function chatTimestamp(dateString) {
  if (!dateString) return "";
  const date = new Date(dateString);
  const diff = Date.now() - date.getTime();
  if (diff < DAY) return timeOfDay(date);
  if (diff < WEEK) {
    return date.toLocaleDateString(DAY_FIRST, { weekday: "short" });
  }
  return date.toLocaleDateString(DAY_FIRST, { month: "short", day: "numeric" });
}

/**
 * The time of day, "15:04": the 24-hour clock the book's other date-times
 * use. (AITutorChat's message times.)
 */
export function timeOfDay(dateString) {
  if (!dateString) return "";
  return new Date(dateString).toLocaleTimeString(DAY_FIRST, {
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * Absolute short date, day first: "5 Nov". Optionally with the year, "5 Nov
 * 2026". (FlashcardDeck; CourseCard passes withYear=true.)
 */
export function shortDate(dateString, { withYear = false } = {}) {
  if (!dateString) return "";
  return new Date(dateString).toLocaleDateString(DAY_FIRST, {
    month: "short",
    day: "numeric",
    ...(withYear ? { year: "numeric" } : {}),
  });
}

/**
 * Absolute date and time, day first, 12-hour clock: "25 Nov, 4:21 pm". (The
 * Study panel's meta line.)
 */
export function dateTime12(dateString) {
  if (!dateString) return "";
  return new Date(dateString).toLocaleString(DAY_FIRST, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

/**
 * Absolute date and time, day first: "5 Nov, 15:04". (NotebookTab's
 * formatDate.)
 */
export function dateTime(dateString) {
  if (!dateString) return "";
  return new Date(dateString).toLocaleDateString(DAY_FIRST, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * Absolute date and time with the year, day first: "5 Nov 2026, 15:04".
 * (The deck editor's "changed elsewhere" time.)
 */
export function dateTimeWithYear(dateString) {
  if (!dateString) return "";
  return new Date(dateString).toLocaleString(DAY_FIRST, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

/**
 * A highlighted passage as a short quote for a list row. The column is
 * `selected_text`; the creator overview read an older name and showed five
 * empty quotes (OPENBRAIN-67).
 */
export function highlightQuote(highlight, max = 80) {
  const text = (highlight?.selected_text || highlight?.text || "").trim();
  if (!text) return "";
  return `“${text.slice(0, max)}${text.length > max ? "…" : ""}”`;
}

/**
 * A count with its noun: "1 student", "3 students", "0 chapters". Pass
 * `many` when the plural is not the singular plus "s".
 */
export function countOf(n, one, many = `${one}s`) {
  const number = Number(n) || 0;
  return `${number} ${number === 1 ? one : many}`;
}
