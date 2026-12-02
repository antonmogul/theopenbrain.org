// Read-only production baseline and a local migration overlay; never writes to Supabase.
import { chromium, webkit, devices } from "@playwright/test";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import assert from "node:assert/strict";
const out =
  process.env.RETINA_ORIGINAL_OUT ||
  "/Volumes/Brain/artifacts/feedback-2026-12-02/OPENBRAIN-104";
const mode = process.env.RETINA_ORIGINAL_MODE || "before";
const base =
  process.env.RETINA_ORIGINAL_BASE ||
  (mode === "before"
    ? "https://theopenbrainorg-production.up.railway.app"
    : "http://127.0.0.1:5204");
const overlay =
  mode === "after" ? JSON.parse(readFileSync(`${out}/after.json`)) : null;
const widths = (process.env.RETINA_ORIGINAL_WIDTHS || "1920")
  .split(",")
  .map(Number);
const targets = [
  ["fovea", "b0173343-657f-409f-b4bc-c4518baaefdd", "fovea.webp"],
  [
    "rod-cone",
    "c8b845f1-30b8-45b8-8dce-dd8ec14d1ab7",
    "schultze-rods-cones.webp",
  ],
  ["wavelength", "42828df2-c097-4ecc-9a06-978899b5ccad", "waveLength.webp"],
  ["on-off-lamina", "b9d2316d-f213-4d6d-a0ad-21aa85194e9a", "ONOFFLamina.webp"],
  [
    "bipolar-responses",
    "0b0abadc-4e4c-44a8-b1a8-c146e1549324",
    "bipolarCellTerminal.webp",
  ],
  ["starburst", "03f92733-17dd-46a2-9131-c3c64875dba1", "GABAergic.webp"],
  [
    "retinal-projections",
    "82e3b741-f487-483d-961b-83710b62557e",
    "retinoRecipientRegions.webp",
  ],
  [
    "light-adaptation",
    "f1367906-547e-4bf2-886e-6e8a04cd0902",
    "testSpotLuminance.webp",
  ],
  ["cajal", "85132323-78dc-4bc7-9851-9bd36c8a59c7", "ramonYCajal.webp"],
  [
    "counting-photons",
    "bced1220-5563-4751-995d-5ddd31acc061",
    "photoreceptors_illu.webp",
    "pane",
  ],
  [
    "glaucoma-cow",
    "b2b947fe-ddd1-4e32-89e4-11e66566bc6c",
    "glaucoma-cow.mp4",
    "pane",
  ],
  [
    "pupillary-loop",
    "ba809667-6a09-5748-8376-d897571dcea4",
    "eye-dilate-slow.mp4",
    "card",
  ],
  ["blind-spot-letter", "df881d2e-20d9-515b-a26f-c4af48ba63e4", null, "card"],
];
mkdirSync(out, { recursive: true });
process.env.PW_TEST_SCREENSHOT_NO_FONTS_READY = "1";
const results = [];
for (const engineName of (
  process.env.RETINA_ORIGINAL_ENGINES || "chromium"
).split(",")) {
  const browser = await { chromium, webkit }[engineName].launch();
  for (const width of widths) {
    const context = await browser.newContext({
      ...(width < 768 ? devices["iPhone 13"] : {}),
      viewport: {
        width,
        height:
          width === 1920 ? 947 : width === 1470 ? 749 : width < 768 ? 844 : 900,
      },
      deviceScaleFactor: 1,
    });
    await context.route("**/*", async (route) => {
      if (!["GET", "HEAD", "OPTIONS"].includes(route.request().method()))
        return route.abort();
      const url = new URL(route.request().url());
      const table = url.pathname.split("/").at(-1);
      if (
        overlay &&
        url.pathname.includes("/rest/v1/") &&
        ["paragraphs", "animations", "sections"].includes(table)
      ) {
        const response = await route.fetch();
        const rows = await response.json();
        if (!Array.isArray(rows))
          return route.fulfill({ response, json: rows });
        return route.fulfill({
          response,
          json: rows.map(
            (row) => overlay[table].find((r) => r.id === row.id) || row
          ),
        });
      }
      return route.continue();
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`${base}/chapter/2/the-retina`, {
      waitUntil: "domcontentloaded",
    });
    await page.locator("#text").waitFor();
    await page.waitForTimeout(3000);
    for (const [label, id, file, kind] of targets.filter(
      (t) =>
        !process.env.RETINA_ORIGINAL_TARGETS ||
        process.env.RETINA_ORIGINAL_TARGETS.split(",").includes(t[0])
    )) {
      const p = page.locator(`[id="${id}"]`).first();
      await p.waitFor({ state: "attached" });
      let target = p;
      if (!kind) {
        const figure = page.locator(`[id="${id}img"]`);
        if (await figure.count()) target = figure;
        else {
          const img = p.locator(`img[src*="${file}"]`).first();
          if (await img.count()) target = img;
        }
      }
      await target.evaluate(
        (e, k) =>
          scrollTo(
            0,
            e.getBoundingClientRect().top +
              scrollY +
              (k === "pane" ? e.offsetHeight * 0.05 : 0) -
              innerHeight * (k === "card" ? 0.08 : k === "pane" ? 0.48 : 0.25)
          ),
        kind
      );
      await page.waitForTimeout(1700);
      if (kind === "card") {
        await p.evaluate((box) => {
          const pause = box.closest(".bx-pause");
          const track = box.querySelector("[data-rail-card-read]");
          if (innerWidth >= 1024 && pause && track)
            scrollTo(
              0,
              pause.getBoundingClientRect().top +
                scrollY -
                (parseFloat(getComputedStyle(box).top) || 0) +
                Number(track.dataset.railCardRead)
            );
          else {
            const card = pause?.querySelector("[data-box-title-card]");
            if (card)
              scrollTo(0, card.getBoundingClientRect().top + scrollY - 80);
          }
        });
        await page.waitForTimeout(1000);
      }
      if (kind === "pane" && width >= 1024) {
        const title =
          label === "counting-photons" ? "Counting photons" : "Glaucoma";
        const mark = page
          .locator(`[data-rail-mark][aria-label*="${title}"]`)
          .first();
        if (await mark.count()) {
          await mark.evaluate((e) => e.click());
          await page.waitForTimeout(2200);
        }
      }
      if (!kind) {
        // InlineImages is a sibling of its prose, often inside its own FullBleed wrapper.
        const img = page
          .locator(
            `img[src*="${mode === "after" ? `/the-retina/originals/${file}` : { "rod-cone": "RodBySchultze.png", wavelength: "waveLength.png", "on-off-lamina": "ONOFFLamina.png", "bipolar-responses": "bipolarCellTerminal.png", starburst: "GABAergic.png", "retinal-projections": "retinoRecipientRegions.png", "light-adaptation": "testSpotLuminance.png", cajal: "ramonYCajal.png" }[label] || file}"]`
          )
          .filter({ visible: true })
          .first();
        if (await img.count()) {
          await img.evaluate((e) =>
            scrollTo(
              0,
              e.getBoundingClientRect().top +
                scrollY +
                e.getBoundingClientRect().height / 2 -
                innerHeight / 2
            )
          );
          await page.waitForTimeout(600);
        }
      }
      if (
        mode === "after" &&
        file &&
        !(label === "pupillary-loop" && width < 1024)
      ) {
        const asset = page
          .locator(
            file.endsWith(".mp4")
              ? `source[src*="${file}"], video[src*="${file}"]`
              : `img[src*="${file}"]`
          )
          .first();
        if (!(await asset.count())) {
          await page.screenshot({ path: `${out}/debug-${label}.png` });
          writeFileSync(
            `${out}/debug-${label}.json`,
            JSON.stringify(
              await page.evaluate(() => ({
                sources: [...document.querySelectorAll("source")].map(
                  (s) => s.src
                ),
                triggers: [
                  ...document.querySelectorAll(".animationTrigger.active"),
                ].map((s) => [s.id, s.dataset]),
                scrollY,
              })),
              null,
              2
            )
          );
        }
        assert(await asset.count(), `${label}: replacement source is mounted`);
        if (!file.endsWith(".mp4"))
          assert(
            await asset.evaluate((e) => e.complete && e.naturalWidth > 0),
            `${label}: image decoded`
          );
      }
      const shot = `${out}/${mode}-${engineName}-${width}-${label}.png`;
      await page.screenshot({
        path: shot,
        animations: "disabled",
        timeout: 30000,
      });
      const state = await page.evaluate(() => ({
        scrollY,
        overflow: document.documentElement.scrollWidth > innerWidth,
        pane: document.querySelector(".figure-pane .placeholder-title")
          ?.textContent,
      }));
      results.push({ mode, engine: engineName, width, label, shot, ...state });
      console.log(mode, engineName, width, label, state.scrollY);
    }
    results.push({ mode, engine: engineName, width, errors });
    await context.close();
  }
  await browser.close();
}
writeFileSync(
  `${out}/${mode}-browser-results-${process.env.RETINA_ORIGINAL_ENGINES || "chromium"}-${widths.join("-")}-${process.env.RETINA_ORIGINAL_TARGETS || "all"}.json`,
  JSON.stringify(results, null, 2)
);
