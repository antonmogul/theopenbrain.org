// OPENBRAIN-81. Published reader data, no account or writes.
import assert from "node:assert/strict";
import { webkit, devices } from "@playwright/test";

const browser = await webkit.launch();
try {
  const portrait = { width: 375, height: 667 };
  const landscape = { width: 667, height: 375 };
  const page = await browser.newPage({
    ...devices["iPhone SE"],
    viewport: portrait,
  });
  await page.route("**/*", (route) =>
    ["GET", "HEAD", "OPTIONS"].includes(route.request().method())
      ? route.continue()
      : route.abort()
  );
  await page.goto(
    `${process.env.PROOF_BASE || "http://127.0.0.1:5281"}/chapter/2/the-retina`,
    { waitUntil: "domcontentloaded" }
  );
  const cross = page.getByRole("heading", {
    name: "Cross-sectional anatomy",
    exact: true,
  });
  const blind = page.locator("h2.bx-title").filter({ hasText: "Blind spot" });
  const moveTo = (locator) =>
    locator.evaluate((el) =>
      scrollBy({
        top: el.getBoundingClientRect().top - 100,
        behavior: "instant",
      })
    );
  await blind.waitFor();
  await page.waitForTimeout(1500);
  await moveTo(cross);
  await page.waitForTimeout(500);
  await moveTo(blind);
  // Turn before keepPlace's 150 ms settling timer can replace the old note.
  await page.waitForTimeout(40);
  const fraction = () =>
    blind.evaluate((el) => {
      const rect = el.closest("aside.bx").getBoundingClientRect();
      return (innerHeight * 0.4 - rect.top) / rect.height;
    });
  const start = await fraction();
  assert(start > 0 && start < 1);
  for (const viewport of [landscape, portrait]) {
    await page.setViewportSize(viewport);
    await page.waitForTimeout(1900);
    const after = await fraction();
    console.log(viewport.width, "Blind spot", start, after);
    assert(Math.abs(start - after) < 0.02, "lost reading line on rotation");
  }

  // These interviews use the local chapter poster path fixed by #363.
  for (const viewport of [portrait, landscape]) {
    if (viewport === landscape) {
      await page.setViewportSize(viewport);
      await page.reload({ waitUntil: "domcontentloaded" });
      await blind.waitFor();
      await page.waitForTimeout(1500);
    }
    for (const name of ["Tom Baden", "John Dowling"]) {
      const poster = page.getByRole("button", { name: "Play video: " + name });
      await moveTo(poster);
      await page.waitForTimeout(500);
      await poster.tap();
      const selector = `video[aria-label="${name}"]`;
      await page.waitForFunction(
        (query) => document.querySelector(query)?.currentTime >= 0.5,
        selector,
        { timeout: 10000 }
      );
      const time = await page
        .locator(selector)
        .evaluate((el) => el.currentTime);
      console.log(viewport.width, name, time);
      assert(time >= 0.5);
    }
  }
} finally {
  await browser.close();
}
