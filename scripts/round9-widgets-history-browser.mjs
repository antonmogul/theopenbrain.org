/** OPENBRAIN-79 browser proof: the published chapters, GET-only, with this
 * branch's upload files standing in for the two upload migrations.
 * BASE_URL=http://localhost:4279 OUT_DIR=/tmp/ob79 node scripts/round9-widgets-history-browser.mjs
 * BEFORE=1 runs the same captures without the uploads swapped or the
 * assertions (production evidence).
 */
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { chromium } from "playwright";

const base = process.env.BASE_URL || "http://localhost:4279";
const out = process.env.OUT_DIR || "/tmp/ob79";
const before = process.env.BEFORE === "1";
const check = (ok, msg) =>
  before ? !ok && console.log("BEFORE:", msg) : assert.ok(ok, msg);
await mkdir(out, { recursive: true });
const uploads = Object.fromEntries(
  await Promise.all(
    ["loewi-vagusstoff", "retina-retinabox"].map(async (slug) => [
      slug,
      await readFile(`src/widgets/uploads/${slug}.html`, "utf8"),
    ])
  )
);
const browser = await chromium.launch();
const results = {};

async function open(
  path,
  { width = 1920, height = 947, dpr = 1, mobile = false } = {}
) {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: dpr,
    isMobile: mobile,
    hasTouch: mobile,
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.route("**/*", async (route) => {
    const req = route.request();
    if (!["GET", "HEAD"].includes(req.method())) return route.abort();
    const slug =
      !before && /widget_uploads\?slug=eq\.([^&]+)/.exec(req.url())?.[1];
    if (slug && uploads[slug]) {
      const res = await route.fetch();
      const rows = await res.json();
      for (const row of rows) row.html = uploads[slug];
      return route.fulfill({ response: res, json: rows });
    }
    return route.continue();
  });
  await page.goto(`${base}${path}`);
  return { page, context, errors };
}
const done = async ({ context, errors }, name) => {
  results[name] = { ...(results[name] || {}), errors };
  await context.close();
};

/* 1. The colour-vision box: a hold at each screen, and a gutter on its prose. */
{
  const s = await open(
    "/chapter/2/the-retina#1dd1d2ae-f64f-4d19-8ead-f1a343bcae09"
  );
  const { page } = s;
  await page.waitForTimeout(8000);
  const info = () =>
    page.evaluate(() => {
      const para = document.getElementById(
        "1dd1d2ae-f64f-4d19-8ead-f1a343bcae09"
      );
      const sc = para.closest("[data-rail-scroller]");
      return {
        y: scrollY,
        x: sc.scrollLeft,
        holds: sc.dataset.railHolds || "",
        textLeft: Math.round(para.getBoundingClientRect().left),
        screens: sc.querySelectorAll("[data-rail-screen]").length,
      };
    });
  await page.screenshot({ path: `${out}/colour-part1-1920.png` });
  const first = await info();
  results.colour = { first };
  check(first.textLeft >= 24, `prose clear of the edge (${first.textLeft}px)`);
  check(
    first.holds.split(" ").filter(Boolean).length === 4,
    `four holds (${first.holds})`
  );
  // Walk the pin in 40px steps and count the runs where the track stands still.
  const samples = [];
  for (let i = 0; i < 400; i++) {
    await page.mouse.wheel(0, 40);
    await page.waitForTimeout(30);
    const now = await info();
    samples.push([now.y, now.x]);
    if (samples.length > 3 && now.x >= 0 && now.y - first.y > 11500) break;
  }
  const still = [];
  let run = null;
  for (let i = 1; i < samples.length; i++) {
    const [y, x] = samples[i];
    const [py, px] = samples[i - 1];
    if (x === px && x > 0 && y > py)
      run ? (run.to = y) : (run = { x, from: py, to: y });
    else if (run) (still.push(run), (run = null));
  }
  if (run) still.push(run);
  // A wheel tick the page swallowed splits a run: join runs at one x.
  for (let i = still.length - 1; i > 0; i--)
    if (still[i].x === still[i - 1].x) {
      still[i - 1].to = still[i].to;
      still.splice(i, 1);
    }
  results.colour.still = still.map((r) => ({ x: r.x, scroll: r.to - r.from }));
  const holdsSeen = still.filter((r) => r.to - r.from >= 300);
  check(
    holdsSeen.length >= 4,
    `the track stood still at each screen (${JSON.stringify(results.colour.still)})`
  );
  await page.screenshot({ path: `${out}/colour-end-1920.png` });
  await done(s, "colour");
}

