// OPENBRAIN-103: exercise the shipped scroll driver in both directions,
// and run the existing section-card handoff regression on History.
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { checkSectionHandoff } from "./check-section-handoff.mjs";
const base = process.env.PROOF_BASE || "http://127.0.0.1:4203";
const out =
  process.env.PROOF_OUT ||
  "/Volumes/Brain/artifacts/feedback-2026-12-02/OPENBRAIN-103";
await mkdir(out, { recursive: true });
const browser = await chromium.launch();
const results = [];
for (const [route, slug] of [
  ["2/the-retina", "box-pupillary-light-reflex"],
  ["1/foundations-of-neuroscience", "box-sacred-disease"],
]) {
  const page = await browser.newPage({
    viewport: { width: 1470, height: 749 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${base}/chapter/${route}`);
  await page.waitForSelector(
    `aside[data-section-slug="${slug}"] [data-rail-scroller]`
  );
  await page.waitForTimeout(2500);
  const box = page.locator(`aside[data-section-slug="${slug}"]`);
  const frames = [];
  for (const progress of [0.25, 0.6, 0.75, 1, 0.75, 0.25]) {
    await box.evaluate((el, p) => {
      const track = el.querySelector("[data-rail-scroller]");
      const pause = el.closest("[data-rail-pause]");
      const pin =
        pause.getBoundingClientRect().top +
        scrollY -
        Number(track.dataset.railTop);
      const intro = Number(track.dataset.railCardRead) / 0.25;
      scrollTo({ top: pin + intro * p, behavior: "instant" });
    }, progress);
    await page.waitForTimeout(1000);
    const frame = await box.evaluate((el) => {
      const card = el.querySelector("[data-box-title-card]");
      const track = el.querySelector("[data-rail-scroller]");
      return {
        cardX: card.getBoundingClientRect().x,
        trackX: track.getBoundingClientRect().x,
        width: el.clientWidth,
        opacity: Number(card.querySelector(".tc-picture").style.opacity),
        scrollLeft: track.scrollLeft,
        pinned: track.dataset.railPinned,
        state: card.dataset.cardState,
      };
    });
    assert.equal(frame.pinned, "1");
    assert(
      Math.abs(frame.trackX - frame.cardX - frame.width) < 2,
      "card and track travel as adjoining pages"
    );
    if (progress > 0.42 && progress < 0.9) {
      assert(frame.cardX < 0);
      assert(frame.trackX > 0);
      assert(frame.opacity < 1 && frame.opacity > 0);
    }
    if (progress === 1) {
      assert.equal(frame.state, "done");
      assert(Math.abs(frame.trackX) < 1);
    }
    frames.push({ progress, ...frame });
    await page.screenshot({
      path: `${out}/motion-${slug}-${frames.length}-${progress}.png`,
      animations: "disabled",
    });
  }
  assert(
    Math.abs(frames[2].cardX - frames[4].cardX) < 2,
    "reverse scroll retraces the same entry"
  );
  if (route.startsWith("1/")) {
    await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
    await page.waitForTimeout(1000);
    const handoff = await checkSectionHandoff(page);
    results.push({ sectionHandoff: handoff });
  }
  assert.deepEqual(errors, []);
  results.push({ slug, frames, errors });
  await page.close();
}
await browser.close();
await writeFile(
  `${out}/motion-and-section-handoff.json`,
  JSON.stringify(results, null, 2)
);
console.log(
  "Retina and History sideways entry, reverse scroll, and section handoff passed"
);
