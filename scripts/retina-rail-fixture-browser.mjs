// Offline pending-migration lane; the published Retina lane stays separate.
import { chromium, expect } from "@playwright/test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
const fixture = JSON.parse(
  await readFile(
    new URL("../src/stories/retinaFullReaderData.json", import.meta.url),
    "utf8"
  )
);
const boxCount = fixture.sections.filter((s) =>
  s.slug.startsWith("box-")
).length;
const base = process.env.STORYBOOK_URL || "http://127.0.0.1:6010";
const out =
  process.env.RAIL_FIXTURE_OUT ||
  "history-fixture-browser-artifacts/retina-rails";
// Reproduce the phone lane without editing the test:
// STORYBOOK_URL=http://127.0.0.1:5203 node scripts/retina-rail-fixture-browser.mjs --width 375 --repeat 10
const { values } = parseArgs({
  options: {
    width: { type: "string" },
    repeat: { type: "string", default: "1" },
  },
});
const widths = values.width ? [Number(values.width)] : [1920, 1440, 1331, 375];
const repeat = Number(values.repeat);
if (
  widths.some((w) => ![1920, 1440, 1331, 375].includes(w)) ||
  !Number.isInteger(repeat) ||
  repeat < 1
)
  throw new Error(
    "Use --width 1920|1440|1331|375 and a positive integer --repeat"
  );
