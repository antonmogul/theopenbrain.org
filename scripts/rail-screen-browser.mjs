/*
 * rail-screen-browser.mjs — the full-screen parts of the side-scrolling
 * boxes, in a real browser (OPENBRAIN-83).
 *
 * Stuart, 7 Dec, on RetINaBox in its box on a 1470 x 749 MacBook: "this
 * should be as fullscreen as possible when you sidescroll to it, and you
 * shouldn't be able to 'scroll down' when the retinabox GUI is there … i'm
 * able to scroll the retinabox GUI halfway off my screen". Three things
 * were wrong, none of which a unit test can see (happy-dom lays nothing
 * out), so this holds them against a running build:
 *
 *   1. A tool shrunk to fit the track is drawn at the track's height but
 *      laid out taller, and its box scrolled over the difference: a wheel
 *      over the pinned tool moved it up inside its own box. Its box must
 *      not scroll at all.
 *   2. The same shrink left it narrower than the track. It must span it.
 *   3. A box that opens on a full-screen part held it for its lead-in
 *      only. The page must rest on it (RAIL_DWELL) before the box lets go.
 *
 * Runs against a preview of the build with the published chapter (GETs
 * only). Not in CI: like the smoke test's content checks it needs the
 * Supabase secrets, and it is slow.
 *
 * Usage:
 *   node scripts/rail-screen-browser.mjs --base http://localhost:4173
 *     [--route /chapter/2/the-retina] [--box box-retinabox] [--out <dir>]
 */
import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? fallback : args[i + 1];
};
const BASE = flag("base", "http://localhost:4173").replace(/\/$/, "");
const ROUTE = flag("route", "/chapter/2/the-retina");
const ONLY = (flag("box", "") || "").split(",").filter(Boolean);
const OUT = flag("out", "");

// Stuart's MacBook, a small laptop, a desktop; then a phone (swipe mode).
const SCREENS = [
  { width: 1470, height: 749 },
  { width: 1280, height: 720 },
  { width: 1920, height: 1080 },
  { width: 390, height: 760, phone: true },
];

const failures = [];
const results = [];
const browser = await chromium.launch();
if (OUT) await mkdir(OUT, { recursive: true });

