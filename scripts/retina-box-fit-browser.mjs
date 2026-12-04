/* Real published-reader geometry proof for OPENBRAIN-103.
 * Before: PROOF_BEFORE=1 PROOF_BASE=https://theopenbrainorg-production.up.railway.app
 * After: PROOF_BASE=http://127.0.0.1:4203
 * Only GETs published content; no author data or database writes.
 */
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { mkdir, writeFile, readFile } from "node:fs/promises";
const out =
  process.env.PROOF_OUT ||
  "/Volumes/Brain/artifacts/feedback-2026-12-02/OPENBRAIN-103";
const base = process.env.PROOF_BASE || "http://127.0.0.1:5203";
const before = !!process.env.PROOF_BEFORE;
const browser = await chromium.launch();
const failures = [];
await mkdir(out, { recursive: true });
const results = [];
for (const [width, height, reduced = false] of [
  [1920, 947],
  [1470, 749],
  [1280, 720],
  ...(!before ? [[1470, 749, true]] : []),
]) {
  if (process.env.PROOF_WIDTH && Number(process.env.PROOF_WIDTH) !== width)
    continue;
  const page = await browser.newPage({
    viewport: { width, height },
    reducedMotion: reduced ? "reduce" : "no-preference",
  });
  if (!before && !process.env.PROOF_DEPLOY_INTERVAL) {
    const html = await readFile(
      "src/widgets/uploads/retina-color-vision.html",
      "utf8"
    );
    await page.route("**/rest/v1/widget_uploads?*", async (route) => {
      const response = await route.fetch();
      const rows = await response.json();
      await route.fulfill({
        response,
        json: rows.map((row) =>
          row.slug === "retina-color-vision" ? { ...row, html } : row
        ),
      });
    });
  }
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${base}/chapter/2/the-retina`);
  await page.waitForSelector("[data-rail-scroller]");
  await page.waitForTimeout(2500);
  const boxes = await page
    .locator("aside[data-section-slug][data-box-card]")
    .evaluateAll((els) => els.map((e) => e.dataset.sectionSlug));
  for (const slug of boxes) {
    if (process.env.PROOF_BOX && slug !== process.env.PROOF_BOX) continue;
    const box = page.locator(`aside[data-section-slug="${slug}"]`);
    const parts = box.locator(".rp--screen");
    for (let i = 0; i < (await parts.count()); i++) {
      const part = parts.nth(i);
      for (let settle = 0; settle < 3; settle++) {
        await part.evaluate((el, reduced) => {
          const track = el.closest("[data-rail-scroller]");
          const pause = el.closest("[data-rail-pause]");
          const x =
            el.getBoundingClientRect().left -
            track.getBoundingClientRect().left +
            track.scrollLeft -
            parseFloat(getComputedStyle(track).paddingLeft);
          const pin =
            pause.getBoundingClientRect().top +
            scrollY -
            Number(track.dataset.railTop);
          scrollTo({
            top: reduced
              ? el.getBoundingClientRect().top + scrollY - 65
              : pin +
                // A track with rests gives each part's landing (OPENBRAIN-79).
                (el.dataset.railLanding !== undefined
                  ? Number(el.dataset.railLanding)
                  : Number(track.dataset.railLead) + x),
            behavior: "instant",
          });
          if (reduced) track.scrollLeft = x;
        }, reduced);
        await page.waitForTimeout(600);
      }
      await page.waitForTimeout(800);
      const iframe = part.locator("iframe");
      if (await part.locator(".wb").count())
        await iframe
          .waitFor({ state: "attached", timeout: 15000 })
          .catch(async (error) => {
            await page.screenshot({ path: `${out}/failure.png` });
            console.log(
              await box.evaluate((el) => ({
                rect: el.getBoundingClientRect().toJSON(),
                html: el.innerText,
                track: el.querySelector("[data-rail-scroller]").dataset,
                y: scrollY,
              })),
              errors
            );
            throw error;
          });
      const frame = (await iframe.count())
        ? await (await iframe.elementHandle()).contentFrame()
        : null;
      if (frame) await frame.waitForLoadState();
      await page.waitForTimeout(800);
      const geometry = await part.evaluate((el) => {
        const rect = (e) => {
          if (!e) return null;
          const r = e.getBoundingClientRect();
          return {
            x: r.x,
            y: r.y,
            width: r.width,
            height: r.height,
            bottom: r.bottom,
            right: r.right,
            clientHeight: e.clientHeight,
            scrollHeight: e.scrollHeight,
          };
        };
        const track = el.closest("[data-rail-scroller]");
        return {
          part: rect(el),
          track: rect(track),
          stage: rect(el.querySelector(".wb-stage")),
          frame: rect(el.querySelector("iframe")),
          pinned: track.dataset.railPinned,
          scale: el.querySelector(".widget-box")?.dataset.widgetScale || "1",
          nav: !!el.closest(".bx").querySelector(".bx-rail-nav"),
        };
      });
      const content = frame
        ? await frame.evaluate(() => ({
            height: innerHeight,
            scrollHeight: document.documentElement.scrollHeight,
            bodyHeight: document.body.scrollHeight,
            width: innerWidth,
            scrollWidth: document.documentElement.scrollWidth,
            layout: [
              ...document.querySelectorAll(
                ".ob-color,.ob-sec,.ob-panel,.ob-wl,.ob-mix,.ob-wl > div,.ob-mix > div,canvas"
              ),
            ]
              .filter((e) => e.clientHeight > 0)
              .map((e) => ({
                class: e.className,
                id: e.id,
                height: e.clientHeight,
                scroll: e.scrollHeight,
                minHeight: getComputedStyle(e).minHeight,
                flex: getComputedStyle(e).flex,
                display: getComputedStyle(e).display,
              })),
            fit: document.documentElement.dataset.obFit,
            scrollers: [...document.querySelectorAll("*")]
              .filter(
                (e) =>
                  e.clientHeight > 0 &&
                  e.scrollHeight > e.clientHeight + 2 &&
                  /auto|scroll/.test(getComputedStyle(e).overflowY)
              )
              .map((e) => ({
                tag: e.tagName,
                class: e.className,
                height: e.clientHeight,
                scroll: e.scrollHeight,
              }))
              .slice(0, 12),
          }))
        : null;
      const prefix = `${before ? "before" : "after"}-${width}x${height}${reduced ? "-reduced" : ""}-${slug}-${i + 1}`;
      await page.screenshot({
        path: `${out}/${prefix}.png`,
        animations: "disabled",
        timeout: 15000,
      });
      if (!before) {
        const check = (ok, why) => {
          if (!ok) failures.push(`${prefix}: ${why}`);
        };
        check(geometry.pinned === (reduced ? "0" : "1"), "pin mode");
        check(
          geometry.part.y >= 50 && geometry.part.bottom <= height + 1,
          "part inside viewport"
        );
        check(
          Math.abs(geometry.part.x) < 2 && geometry.part.right <= width + 2,
          "whole part on track"
        );
        if (content) {
          check(
            content.scrollers.length === 0,
            `nested scroll: ${JSON.stringify(content.scrollers)}`
          );
          check(content.scrollHeight <= content.height + 2, "document scroll");
          check(
            content.scrollWidth <= content.width + 1,
            "widget horizontal scroll"
          );
          check(
            geometry.frame.height <= geometry.stage.height + 1,
            "frame fits available stage"
          );
        }
        check(errors.length === 0, `page errors: ${errors.join("; ")}`);
        if (slug !== "box-colour-vision")
          check(!geometry.nav, "single-part nav hidden");
        check(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1
          ),
          "page horizontal scroll"
        );
        if (slug === "box-blind-spot") {
          check(
            await part
              .locator(".break-info")
              .evaluate((el) => el.scrollHeight <= el.clientHeight + 1),
            "blind spot instructions fit"
          );
          await page.screenshot({
            path: `${out}/${prefix}-instructions.png`,
            animations: "disabled",
          });
          await part.locator(".break-toggle").click();
          await page.screenshot({
            path: `${out}/${prefix}-experiment.png`,
            animations: "disabled",
          });
          await part.locator(".break-toggle").click();
        }
      }
      const row = {
        width,
        height,
        reduced,
        slug,
        part: i + 1,
        geometry,
        content,
        errors: [...errors],
      };
      results.push(row);
      console.log(JSON.stringify(row));
    }
  }
  await page.close();
}
await browser.close();
await writeFile(
  `${out}/${before ? "before" : "after"}${process.env.PROOF_WIDTH ? "-" + process.env.PROOF_WIDTH : ""}${process.env.PROOF_BOX ? "-" + process.env.PROOF_BOX : ""}-geometry.json`,
  JSON.stringify(results, null, 2)
);

assert.deepEqual(
  failures,
  [],
  "Every widget part fits without internal scrolling"
);
