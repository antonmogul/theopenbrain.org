// @vitest-environment node
/**
 * OPENBRAIN-72 (D3): nothing in the app asks or reports through a browser box.
 * `confirm()`, `alert()` and `prompt()` are unstyled, some screen readers skip
 * them, embedded browsers block them, and they block the page. Ask with
 * `askToConfirm()` (src/composables/useConfirm.js) and report with `notify()`
 * (src/composables/useNotice.js), or with a ConfirmDialog and a line of text
 * in the component.
 *
 * STILL_USES_BROWSER_DIALOGS lists the files that have not moved yet. Take a
 * file off the list in the pull request that fixes it; never add one.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const STILL_USES_BROWSER_DIALOGS = [
  // Professor dashboard (P5: courses, assessments, the library)
  "src/composables/useProfessorAssessments.js",
  "src/composables/useProfessorCourses.js",
  "src/composables/useProfessorLibrary.js",
  // Chapter editor (E7: the link prompt, the hover-image alert)
  "src/components/chapterEditor/ParagraphEditor.vue",
  "src/components/chapter/text/EditableBlock.vue",
  // The old TipTap editor (E11: dead code, leaving in a clean-up ticket)
  "src/components/Editor/TipTapEditor.vue",
  // Student study pages (the lab panel's Reset)
  "src/components/chapter/demos/LabPanel.vue",
];

// Tests and stories may stub the browser's own; the authors' original widget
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

/** Comments out, so prose about `confirm()` is not a call. */
const code = (text) =>
  text
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");

// A bare call or a `window.` / `globalThis.` one. `x.confirm(` on anything
// else is someone's own method, and `askToConfirm(` has no word boundary.
const CALL =
  /(?:^|[^.\w$])(?:(?:window|globalThis|self)\s*\.\s*)?(confirm|alert|prompt)\s*\(/g;

/** [{ line, call }] for every browser dialog call in the text. */
export function browserDialogCalls(text) {
  const out = [];
  code(text)
    .split("\n")
    .forEach((line, i) => {
      for (const m of line.matchAll(CALL))
        out.push({ line: i + 1, call: m[1] });
    });
  return out;
}

describe("no browser dialogs", () => {
  it("finds the calls and leaves the rest alone", () => {
    const found = (text) => browserDialogCalls(text).map((c) => c.call);
    expect(found(`if (!confirm("Sure?")) return;`)).toEqual(["confirm"]);
    expect(found(`window.alert("No");`)).toEqual(["alert"]);
    expect(found(`const url = window.prompt("URL:");`)).toEqual(["prompt"]);
    expect(found(`@click="confirm('x') && go()"`)).toEqual(["confirm"]);
    expect(found(`return (\n  alert (1)\n);`)).toEqual(["alert"]);
    expect(found(`await askToConfirm({ title: "Sure?" });`)).toEqual([]);
    expect(found(`dialog.confirm(); this.alert(); ed.prompt("x")`)).toEqual([]);
    expect(found(`// never call alert("x") here`)).toEqual([]);
    expect(found(`/* the old confirm("x") */ run();`)).toEqual([]);
    expect(found(`<!-- was window.confirm(…) -->`)).toEqual([]);
    expect(found(`emit("confirm"); const confirming = ref(null);`)).toEqual([]);
  });

  const offenders = Object.fromEntries(
    files("src")
      .map((path) => [path, browserDialogCalls(readFileSync(path, "utf8"))])
      .filter(([, calls]) => calls.length)
  );

  it("no file in src/ calls confirm(), alert() or prompt()", () => {
    const fresh = Object.entries(offenders)
      .filter(([path]) => !STILL_USES_BROWSER_DIALOGS.includes(path))
      .flatMap(([path, calls]) =>
        calls.map((c) => `${path}:${c.line} ${c.call}()`)
      );
    expect(
      fresh,
      "Use askToConfirm() / notify() (src/composables/useConfirm.js, useNotice.js) instead of a browser dialog"
    ).toEqual([]);
  });

  it("the list of files still to move names real files", () => {
    for (const path of STILL_USES_BROWSER_DIALOGS)
      expect(statSync(path).isFile(), path).toBe(true);
  });
});
