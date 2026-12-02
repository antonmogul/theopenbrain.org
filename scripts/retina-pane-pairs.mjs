// Read-only production-data proof for authored static/interactive handoffs.
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { withPaneGround } from "./lib/retina-pane-ground.mjs";
const require = createRequire(import.meta.url);
const { PNG } = require("../node_modules/playwright-core/lib/utilsBundle.js");
const out = process.env.PANE_OUT;
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: {
    width: Number(process.env.PANE_WIDTH || 1920),
    height: Number(process.env.PANE_HEIGHT || 947),
  },
  deviceScaleFactor: 1,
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
await page.goto(
  (process.env.PANE_BASE || "http://127.0.0.1:4206") + "/chapter/2/the-retina"
);
await page.locator("#text").waitFor();
await page.waitForTimeout(3000);
const results = [];
for (const [name, key] of [
  ["eye-structure", "AnimationEyeStructur"],
  ["cell-types", "Animationwidget-upload:retina-retinal-cell-types"],
  ["center-surround", "widget-upload:retina-center-surround"],
]) {
  const anchor = page.locator(`[id="trigger${key}"]`).first();
  const y = await anchor.evaluate(
    (e) => e.getBoundingClientRect().top + scrollY - innerHeight / 2
  );
  await page.evaluate((y) => scrollTo(0, y - 200), y);
  await page.waitForTimeout(2500);
  for (const [side, delta] of [
    ["before", -10],
    ["after", 30],
  ]) {
    await page.evaluate((y) => scrollTo(0, y), y + delta);
    await page.waitForTimeout(1000);
    const pane = page.locator(".figure-pane");
    const png = PNG.sync.read(
      await pane.screenshot({ path: `${out}/${name}-${side}.png` })
    );
    const pixel = (x, y) => [
      ...png.data.subarray(
        (y * png.width + x) * 4,
        (y * png.width + x) * 4 + 3
      ),
    ];
    const frames = [];
    for (const f of page.frames().slice(1)) {
      const el = await f.frameElement();
      if (
        await el.evaluate(
          (e) =>
            !!e.closest(".figure-pane") &&
            e.getBoundingClientRect().width > 0 &&
            getComputedStyle(e).visibility === "visible"
        )
      )
        frames.push(
          await f.evaluate(() => ({
            title: document.title,
            body: getComputedStyle(document.body).backgroundColor,
            canvas: document.querySelector(".tob-canvas")
              ? getComputedStyle(document.querySelector(".tob-canvas"))
                  .backgroundColor
              : null,
          }))
        );
    }
    results.push({
      name,
      side,
      y: y + delta,
      key: await pane.getAttribute("data-figure-key"),
      size: [png.width, png.height],
      pixels: {
        left: pixel(2, 100),
        middle: pixel(Math.floor(png.width / 2), 2),
        right: pixel(png.width - 3, 100),
      },
      frames,
    });
  }
}
writeFileSync(out + "/backgrounds.json", JSON.stringify(results, null, 2));
await browser.close();
