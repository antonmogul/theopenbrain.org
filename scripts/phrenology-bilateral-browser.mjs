/** OPENBRAIN-108: the real published chapter, GET-only, at Stuart's sizes.
 * BASE_URL=http://127.0.0.1:4208 OUT_DIR=/tmp/ob108 \
 *   node scripts/phrenology-bilateral-browser.mjs
 * BEFORE=1 skips the corrected-geometry assertions for production evidence.
 */
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.BASE_URL || "http://127.0.0.1:4208";
const out = process.env.OUT_DIR || "/tmp/ob108";
const before = process.env.BEFORE === "1";
await mkdir(out, { recursive: true });
const browser = await chromium.launch();
const results = [];
try {
  const sizes = before
    ? [[1920, 947]]
    : [
        [1920, 947],
        [1470, 749],
        [390, 844],
      ];
  for (const [width, height] of sizes) {
    const page = await browser.newPage({
      viewport: { width, height },
      deviceScaleFactor: 1,
      hasTouch: true,
      isMobile: width === 390,
      reducedMotion: "no-preference",
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    await page.route("**/*", (route) =>
      ["GET", "HEAD"].includes(route.request().method())
        ? route.continue()
        : route.abort()
    );
    await page.goto(
      `${base}/chapter/1/foundations-of-neuroscience#f891fe5f-59f8-4649-a2eb-48763f78a3bc`
    );
    const widget = page.locator(".phreno");
    await widget.locator(".region").first().waitFor();
    await page.waitForTimeout(5500);
    await widget.scrollIntoViewIfNeeded();
    await page.waitForTimeout(1600);
    const skull = await widget.locator(".skull").boundingBox();
    assert.ok(skull.width > 200 && skull.height > 200);

    const geometry = await widget.locator(".region").evaluateAll((regions) => {
      const pair = (n) =>
        regions.filter((r) => r.getAttribute("aria-label").startsWith(`${n}.`));
      const has = (r, x, y) =>
        [...r.querySelectorAll(":scope > path")].some((p) =>
          p.isPointInFill(new DOMPoint(x, y))
        );
      return [23, 25].map((n) => {
        const [left, right] = pair(n);
        let union = 0,
          different = 0,
          overlap = 0;
        for (let y = 315.5; y < 431; y++) {
          for (let x = 80.5; x < 250; x++) {
            const l = has(left, x, y),
              r = has(right, 750 - x, y);
            if (l || r) union++;
            if (l !== r) different++;
            if (
              r &&
              regions.some((other) => other !== right && has(other, 750 - x, y))
            )
              overlap++;
          }
        }
        const anchors = [left, right].map((r) => {
          const c = r.querySelector("circle");
          const x = +c.getAttribute("cx"),
            y = +c.getAttribute("cy");
          return { x, y, inside: has(r, x, y) };
        });
        return { n, union, different, overlap, anchors };
      });
    });
    if (!before)
      for (const g of geometry) {
        assert.ok(g.union > 500);
        assert.equal(g.different, 0, `organ ${g.n}: reflected shapes match`);
        assert.equal(
          g.overlap,
          0,
          `organ ${g.n}: neighbouring hit areas do not overlap`
        );
        assert.ok(g.anchors.every((a) => a.inside));
        assert.equal(g.anchors[0].x + g.anchors[1].x, 750);
        assert.equal(g.anchors[0].y, g.anchors[1].y);
      }

    for (const n of [23, 25]) {
      const pair = widget.locator(`.region[aria-label^="${n}."]`);
      assert.equal(await pair.count(), 2);
      for (let half = 0; half < 2; half++) {
        const target = pair.nth(half);
        // An interior point outside the number circle proves the shape is
        // the target. Use elementFromPoint too, so masking/stacking counts.
        const point = await target.evaluate((el) => {
          const c = el.querySelector("circle");
          const cx = +c.getAttribute("cx"),
            cy = +c.getAttribute("cy");
          const paths = [...el.querySelectorAll(":scope > path")];
          const b = el.getBBox();
          for (let y = b.y + 3; y < b.y + b.height - 3; y += 2) {
            for (let x = b.x + 3; x < b.x + b.width - 3; x += 2) {
              if (Math.hypot(x - cx, y - cy) < 19) continue;
              if (!paths.some((p) => p.isPointInFill(new DOMPoint(x, y))))
                continue;
              const p = new DOMPoint(x, y).matrixTransform(el.getScreenCTM());
              if (
                document.elementFromPoint(p.x, p.y)?.closest(".region") === el
              )
                return { x: p.x, y: p.y };
            }
          }
          throw new Error("No visible interior target");
        });
        await page.mouse.move(0, 0);
        await page.mouse.move(point.x, point.y);
        await page.waitForTimeout(200);
        assert.equal(
          await widget.locator(`.region--hover[aria-label^="${n}."]`).count(),
          2
        );
        await page.screenshot({
          path: path.join(
            out,
            `${width}-organ-${n}-${half ? "right" : "left"}-hover.png`
          ),
        });
        // The number is the unambiguous finger target in the small phone
        // map. A tap within a pixel of a seam uses Chromium's touch target
        // adjustment and can legitimately pick its neighbouring organ.
        const tap = await target.locator("circle").evaluate((circle) => {
          const p = new DOMPoint(
            +circle.getAttribute("cx"),
            +circle.getAttribute("cy")
          ).matrixTransform(circle.getScreenCTM());
          return { x: p.x, y: p.y };
        });
        await page.touchscreen.tap(tap.x, tap.y);
        await page.waitForTimeout(650);
        assert.equal(
          await widget.locator(`.region--on[aria-label^="${n}."]`).count(),
          2
        );
        assert.ok(
          (await widget.locator(".card__title").innerText()).startsWith(
            `${n} ·`
          )
        );
        await page.screenshot({
          path: path.join(
            out,
            `${width}-organ-${n}-${half ? "right" : "left"}-selected.png`
          ),
        });
        await page.keyboard.press("Escape");
        await page.waitForTimeout(500);
        assert.equal(await widget.locator(".card").count(), 0);
      }
    }
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth
      ),
      false
    );
    assert.deepEqual(errors, []);
    results.push({
      width,
      height,
      geometry,
      hoverAndTapBothHalves: true,
      errors,
    });
    await page.close();
  }
  await writeFile(
    path.join(out, "manifest.json"),
    JSON.stringify({ base, before, results }, null, 2) + "\n"
  );
  console.log(JSON.stringify(results, null, 2));
} finally {
  await browser.close();
}
