// @vitest-environment node
/**
 * OPENBRAIN-74: every date the app writes is day first, with the month as a
 * word ("5 Nov 2026"), on every machine. A date formatted with the machine's
 * own locale (no locale, `undefined`, `[]`) reads as 11/5 on one computer and
 * 5/11 on the next, and "en-US" puts the month first.
 *
 * Use the helpers in src/utils/format.js, or pass DAY_FIRST ("en-GB") as the
 * locale. A time of day on its own (`toLocaleTimeString([], …)`, "Saved
 * 15:04") may follow the reader's machine: there is no day in it to put
 * first.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Tests and stories format what they like; the authors' original widget
// HTML is kept byte for byte.
const SKIP = /__stories__|__tests__|\/stories\/|\/test\/|widgets\/source/;
const files = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (SKIP.test(path)) return [];
    if (statSync(path).isDirectory()) return files(path);
    return /\.(vue|js|mjs|ts)$/.test(name) && !/\.(test|stories)\./.test(name)
      ? [path]
      : [];
  });

/** Comments out, so prose about `toLocaleDateString()` is not a call. */
const code = (text) =>
  text
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");

const DAY_FIRST_LOCALE = /^\s*(?:"en-GB"|'en-GB'|DAY_FIRST)\s*[,)]/;

/**
 * [{ line, why }] for every date written in another order.
 * - `toLocaleDateString(` must name the day-first locale.
 * - `toLocaleString(` with a locale argument is a date (a number's is
 *   `n.toLocaleString()`, with none): it must name the day-first locale.
 * - "en-US" has no place in a date at all.
 */
export function otherDateOrders(text) {
  const out = [];
  const src = code(text);
  const lineOf = (index) => src.slice(0, index).split("\n").length;
  for (const m of src.matchAll(/\.toLocaleDateString\(/g)) {
    const rest = src.slice(m.index + m[0].length);
    if (!DAY_FIRST_LOCALE.test(rest))
      out.push({ line: lineOf(m.index), why: "toLocaleDateString" });
  }
  for (const m of src.matchAll(/\.toLocaleString\(/g)) {
    const rest = src.slice(m.index + m[0].length);
    if (/^\s*\)/.test(rest)) continue; // a number, in the reader's digits
    if (!DAY_FIRST_LOCALE.test(rest))
      out.push({ line: lineOf(m.index), why: "toLocaleString" });
  }
  for (const m of src.matchAll(/["'`]en-US["'`]/g))
    out.push({ line: lineOf(m.index), why: "en-US" });
  return out;
}

describe("dates are day first", () => {
  it("finds a date in another order and leaves the rest alone", () => {
    const found = (text) => otherDateOrders(text).map((d) => d.why);
    expect(found(`date.toLocaleDateString()`)).toEqual(["toLocaleDateString"]);
    expect(
      found(`d.toLocaleDateString(undefined, { day: "numeric" })`)
    ).toEqual(["toLocaleDateString"]);
    expect(found(`d.toLocaleDateString([], opts)`)).toEqual([
      "toLocaleDateString",
    ]);
    expect(found(`d.toLocaleDateString("en-US", opts)`)).toEqual([
      "toLocaleDateString",
      "en-US",
    ]);
    expect(found(`d.toLocaleString([], { dateStyle: "medium" })`)).toEqual([
      "toLocaleString",
    ]);
    expect(found(`d.toLocaleTimeString("en-US", opts)`)).toEqual(["en-US"]);

    expect(found(`d.toLocaleDateString("en-GB", opts)`)).toEqual([]);
    expect(
      found(`d.toLocaleDateString(DAY_FIRST, {\n  day: "numeric" })`)
    ).toEqual([]);
    expect(found(`d.toLocaleString("en-GB", opts)`)).toEqual([]);
    expect(found(`wordCount.toLocaleString()`)).toEqual([]);
    expect(found(`d.toLocaleTimeString([], { hour: "2-digit" })`)).toEqual([]);
    expect(found(`// was d.toLocaleDateString()`)).toEqual([]);
    expect(found(`/^Samantha\\b/i, // en-US`)).toEqual([]);
  });

  it("no file in src/ writes a date in another order", () => {
    const offenders = files("src").flatMap((path) =>
      otherDateOrders(readFileSync(path, "utf8")).map(
        (d) => `${path}:${d.line} ${d.why}`
      )
    );
    expect(
      offenders,
      "Use src/utils/format.js, or DAY_FIRST as the locale"
    ).toEqual([]);
  });
});