/* 2. RetinaBox: the documents open in a new tab; the monitor drawn at 2x. */
{
  const s = await open(
    "/chapter/2/the-retina#4fd08f62-00c0-4ebe-8000-000000000003"
  );
  const { page } = s;
  await page.waitForTimeout(9000);
  const frameEl = page
    .locator('iframe.widget-frame[title="RetINaBox"]')
    .first();
  const sandbox = await frameEl.getAttribute("sandbox");
  const frame = await (await frameEl.elementHandle()).contentFrame();
  const canvas = await frame.evaluate(() => {
    const c = document.getElementById("rb-canvas");
    return {
      w: c.width,
      css: c.getBoundingClientRect().width,
      dpr: devicePixelRatio,
    };
  });
  await page.screenshot({ path: `${out}/retinabox-lab-1920.png` });
  results.retinabox = { sandbox, canvas };
  check(
    canvas.w >= canvas.css * 1.9,
    `monitor backing store at 2x (${JSON.stringify(canvas)})`
  );
  for (const [tab, link] of [
    ["Lesson Plans", "lp"],
    ["Teaching Slides", "sl"],
  ]) {
    await frame.evaluate(
      (name) =>
        [...document.querySelectorAll(".rb-tab")]
          .find((t) => t.textContent.trim() === name)
          .click(),
      tab
    );
    await frameEl.evaluate((el) => {
      el.scrollIntoView({ block: "start", behavior: "instant" });
      window.scrollBy({ top: -70, behavior: "instant" });
    });
    await page.waitForTimeout(400);
    results.retinabox[`${link}-shown`] = await frame.evaluate(
      (id) => !document.getElementById(id).hidden,
      `rb-mode-${link}`
    );
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${out}/retinabox-${link}-1920.png` });
    const card = frame.locator(`#${link}-frame a`);
    const href = before ? null : await card.getAttribute("href");
    results.retinabox[link] = {
      href,
      frames: await frame.locator(`#${link}-frame iframe`).count(),
    };
    check(
      !!href && /^https:\/\/cdn\.jsdelivr\.net\//.test(href),
      `${link} card links the PDF (${href})`
    );
    for (const [label, sel] of [
      ["card", `#${link}-frame a`],
      ["new tab", `#${link}-new`],
      ["GitHub", `#${link}-gh`],
    ]) {
      if (before && label === "card") continue;
      // A new tab shows as its first request: the PDF itself, or GitHub's
      // page. (Headless Chromium downloads a PDF, so its tab only reports
      // itself late; the request is what proves the tab went there.)
      const href = await frame.locator(sel).getAttribute("href");
      const opened = [];
      const onPage = (req) => req.url() === href && opened.push(req);
      s.context.on("request", onPage);
      // A real click where the reader would make it: the frame is scaled
      // and the top bar covers its top, so bring the control into the open.
      let box = await frame.locator(sel).boundingBox();
      for (let i = 0; i < 6 && (box.y < 120 || box.y > 800); i++) {
        await page.mouse.wheel(0, box.y - 300);
        await page.waitForTimeout(700);
        box = await frame.locator(sel).boundingBox();
      }
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      for (let t = 0; t < 40 && !opened.length; t++)
        await page.waitForTimeout(250);
      s.context.off("request", onPage);
      const tab = opened[0];
      results.retinabox[`${link}-${label}`] = tab ? tab.url() : "no tab";
      check(!!tab, `${link} ${label} opens a tab`);
      for (const extra of s.context.pages().slice(1)) await extra.close();
    }
  }
  await done(s, "retinabox");
}

/* 3. Loewi (Fig 24): round play buttons, the triangle on the disc. */
{
  const s = await open(
    "/chapter/1/foundations-of-neuroscience#3af65259-a9c4-4f5f-9f83-55d3b9d99729",
    { width: 1728, height: 992 }
  );
  const { page } = s;
  await page.waitForTimeout(9000);
  const frame = await (
    await page
      .locator('iframe.widget-frame[title*="Loewi"]')
      .first()
      .elementHandle()
  ).contentFrame();
  const radii = await frame.evaluate(() =>
    ["#bigplay", "#play", "#restart"].map((id) => {
      const el = document.querySelector(id);
      return (
        el && {
          id,
          radius: getComputedStyle(el).borderRadius,
          w: el.getBoundingClientRect().width,
        }
      );
    })
  );
  results.loewi = { radii };
  for (const r of radii.filter(Boolean))
    check(r.radius === "50%", `${r.id} is round (${r.radius})`);
  await page.screenshot({ path: `${out}/loewi-1728.png` });
  await done(s, "loewi");
}

