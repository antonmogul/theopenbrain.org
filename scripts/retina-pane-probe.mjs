import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { withPaneGround } from "./lib/retina-pane-ground.mjs";
const out =
  process.env.PANE_OUT ||
  "/Volumes/Brain/artifacts/feedback-2026-12-02/OPENBRAIN-106/production";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1920, height: 947 },
  deviceScaleFactor: 1,
  recordVideo: { dir: out, size: { width: 1920, height: 947 } },
});
await context.route("**/*", async (route) => {
  if (!["GET", "HEAD", "OPTIONS"].includes(route.request().method()))
    return route.abort();
  if (
    process.env.PANE_OVERLAY === "1" &&
    route.request().url().includes("/rest/v1/widget_uploads?")
  ) {
    const response = await route.fetch();
    const rows = await response.json();
    return route.fulfill({
      response,
      json: rows.map((row) => ({
        ...row,
        html: row.html?.includes("--tob-stage: #F3F4F6")
          ? withPaneGround(row.html)
          : row.html,
      })),
    });
  }
  return route.continue();
});
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(
  (process.env.PANE_BASE ||
    "https://theopenbrainorg-production.up.railway.app") +
    "/chapter/2/the-retina"
);
await page.locator("#text").waitFor();
await page.waitForTimeout(5000);
const triggers = await page.locator(".animationTrigger").evaluateAll((els) =>
  els
    .filter((e) => !e.closest("[data-breakout-box]"))
    .map((e) => ({
      id: e.id,
      y: e.getBoundingClientRect().top + scrollY,
      height: e.offsetHeight,
      text: e.textContent.slice(0, 70),
    }))
);
writeFileSync(out + "/triggers.json", JSON.stringify(triggers, null, 2));
const targets = process.env.PANE_RANGE
  ? process.env.PANE_RANGE.split(",").map(Number)
  : [40000, 53000];
const samples = [];
for (let pass = 1; pass <= 2; pass++) {
  await page.evaluate(() => scrollTo(0, 0));
  await page.waitForTimeout(500);
  for (let y = 0; y <= targets[1]; y += y < targets[0] ? 180 : 24) {
    await page.evaluate((y) => scrollTo(0, y), y);
    await page.waitForTimeout(y < targets[0] ? 20 : 60);
    if (y >= targets[0]) {
      const state = await page.locator(".figure-pane").evaluate((e) => ({
        y: scrollY,
        key: e.dataset.figureKey,
        ground: getComputedStyle(e).backgroundColor,
        seq: [...e.querySelectorAll(".figure-sequence")].map((s) => ({
          ready: s.dataset.sequenceReady,
          display: getComputedStyle(s).display,
          art: s
            .querySelector(".transition-art")
            ?.getBoundingClientRect()
            .toJSON(),
        })),
      }));
      samples.push({ pass, ...state });
      if (
        process.env.PANE_FRAMES === "1" &&
        (y - Math.ceil(targets[0] / 180) * 180) % 96 === 0
      )
        await page.screenshot({
          path: `${out}/pass${pass}-${y}.png`,
          clip: { x: 0, y: 64, width: 960, height: 863 },
        });
    }
  }
}
writeFileSync(
  out + "/samples.json",
  JSON.stringify({ errors, samples }, null, 2)
);
await context.close();
await browser.close();