await mkdir(out, { recursive: true });
const results = [];
const browser = await chromium.launch();
for (const { width, run } of Array.from({ length: repeat }, (_, index) =>
  widths.map((width) => ({ width, run: index + 1 }))
).flat()) {
  const runOut = repeat > 1 ? `${out}/run-${run}` : out;
  await mkdir(runOut, { recursive: true });
  const result = { width, run, parts: [] };
  const page = await browser.newPage({
    viewport: {
      width,
      height: width === 375 ? 704 : width === 1440 ? 900 : 947,
    },
    isMobile: width === 375,
    hasTouch: width === 375,
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(
    `${base}/iframe.html?id=chapter-retina-full-reader--rail-boxes&viewMode=story`
  );
  await expect(page.locator("[data-rail-scroller]")).toHaveCount(boxCount, {
    timeout: 60000,
  });
  await page.waitForTimeout(1500);
  // FullBleed teleports a desktop box's artwork, but its flow slot must
  // remain between the authored anchor and the next paragraph at any depth.
  const placements = await page.evaluate((sections) => {
    const following = (a, b) =>
      !!(a?.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    return sections
      .filter((s) => s.slug.startsWith("box-"))
      .map((box) => {
        const slot = document.querySelector(
          `[data-listen-box-slot="${box.id}"]`
        );
        const anchor = document.getElementById(box.anchor_paragraph_id);
        const nodes = [
          ...document.querySelectorAll(
            `#text [data-paragraph-id], #text [data-listen-box-slot]`
          ),
        ].filter((node) => !node.closest("[data-breakout-box]"));
        const between = nodes.slice(
          nodes.indexOf(anchor) + 1,
          nodes.indexOf(slot)
        );
        return {
          slug: box.slug,
          parent: slot?.closest("section")?.id,
          afterAnchor: following(anchor, slot),
          immediate: between.every((node) =>
            sections.some(
              (s) =>
                s.id === node.dataset.listenBoxSlot &&
                s.anchor_paragraph_id === box.anchor_paragraph_id
            )
          ),
        };
      });
  }, fixture.sections);
  for (const placement of placements) {
    const box = fixture.sections.find((s) => s.slug === placement.slug);
    expect(placement.parent, box.slug).toBe(box.parent_section_id);
    expect(placement.afterAnchor, box.slug).toBe(true);
    expect(placement.immediate, box.slug).toBe(true);
  }
  const boxes = page.locator(".bx");
  for (let i = 0; i < boxCount; i++) {
    const box = boxes.nth(i),
      track = box.locator("[data-rail-scroller]");
    await expect(track).toHaveAttribute(
      "data-rail-mode",
      width === 375 ? "swipe" : "track"
    );
    await expect(box.locator(".rp-screen .fb-stage--floating")).toHaveCount(0);
    await track.evaluate((el) => {
      const pause = el.closest("[data-rail-pause]");
      scrollTo({
        top:
          pause.getBoundingClientRect().top +
          scrollY -
          Number(el.dataset.railTop) +
          Number(el.dataset.railLead),
        behavior: "instant",
      });
    });
    await page.waitForTimeout(700);
    await page.screenshot({
      path: `${runOut}/${width}-${i}.png`,
      animations: "disabled",
      timeout: 15000,
    });
  }
  // The merged box keeps Dalton and four independent interactive screens.
  const color = page.locator('[data-section-slug="box-colour-vision"]');
  await expect(color.locator("[data-rail-part]")).toHaveCount(5);
  await expect(color.locator(".rp-screen")).toHaveCount(4);
  await expect(color).toContainText("John Dalton");
  const track = color.locator("[data-rail-scroller]");
  if (width === 375) {
    // A phone box is one full screen (OPENBRAIN-210): a reader lands it with
    // its top at the screen's top, and the book's own chrome steps aside
    // (html[data-box-landed]). Land it that way, not 72px below a top bar.
    await track.evaluate((el) => {
      el.scrollTo({ left: 0, behavior: "instant" });
      scrollTo({
        top: el.closest(".bx").getBoundingClientRect().top + scrollY,
        behavior: "instant",
      });
    });
    await expect(page.locator("html")).toHaveAttribute("data-box-landed", "");
    await expect(track).toBeInViewport({ ratio: 0.9 });
    await expect.poll(() => track.evaluate((el) => el.scrollLeft)).toBe(0);
    // A rail upload has a zero-margin IntersectionObserver: waiting longer
    // cannot mount a page that the native horizontal scroller still clips.
    const lastFrame = color
      .locator("[data-rail-part]")
      .nth(4)
      .locator("iframe");
    await expect(lastFrame).toHaveCount(0);
    result.lastPartMountedBeforeNavigation = false;
    // Retina now opens on a cover inside the same scroller. Enter through
    // its real control before using the content-page navigation below.
    await expect(color).toHaveAttribute("data-box-card", "landing");
    const documentY = await page.evaluate(() => scrollY);
    await color.locator("[data-card-more]").click();
    await expect
      .poll(() =>
        track.evaluate((el) => Math.abs(el.scrollLeft - el.clientWidth))
      )
      .toBeLessThanOrEqual(1);
    expect(
      Math.abs((await page.evaluate(() => scrollY)) - documentY)
    ).toBeLessThanOrEqual(1);
  }
  for (let i = 1; i < 5; i++) {
    console.log(`${width}: checking Colour vision part ${i}`);
    const part = color.locator("[data-rail-part]").nth(i);
    const frame = part.locator("iframe");
    let measurement;
    const assertLoadedPart = async () => {
      await expect(frame).toBeVisible({ timeout: 1000 });
      await expect(
        frame.contentFrame().locator(".ob-sec:visible .ob-h2").first()
      ).toHaveText(
        [
          "The sliver we can see",
          "One wavelength, three numbers",
          "Three lights are enough",
          "Losing a channel",
        ][i - 1],
        { timeout: 1000 }
      );
      await expect(part.locator(".rp-screen")).toBeVisible({ timeout: 1000 });
      await expect(part).toBeInViewport({
        ratio: width === 375 ? 0.9 : 0.5,
        timeout: 1000,
      });
      if (width === 375)
        await expect
          .poll(() =>
            track.evaluate((el) =>
              Math.abs(
                Number(el.dataset.railMax) - (el.scrollWidth - el.clientWidth)
              )
            )
          )
          .toBeLessThanOrEqual(1);
      const measurement = await part.evaluate((el, part) => {
        const rail = el.closest("[data-rail-scroller]");
        return {
          part,
          scrollLeft: rail.scrollLeft,
          left: el.getBoundingClientRect().left,
          width: el.clientWidth,
          max: Number(rail.dataset.railMax),
          nativeMax: rail.scrollWidth - rail.clientWidth,
          iframeMounted: !!el.querySelector("iframe"),
        };
      }, i);
      if (width === 375) {
        expect(Math.abs(measurement.left)).toBeLessThanOrEqual(1);
        expect(
          Math.abs(measurement.max - measurement.nativeMax)
        ).toBeLessThanOrEqual(1);
      }
      return measurement;
    };
    if (width === 375) {
      // Exercise the reader's native page controls, including any prose
      // pages before the widget. Do not reuse a pre-refit scrollLeft/max.
      await expect(async () => {
        try {
          await expect(part).toBeInViewport({ ratio: 0.9, timeout: 500 });
        } catch {
          const left = await part.evaluate(
            (el) =>
              el.getBoundingClientRect().left -
              el.closest("[data-rail-scroller]").getBoundingClientRect().left
          );
          await color
            .getByRole("button", {
              name: left >= 0 ? "Next page" : "Previous page",
              exact: true,
            })
            .click({ timeout: 1000 });
          await expect(part).toBeInViewport({ ratio: 0.9, timeout: 1000 });
        }
        // Loading can refit preceding prose. Retry navigation AND these
        // loaded-widget assertions together if the page moved meanwhile.
        measurement = await assertLoadedPart();
      })
        .toPass({ timeout: 15000, intervals: [250, 500, 1000] })
        .catch(async (error) => {
          console.log(
            "PHONE FAILURE",
            JSON.stringify(
              await color.evaluate((el) => {
                const t = el.querySelector("[data-rail-scroller]");
                return {
                  scrollLeft: t.scrollLeft,
                  scrollWidth: t.scrollWidth,
                  max: t.dataset.railMax,
                  nav: el.querySelector("[data-swipe-bar]")?.innerText,
                  disabled: el.querySelector("[data-swipe-next]")?.disabled,
                  parts: [...t.querySelectorAll("[data-rail-part]")].map(
                    (p) => ({
                      rect: p.getBoundingClientRect().toJSON(),
                      mounted: !!p.querySelector("iframe"),
                    })
                  ),
                };
              })
            )
          );
          await page.screenshot({ path: `${runOut}/phone-failure.png` });
          throw error;
        });
    } else {
      // Desktop entry settles through the scroll driver. Re-read its
      // landing coordinates and require the part to be on screen.
      await expect(async () => {
        await track.evaluate((el, index) => {
          const part = el.querySelectorAll("[data-rail-part]")[index];
          // Match railXOf / railLandingY: the visual follow is a transform,
          // and a final part's start can be beyond the track's maximum travel.
          // Raw geometry can overshoot the pin and unmount a lazy widget.
          const at =
            part.getBoundingClientRect().left -
            el.getBoundingClientRect().left +
            el.scrollLeft -
            parseFloat(getComputedStyle(el).paddingLeft) -
            Number(el.dataset.railVisualOffset || 0);
          const max = Number(
            el.dataset.railMax ?? Math.max(0, el.scrollWidth - el.clientWidth)
          );
          const pageX =
            el.dataset.railMode === "swipe" && el.clientWidth > 0
              ? Math.floor((at + 2) / el.clientWidth) * el.clientWidth
              : at;
          const x = Math.max(0, Math.min(max, pageX));
          if (el.dataset.railPinned === "1") {
            const pause = el.closest("[data-rail-pause]");
            scrollTo({
              top:
                pause.getBoundingClientRect().top +
                scrollY -
                Number(el.dataset.railTop) +
                // The track rests on each interactive (OPENBRAIN-79), so a
                // part's landing is the one the track gives, not its
                // lead-in plus the part's start.
                (part.dataset.railLanding !== undefined
                  ? Number(part.dataset.railLanding)
                  : Number(el.dataset.railLead) + x),
              behavior: "instant",
            });
          } else {
            el.scrollLeft = x;
            scrollTo({
              top: el.getBoundingClientRect().top + scrollY - 72,
              behavior: "instant",
            });
          }
        }, i);
        await expect(part).toBeInViewport({ ratio: 0.5 });
        measurement = await assertLoadedPart();
      }).toPass({ timeout: 15000, intervals: [250, 500, 1000] });
    }
    result.parts.push(measurement);
  }
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth
    )
  ).toBeLessThanOrEqual(1);
  expect(errors).toEqual([]);
  await page.close();
  results.push(result);
  await writeFile(`${out}/results.json`, JSON.stringify(results, null, 2));
  console.log(
    `PASS ${width}px run ${run}/${repeat}: all four colour parts reached and mounted`
  );
}
await browser.close();
console.log(
  `Retina rail fixtures and every nested box anchor passed: ${results.length} runs at ${widths.join(", ")}`
);