/* 4. Huxley (Fig 25): the play mark top left, on the poster and thumbnail. */
for (const [width, height, mobile] of [
  [1728, 992, false],
  [390, 844, true],
]) {
  const s = await open(
    "/chapter/1/foundations-of-neuroscience#a3a9d8e1-2f84-4c01-970c-53ffaa8a555e",
    { width, height, mobile, dpr: mobile ? 3 : 1 }
  );
  const { page } = s;
  await page.waitForTimeout(9000);
  const marks = await page.evaluate(() =>
    [...document.querySelectorAll(".ve-poster--corner")]
      .filter((b) => b.getBoundingClientRect().width > 0)
      .map((b) => {
        const r = b.getBoundingClientRect();
        const m = b.querySelector(".ve-play").getBoundingClientRect();
        return {
          left: Math.round(m.left - r.left),
          top: Math.round(m.top - r.top),
          right: Math.round(r.right - m.right),
          bottom: Math.round(r.bottom - m.bottom),
        };
      })
  );
  const thumbs = await page.evaluate(
    () =>
      [...document.querySelectorAll(".figimg-thumbnail-video--corner")].length
  );
  results[`huxley-${width}`] = {
    marks,
    thumbs,
    overflow: await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth
    ),
  };
  check(
    marks.length > 0 &&
      marks.every((m) => m.left < m.right && m.top < m.bottom),
    `play mark top left (${JSON.stringify(marks)})`
  );
  await page.screenshot({ path: `${out}/huxley-${width}.png` });
  await done(s, `huxley-${width}`);
}

/* 5. History's cover logo: a long, eased hand-off into the bar. */
for (const [width, height] of [
  [1728, 992],
  [390, 844],
]) {
  const s = await open("/chapter/1/foundations-of-neuroscience", {
    width,
    height,
    mobile: width < 500,
  });
  const { page } = s;
  await page.waitForTimeout(6000);
  const frames = [];
  for (const y of [0, 30, 60, 120, 180, 210, 239, 240, 300]) {
    await page.evaluate(
      (top) => window.scrollTo({ top, behavior: "instant" }),
      y
    );
    await page.waitForTimeout(250);
    frames.push(
      await page.evaluate((y) => {
        const link = document.querySelector('[data-testid="cover-logo-link"]');
        const bar = document.querySelector('[data-testid="reader-top-bar"]');
        const logo = link?.querySelector("svg")?.getBoundingClientRect();
        return {
          y,
          logoH:
            logo && getComputedStyle(link).display !== "none"
              ? Math.round(logo.height)
              : 0,
          barOpacity: Number(getComputedStyle(bar).opacity),
          barMark: getComputedStyle(bar.querySelector(".menu-logo")).visibility,
        };
      }, y)
    );
    if ([0, 60, 120, 180, 240].includes(y))
      await page.screenshot({
        path: `${out}/cover-${width}-${y}.png`,
        clip: { x: 0, y: 0, width, height: 200 },
      });
  }
  results[`cover-${width}`] = frames;
  if (process.env.DEBUG) console.log(JSON.stringify(frames));
  const at = (y) => frames.find((f) => f.y === y);
  check(
    at(60).logoH > at(240).logoH && at(60).logoH > 40,
    "still shrinking after one small scroll"
  );
  check(
    at(120).barOpacity === 0 &&
      at(210).barOpacity > 0 &&
      at(210).barOpacity < 1,
    "bar fades in late in the travel"
  );
  check(at(240).barOpacity === 1 && at(240).logoH === 0, "hand-off at 240px");
  await done(s, `cover-${width}`);
}

/* 6. Phrenology: the map is fetched by its content version. */
{
  const s = await open(
    "/chapter/1/foundations-of-neuroscience#f891fe5f-59f8-4649-a2eb-48763f78a3bc"
  );
  const urls = [];
  s.page.on(
    "request",
    (r) => /regions-\w+\.svg/.test(r.url()) && urls.push(r.url())
  );
  await s.page.waitForTimeout(9000);
  results.phrenology = { urls };
  check(
    urls.length > 0 && urls.every((u) => /\?v=[0-9a-f]{10}$/.test(u)),
    `versioned map URLs (${urls})`
  );
  await done(s, "phrenology");
}

for (const [name, r] of Object.entries(results))
  if (!before) assert.deepEqual(r.errors || [], [], `${name}: console errors`);
await writeFile(`${out}/results.json`, JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));
await browser.close();
