/** OPENBRAIN-107: real frame samples, with wheel and keyboard in both directions.
 * Run against a built preview with published data. --baseline records failures.
 * node scripts/reading-rail-stability.mjs --base http://localhost:4207 --out /path
 */
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium, expect } from "@playwright/test";

const args = process.argv.slice(2);
const option = (key, fallback) =>
  args.includes(key) ? args[args.indexOf(key) + 1] : fallback;
const base = option("--base", "http://localhost:4207");
const out = option("--out", ".smoke/reading-rail");
const baseline = args.includes("--baseline");
const start = Number(option("--scroll", 3162));
const width = Number(option("--width", 1920));
const height = Number(option("--height", 947));
const reducedMotion = args.includes("--reduced") ? "reduce" : "no-preference";
await mkdir(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width, height },
  deviceScaleFactor: 1,
  reducedMotion,
});
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
try {
  await page.goto(`${base}/chapter/1/foundations-of-neuroscience`);
  await page.waitForSelector(".rr-mark");
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(4000);
  // Stuart's two anchors, in the first figure's hold window.
  await page.evaluate(
    ({ y, auto }) => {
      if (auto) {
        const marks = document.querySelectorAll(".rr-mark");
        y =
          (marks[1].getBoundingClientRect().top +
            marks[2].getBoundingClientRect().top) /
            2 +
          17 -
          innerHeight / 2;
      }
      window.scrollTo(0, y);
    },
    { y: start, auto: width !== 1920 }
  );
  await page.waitForTimeout(1200);
  await page.mouse.move(1700, 400);
  await page.evaluate(() => {
    const active = document.querySelector(".rr-mark[data-showing]");
    window.railProof = {
      frames: [],
      running: true,
      phase: "rest",
      active: active.dataset.railMark,
    };
    const sample = (time) => {
      const proof = window.railProof;
      if (!proof.running) return;
      const marks = [...document.querySelectorAll(".rr-mark")];
      const current = marks.find(
        (mark) => mark.dataset.railMark === proof.active
      );
      const next = marks[marks.indexOf(current) + 1];
      const pill = current.querySelector(".rr-pill").getBoundingClientRect();
      const arrow = next.querySelector(".rr-pill").getBoundingClientRect();
      const foot = document.querySelector(".rr-span--foot");
      const ribbon = foot?.getBoundingClientRect();
      const css = foot && getComputedStyle(foot, "::after");
      // A pseudo-element has no DOM rect: derive it from its containing
      // block and computed dimensions, recording both raw rects as proof.
      const line = ribbon && {
        x: ribbon.left + parseFloat(css.left),
        y: ribbon.bottom - parseFloat(css.bottom) - parseFloat(css.height),
        width: parseFloat(css.width),
        height: parseFloat(css.height),
      };
      proof.frames.push({
        time,
        phase: proof.phase,
        scrollY,
        active: current.hasAttribute("data-showing"),
        pill: pill.toJSON(),
        arrow: arrow.toJSON(),
        line,
        activeCenter: {
          x: pill.x + pill.width / 2,
          y: pill.y + pill.height / 2,
        },
        pageCenter: arrow.y + arrow.height / 2 + scrollY,
        offset: line
          ? Math.abs(arrow.y + arrow.height / 2 - (line.y + line.height / 2))
          : null,
        exposed: line
          ? Math.max(0, arrow.top - line.y, line.y + line.height - arrow.bottom)
          : null,
      });
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  for (const [phase, action] of [
    [
      "wheel-down",
      async () => {
        for (let i = 0; i < 6; i++) {
          await page.mouse.wheel(0, 12);
          await page.waitForTimeout(40);
        }
      },
    ],
    [
      "wheel-up",
      async () => {
        for (let i = 0; i < 6; i++) {
          await page.mouse.wheel(0, -12);
          await page.waitForTimeout(40);
        }
      },
    ],
    [
      "keyboard-down",
      async () => {
        await page.keyboard.press("ArrowDown");
        await page.keyboard.press("ArrowDown");
      },
    ],
    [
      "keyboard-up",
      async () => {
        await page.keyboard.press("ArrowUp");
        await page.keyboard.press("ArrowUp");
      },
    ],
  ]) {
    await page.evaluate((phase) => {
      window.railProof.phase = phase;
    }, phase);
    await action();
    await page.waitForTimeout(450);
  }
  const frames = await page.evaluate(() => {
    window.railProof.running = false;
    return window.railProof.frames;
  });
  const max = (values) => Math.max(0, ...values);
  const delta = (values) =>
    max(values.slice(1).map((value, i) => Math.abs(value - values[i])));
  const result = {
    base,
    start,
    viewport: { width, height, dpr: 1 },
    reducedMotion,
    frames: frames.length,
    maxOffset: max(frames.map((frame) => frame.offset)),
    maxExposedLine: max(frames.map((frame) => frame.exposed)),
    maxPageJitter: delta(frames.map((frame) => frame.pageCenter)),
    maxActiveJitter: Math.max(
      delta(frames.map((frame) => frame.activeCenter.x)),
      delta(frames.map((frame) => frame.activeCenter.y))
    ),
    scrollRange: [
      Math.min(...frames.map((f) => f.scrollY)),
      max(frames.map((f) => f.scrollY)),
    ],
    errors,
  };
  await writeFile(
    `${out}/measurements.json`,
    JSON.stringify({ result, frames }, null, 2)
  );
  await page.screenshot({ path: `${out}/reader.png` });
  console.log(JSON.stringify(result, null, 2));
  assert.ok(frames.length > 60, "samples must cover the scroll frames");
  assert.ok(
    frames.every((frame) => frame.active && frame.line),
    "stay within the same figure's hold window"
  );
  assert.ok(
    result.scrollRange[1] - result.scrollRange[0] >= 60,
    "real page scrolling occurred"
  );
  assert.deepEqual(errors, []);
  if (!baseline) {
    assert.ok(result.maxOffset <= 0.5, "arrow and line stay aligned");
    assert.equal(result.maxExposedLine, 0, "the line stays under its arrow");
    assert.ok(
      result.maxPageJitter <= 0.5,
      "upcoming arrow stays with the page"
    );
    assert.ok(
      result.maxActiveJitter <= 0.5,
      "active arrow stays at the reading point"
    );
    // Real rail keyboard navigation crosses figure boundaries, including
    // the CSS swell. Every painted centre must stay on the reading point.
    const first = await page
      .locator(".rr-mark[data-showing]")
      .getAttribute("data-rail-mark");
    await page.evaluate(() => {
      window.railHandover = { running: true, frames: [] };
      const sample = () => {
        if (!window.railHandover.running) return;
        const mark = document.querySelector(".rr-mark[data-showing]");
        if (mark) {
          const rect = mark.querySelector(".rr-pill").getBoundingClientRect();
          const x = document
            .querySelector(".reading-rail")
            .getBoundingClientRect().left;
          window.railHandover.frames.push({
            id: mark.dataset.railMark,
            x: rect.x + rect.width / 2 - x,
            y: rect.y + rect.height / 2 - innerHeight / 2,
            width: rect.width,
          });
        }
        requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });
    await page.locator(".rr-mark[data-showing]").focus();
    await page.keyboard.press("ArrowDown");
    await expect(page.locator(".rr-mark[data-showing]")).not.toHaveAttribute(
      "data-rail-mark",
      first
    );
    await page.waitForTimeout(700);
    await page.keyboard.press("ArrowUp");
    await expect(page.locator(".rr-mark[data-showing]")).toHaveAttribute(
      "data-rail-mark",
      first
    );
    await page.waitForTimeout(700);
    const handover = await page.evaluate(() => {
      window.railHandover.running = false;
      return window.railHandover.frames;
    });
    await writeFile(`${out}/handover.json`, JSON.stringify(handover, null, 2));
    assert.ok(handover.length > 30);
    assert.ok(
      handover.every(({ x, y }) => Math.abs(x) <= 0.5 && Math.abs(y) <= 0.5),
      "swell and handover keep the same centre"
    );
    assert.ok(new Set(handover.map(({ id }) => id)).size >= 2);
    console.log(
      "Keyboard figure handover: centred throughout, forward and reverse"
    );
  }
} finally {
  await browser.close();
}