for (const screen of SCREENS) {
  const name = `${screen.width}x${screen.height}`;
  const context = await browser.newContext({
    viewport: { width: screen.width, height: screen.height },
    ...(screen.phone
      ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
      : {}),
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(`${BASE}${ROUTE}`, { waitUntil: "networkidle" });
  await page.waitForSelector("[data-rail-pause]", {
    state: "attached",
    timeout: 60000,
  });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1500);

  const slugs = await page.evaluate(() =>
    [...document.querySelectorAll("[data-rail-pause] > aside.bx")]
      .filter((box) => box.querySelector("[data-rail-screen]"))
      .map((box) => box.dataset.sectionSlug)
  );
  for (const slug of slugs) {
    if (ONLY.length && !ONLY.includes(slug)) continue;
    const fail = (what) => failures.push(`${name} ${slug}: ${what}`);
    /* The page scrolled `past` px beyond the box's pin (a track the page
       drives), or to the box itself (a swipe track). */
    const go = (past) =>
      page.evaluate(
        ([slug, past]) => {
          const box = document.querySelector(`[data-section-slug="${slug}"]`);
          const track = box.querySelector("[data-rail-scroller]");
          const pause = box.closest("[data-rail-pause]");
          const y = window.scrollY;
          const top =
            track.dataset.railPinned === "1"
              ? pause.getBoundingClientRect().top +
                y -
                Number(track.dataset.railTop)
              : box.getBoundingClientRect().top + y - 64;
          window.scrollTo({ top: top + past, behavior: "instant" });
        },
        [slug, past]
      );
    const read = () =>
      page.evaluate((slug) => {
        const box = document.querySelector(`[data-section-slug="${slug}"]`);
        const track = box.querySelector("[data-rail-scroller]");
        const part = box.querySelector("[data-rail-screen]");
        const first = box.querySelector("[data-rail-part]") === part;
        const frame = part.querySelector("iframe.widget-frame");
        const holder = frame?.parentElement || null;
        const rect = (el) => {
          if (!el) return null;
          const b = el.getBoundingClientRect();
          return { left: b.left, top: b.top, width: b.width, height: b.height };
        };
        let scrolls = null;
        if (holder) {
          holder.scrollTop = 120;
          scrolls = holder.scrollTop;
          holder.scrollTop = 0;
        }
        return {
          mode: track.dataset.railMode,
          pinned: track.dataset.railPinned === "1",
          top: Number(track.dataset.railTop),
          holds: (track.dataset.railHolds || "").split(" ").filter(Boolean),
          dwell: Number(track.dataset.railDwell) || 0,
          landing: Number(part.dataset.railLanding),
          first,
          boxTop: box.getBoundingClientRect().top,
          part: rect(part),
          stage: rect(part.querySelector(".wb-stage")),
          frame: rect(frame),
          scale: holder?.dataset.widgetScale || "1",
          scrolls,
          sideways:
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        };
      }, slug);

    await go(-screen.height);
    await page.waitForTimeout(1200);
    await go(8);
    await page.waitForTimeout(1500);
    let at = await read();
    if (at.pinned) {
      await go(at.landing + 4);
      await page.waitForTimeout(3200);
      at = await read();
    } else await page.waitForTimeout(3200);
    at = await read();
    const row = { screen: name, slug, ...at };

    if (at.sideways > 1) fail(`the page scrolls sideways by ${at.sideways}px`);
    if (at.frame) {
      // 1. The tool's box does not scroll.
      if (at.scrolls) fail(`the tool's box scrolls (${at.scrolls}px)`);
      // 2. The tool spans the track.
      const against = at.stage || at.part;
      if (at.frame.width < against.width - 2)
        fail(
          `the tool is ${Math.round(at.frame.width)}px of a ${Math.round(
            against.width
          )}px track`
        );
      if (!screen.phone) {
        // A wheel over the tool moves the page, never the tool in its box.
        const before = at.frame.top - at.boxTop;
        await page.mouse.move(
          at.frame.left + at.frame.width / 2,
          at.frame.top + at.frame.height / 2
        );
        for (let i = 0; i < 2; i += 1) {
          await page.mouse.wheel(0, 40);
          await page.waitForTimeout(200);
        }
        const after = await read();
        row.wheelMoved = after.frame.top - after.boxTop - before;
        if (Math.abs(row.wheelMoved) > 1)
          fail(`a wheel moved the tool ${row.wheelMoved}px inside its box`);
      }
    }
    if (at.pinned && at.first) {
      // 3. The rest: still pinned, and still, at the end of the dwell.
      if (!at.holds.includes("0")) fail("no rest on its first part");
      if (!(at.dwell > 0)) fail("no dwell");
      await go(at.landing + at.dwell - 2);
      await page.waitForTimeout(400);
      const rested = await read();
      row.restedTop = rested.boxTop;
      if (Math.abs(rested.boxTop - at.top) > 1)
        fail(
          `the box is at ${rested.boxTop}px, not pinned at ${at.top}px, at the end of its rest`
        );
      if (rested.frame && Math.abs(rested.frame.top - at.frame.top) > 1)
        fail("the tool moved during its rest");
    }
    if (OUT)
      await page.screenshot({
        path: path.join(OUT, `rail-screen-${name}-${slug}.png`),
      });
    results.push(row);
    const f = at.frame;
    console.log(
      `${name} ${slug}: ${at.mode}${at.pinned ? " pinned" : ""}` +
        (f
          ? `, tool ${Math.round(f.width)}x${Math.round(f.height)} at scale ${
              at.scale
            }, box scroll ${at.scrolls}`
          : ", no frame") +
        (at.pinned ? `, rests [${at.holds.join(" ")}] for ${at.dwell}px` : "")
    );
  }
  if (errors.length)
    failures.push(`${name}: console errors: ${errors.slice(0, 3).join(" | ")}`);
  await context.close();
}
await browser.close();
if (OUT)
  await writeFile(
    path.join(OUT, "rail-screen-results.json"),
    JSON.stringify({ base: BASE, route: ROUTE, results, failures }, null, 2)
  );
if (failures.length) {
  console.error(`\n${failures.length} failure(s):`);
  for (const f of failures) console.error(`  ${f}`);
  process.exit(1);
}
console.log(`\nAll ${results.length} full-screen parts pass.`);
