// OPENBRAIN-209: live published data, GET only; no account or DB writes.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { webkit, devices } from "@playwright/test";

const out = process.env.PROOF_OUT;
if (!out) throw new Error("Set PROOF_OUT to an evidence directory");
mkdirSync(out, { recursive: true });
const browser = await webkit.launch();
const results = [];
try {
  for (const [width, height] of [
    [375, 667],
    [390, 844],
    [1470, 749],
  ]) {
    const context = await browser.newContext({
      ...(width < 768
        ? devices[width === 375 ? "iPhone SE" : "iPhone 13 mini"]
        : {}),
      viewport: { width, height },
    });
    await context.route("**/*", (route) =>
      ["GET", "HEAD", "OPTIONS"].includes(route.request().method())
        ? route.continue()
        : route.abort()
    );
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(
      `${process.env.PROOF_BASE || "http://127.0.0.1:4209"}/chapter/2/the-retina`,
      { waitUntil: "domcontentloaded" }
    );
    const anchor = page.locator("#triggeranimationColorOpponency").first();
    await anchor.waitFor({ state: "attached" });
    await anchor.evaluate((el) =>
      scrollTo({
        top: el.getBoundingClientRect().top + scrollY - 80,
        behavior: "instant",
      })
    );
    await page.waitForTimeout(1800);
    const samples = [];
    for (let i = 0; i < 8; i++) {
      await page.evaluate(() => {
        window.dispatchEvent(new TouchEvent("touchstart"));
        scrollBy({ top: 90, behavior: "instant" });
        window.dispatchEvent(new TouchEvent("touchend"));
      });
      await page.waitForTimeout(180);
      samples.push(await page.evaluate(() => scrollY));
    }
    assert(
      samples.slice(1).every((y, i) => y >= samples[i] - 2),
      "unexpected backward scroll near Color Opponency"
    );
    const dock = await page.locator(".ctl").evaluate((el) => ({
      box: el.getBoundingClientRect().toJSON(),
      groundTop: getComputedStyle(el, "::after").top,
      transform: getComputedStyle(el).transform,
      width: document.documentElement.scrollWidth,
    }));
    assert(dock.width <= width, "horizontal document overflow");
    assert.equal(dock.transform, "none");
    if (width < 768) {
      assert.equal(parseFloat(dock.groundTop), 26);
      await page.locator(".ctl").click();
      const slider = page.locator('.tls [role="slider"]');
      await slider.waitFor();
      await page.waitForTimeout(600);
      const box = await slider.boundingBox();
      await page.mouse.move(box.x + 200, box.y + 20);
      await page.mouse.down();
      await page.mouse.move(box.x + 80, box.y + 20, { steps: 8 });
      await page.mouse.up();
      await page.waitForTimeout(100);
      assert.equal(await page.locator(".tls").count(), 0);
      const landed = await page.evaluate(() => scrollY);
      await page.waitForTimeout(500);
      assert(
        Math.abs((await page.evaluate(() => scrollY)) - landed) < 3,
        "scrub release continues sweeping"
      );
    }
    await page.screenshot({
      path: `${out}/chrome-${width}.png`,
      animations: "disabled",
      timeout: 15000,
    });
    assert.deepEqual(errors, []);
    results.push({ width, height, samples, dock, errors });
    await context.close();
  }
} finally {
  writeFileSync(`${out}/chrome-results.json`, JSON.stringify(results, null, 2));
  await browser.close();
}
