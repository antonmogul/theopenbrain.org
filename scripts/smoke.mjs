/*
 * smoke.mjs — load the real app in a real browser and assert it isn't broken.
 *
 * The gap this fills: unit tests pass while the reader scrolls sideways at
 * every desktop width (OPENBRAIN-4). Nothing in the suite loads a page, so
 * layout regressions and load-time exceptions were invisible until someone
 * looked. This runs a handful of routes at a few widths and fails on:
 *
 *   • an uncaught page error or console error
 *   • horizontal scroll (the whole OPENBRAIN-4 class of bug)
 *   • a route that renders almost no text (blank-screen regressions)
 *
 * Runs against `vite preview` (the production build) so it exercises what
 * actually ships, not the dev server.
 *
 * Usage:
 *   npm run test:smoke
 *   node scripts/smoke.mjs --base http://localhost:4173
 *   node scripts/smoke.mjs --only retina,chapters   (route names, for a quick loop)
 *
 * Failure screenshots land in .smoke/ (git-ignored, uploaded by CI).
 */
import { chromium } from "@playwright/test";
import { mkdir, rm } from "node:fs/promises";
import { readFileSync } from "node:fs";
import path from "node:path";
import { checkOpenerToc } from "./check-opener-toc.mjs";

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? fallback : args[i + 1];
};

const BASE = flag("base", "http://localhost:4173").replace(/\/$/, "");
const OUT = path.resolve(flag("out", ".smoke"));
const ONLY = (flag("only", "") || "").split(",").filter(Boolean);

/*
 * Widths chosen to cover the breakpoint ladder: below md, the 768–1299 band
 * (where the figure pane is hidden), and above xl:1300 where the reader
 * switches to the pinned two-column layout.
 */
// 1024: the reader's two-column layout starts here (src/helper/readerLayout.js).
const WIDTHS = [390, 1024, 1280, 1440, 1920];

/*
 * minText guards against a route rendering its chrome but no content — the
 * failure mode when a data fetch breaks. Numbers are deliberately generous so
 * this fails on "blank", not on "shorter than I expected".
 *
 * `needsData` marks routes whose content comes from Supabase. Without
 * credentials the build still serves the SPA shell, but the chapter fetch
 * returns index.html and the route renders ~319 chars of chrome. That is a
 * missing secret, not a regression, so on an unconfigured runner those routes
 * drop their content assertion and keep the structural ones (no horizontal
 * scroll, no unexpected errors, HTTP < 400).
 *
 * Set VITE_SUPABASE_URL + VITE_SUPABASE_PUBLISHABLE_KEY in the CI environment
 * to turn the content checks back on — that is the stronger gate and worth
 * doing before user testing.
 */
function hasSupabaseCredentials() {
  if (
    process.env.VITE_SUPABASE_URL &&
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY
  ) {
    return true;
  }
  // Vite reads .env at build time, so the vars aren't in this process's env.
  // Check the file directly rather than reporting a local run as degraded.
  try {
    const env = readFileSync(path.resolve(".env"), "utf8");
    return (
      /^VITE_SUPABASE_URL=.+/m.test(env) &&
      /^VITE_SUPABASE_PUBLISHABLE_KEY=.+/m.test(env)
    );
  } catch {
    return false;
  }
}

const HAS_SUPABASE = hasSupabaseCredentials();

/* The Supabase URL and publishable key, from the environment or .env. */
function supabaseCredentials() {
  let url = process.env.VITE_SUPABASE_URL;
  let key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    try {
      const env = readFileSync(path.resolve(".env"), "utf8");
      url ||= env.match(/^VITE_SUPABASE_URL=(.+)$/m)?.[1]?.trim();
      key ||= env.match(/^VITE_SUPABASE_PUBLISHABLE_KEY=(.+)$/m)?.[1]?.trim();
    } catch {
      /* no .env */
    }
  }
  return url && key ? { url, key } : null;
}

/*
 * Data check (OPENBRAIN-76): every figure a published chapter uses must have
 * its artwork. A placeholder card is not an error the browser can see, so
 * History shipped with 26 of 29 figures blank and every check green.
 * Returns failure messages (empty when all figures have artwork).
 */
async function checkFigureArtwork() {
  const creds = supabaseCredentials();
  if (!creds) return [];
  const get = async (q) => {
    const res = await fetch(`${creds.url}/rest/v1/${q}`, {
      headers: { apikey: creds.key },
    });
    if (!res.ok) throw new Error(`${q.split("?")[0]}: HTTP ${res.status}`);
    return res.json();
  };
  const inList = (ids) => `(${ids.map((id) => `"${id}"`).join(",")})`;
  const modules = await get("modules?status=eq.published&select=id,slug");
  if (!modules.length) return [];
  const sections = await get(
    `sections?module_id=in.${inList(modules.map((m) => m.id))}&select=id,module_id`
  );
  const rows = sections.length
    ? await get(
        `paragraphs?section_id=in.${inList(sections.map((x) => x.id))}&animation_id=not.is.null&select=animation_id,section_id`
      )
    : [];
  const ids = [...new Set(rows.map((r) => r.animation_id))];
  if (!ids.length) return [];
  const media = await get(
    `animations?id=in.${inList(ids)}&select=id,animation_key,title,media_type,image_file_url,lottie_file_url,video_file_url,youtube_id,config`
  );
  const slugOf = new Map(
    sections.map((x) => [x.id, modules.find((m) => m.id === x.module_id)?.slug])
  );
  const chaptersFor = (id) =>
    [
      ...new Set(
        rows
          .filter((r) => r.animation_id === id)
          .map((r) => slugOf.get(r.section_id))
      ),
    ].join(", ");
  const blank = media.filter((m) => {
    const frames = Array.isArray(m.config?.images) ? m.config.images.length : 0;
    if (m.media_type === "image") return !m.image_file_url && !frames;
    if (m.media_type === "video") return !m.video_file_url;
    if (m.media_type === "youtube") return !m.youtube_id;
    return false; // lottie loads by key; widgets by config
  });
  return blank.map(
    (m) =>
      `figure "${m.title || m.animation_key}" (${m.animation_key}) in ${chaptersFor(m.id)} has no artwork — readers see a placeholder`
  );
}

/*
 * The chapter timeline docked at the bottom of every chapter (OPENBRAIN-128).
 * It renders with the chapter content, so it is a data assertion like
 * minText; its width is covered by the horizontal-scroll check.
 */
const TIMELINE = { selector: '[data-testid="chapter-timeline"]', min: 1 };
/*
 * The History hero (the head that opens, OPENBRAIN-171) must reach "ready"
 * in a real build: its still is HEAD-checked first, and a missing one
 * degrades to the chapter cover without a word in the console, so only
 * this attribute says the artwork is there.
 */
const HERO_READY = {
  selector: '.opener-hero[data-reactive-cover="ready"]',
  min: 1,
};
/*
 * The reader's "?" lives in the fixed top bar, at every width (Stuart,
 * 12 Nov: on the cover "it scrolls up and disappears", OPENBRAIN-189).
 * The 390px no-horizontal-scroll check holds it on the bar.
 */
const HELP = {
  selector: '.reader-top-bar [data-testid="reader-help-button"]',
  min: 1,
};
/*
 * The rest of the bar (OPENBRAIN-197, then Maura's bar, OPENBRAIN-78): the
 * chapter search, the book's mark as the button that opens the contents
 * drawer, and TOOLS, whose row holds the "?" above. All at every width;
 * the horizontal-scroll check holds them on the bar at 390px.
 */
const SEARCH = {
  selector: '.reader-top-bar [data-testid="reader-search"]',
  min: 1,
};
const LOGO = {
  selector:
    '.reader-top-bar button.reader-menu-btn [data-testid="book-logo"] svg',
  min: 1,
};
const TOOLS = {
  selector: '.reader-top-bar [data-testid="reader-tools-button"]',
  min: 1,
};
/*
 * Each author of a chapter with a face and a link to their lab
 * (OPENBRAIN-197). Both published chapters name two authors the book has
 * a site for.
 */
const AUTHOR_LINKS = {
  selector: 'a[data-testid="chapter-author"][target="_blank"]',
  min: 2,
};

/*
 * `widths` narrows the check for routes that are legitimately desktop-only.
 * /case-cabinet is an unlisted internal route — an interaction prototype —
 * with a fixed-pixel layout that overflows at phone width by design. It is
 * still checked on desktop, so a regression there is caught; it just doesn't
 * block on a mobile layout nobody has built yet. Student- and professor-facing routes are checked everywhere.
 *
 * `expectCount` is one { selector, min } or a list of them (data assertions:
 * skipped without credentials on `needsData` routes).
 *
 * `ignoreErrors` lists console errors that one route may log because of
 * production content, never code; IGNORED_ERRORS below is the global list.
 */
const ROUTES = [
  /*
   * The home page is the brain atlas (OPENBRAIN-158): it opens on a poster
   * and the stage must still reach "ready" at every width, as /brain does.
   */
  {
    path: "/",
    name: "home",
    minText: 50,
    expectCount: { selector: '.atlas__stage[data-status="ready"]', min: 1 },
  },
  {
    path: "/chapter/1/foundations-of-neuroscience",
    name: "foundations",
    minText: 2000,
    needsData: true,
    expectCount: [
      TIMELINE,
      HERO_READY,
      HELP,
      SEARCH,
      LOGO,
      TOOLS,
      AUTHOR_LINKS,
    ],
    /*
     * The first breakout box must paint from the viewport's left edge at
     * every two-column width (Stuart, 1 Oct: "the 'full screen' breakout
     * box doesn't cover about 1cm on the leftmost side of the screen",
     * OPENBRAIN-145): left = 0, as wide as the window, hit-testable at
     * x = 4. A data assertion like the Retina stage below.
     */
    expectStage: {
      selector: "[data-breakout-box]",
      minWidthRatio: 0.98,
      probeX: 4,
      minWidth: 1024,
    },
    /*
     * The opener's contents (OPENBRAIN-182; Anton, 11 Nov: "when opening
     * things the content is moving down and then cut off"). At every
     * two-column width, with each section pointed at in turn: the list is
     * not moved, its top stays where it was, and its last row ends inside
     * the block, clear of the timeline's dock; the block stays one screen
     * tall. And the list is section titles only (OPENBRAIN-193; Stuart, 14
     * Nov: "remove all the expand/contract subsections"): one link per
     * row, no chevron, nothing that says it expands, and no row's height
     * changes as another is pointed at. A data assertion: the list is the
     * chapter's.
     */
    expectContents: { selector: "#chapter-toc", minWidth: 1024 },
    /*
     * The breakout boxes read sideways (OPENBRAIN-163, 187): at least this
     * many tracks at every width, each the pinned track from 1024px and a
     * swipe track on a phone, whose pages fit the track exactly (the snap
     * points fall on every page) and which never pins. A data assertion:
     * the boxes are the chapter's.
     */
    expectRails: { min: 7 },
    /*
     * The papyrus tabs must not move the page (OPENBRAIN-188; Stuart, 12
     * Nov, iPhone: "it scrolls me back up to the very top of the page"). On
     * a phone each part is a different height, so a tab re-measures the
     * reader (ScrollTrigger.refresh, which scrolls to the top and back), and
     * with the tab focused `html:focus-within` made those scrolls smooth;
     * Safari then ran on to the top. Chromium retargets the second scroll
     * and never shows the jump, so besides scrollY staying put the step
     * fails on any window.scrollTo made while the document scrolls
     * smoothly. One-column widths only: in the pane the card has a fixed
     * height. A data assertion (the papyrus is chapter content).
     */
    expectSteadyTabs: { selector: ".pc", tab: '[role="tab"]', maxWidth: 1023 },
  },
  {
    path: "/chapter/2/the-retina",
    name: "retina",
    minText: 2000,
    needsData: true,
    // Authored section art selects the picture contents; without it the
    // title pins beside the numbered list. Exercise the rendered variant.
    expectStickyContents: true,
    expectContents: { selector: "#chapter-toc", minWidth: 1024 },
    /*
     * The three client-placed interactives (OPENBRAIN-21) must be in the
     * prose. Their anchors depend on chapter content, so this is a data
     * assertion and is skipped without credentials like minText.
     */
    expectCount: [
      { selector: "[data-widget-breakout]", min: 3 },
      TIMELINE,
      HELP,
      SEARCH,
      LOGO,
      TOOLS,
      AUTHOR_LINKS,
    ],
    /*
     * The scroll-trigger markers are dev chrome behind ?markers=1
     * (OPENBRAIN-31). Without the flag none may render — they were the
     * "dots in the middle of the page" readers saw. Structural, so it runs
     * with or without credentials.
     */
    expectAbsent: ".marker-start, .marker-end, .marker-center",
    /*
     * The legacy inline RetINaBox stage must be VISIBLE full-bleed, not just laid
     * out full-bleed: its DOM width was already the window's while the
     * prose column's overflow clip hid everything left of the divider
     * (OPENBRAIN-37). Desktop widths only, and a data assertion (the stage
     * exists only once the chapter content places it). OPENBRAIN-98 moves
     * it onto a rail: there it must fill its screen part and paint across
     * the viewport's left half, with no nested floating stage.
     */
    expectStage: {
      // The placement is Stuart's upload since OPENBRAIN-141; the Vue port
      // is its fallback until the upload is published.
      selector:
        '[data-widget-stage="upload:retina-retinabox"], [data-widget-stage="retinabox"]',
      minWidthRatio: 0.95,
      probeX: 300,
      minWidth: 1300,
    },
  },
  { path: "/chapters", name: "chapters", minText: 50 },
  // The widget kit page (OPENBRAIN-165): public, so every width.
  { path: "/widget-kit", name: "widget-kit", minText: 200 },
  /*
   * Funder deck (unlisted). A fixed 1920×1080 stage scaled to the window, so
   * it is checked at every width: no horizontal scroll at 390px and the
   * slides mounted (they stay in the DOM for print).
   *
   * /deck shows the deck a creator pinned in Dashboard → Decks (OPENBRAIN-129),
   * and falls back to the bundled October copy (9 slides) without Supabase or
   * before the decks migration is pushed. How many slides it has is
   * production data, so this asserts only that some rendered; the layout
   * check with a known count is /deck/templates below.
   *
   * Production content must not gate CI (spec decision 12). The slides never
   * request an address the site's CSP refuses (DeckImage, VideoSlide), but
   * an uploaded deck image can still be gone from Storage (deleted outside
   * the app, a hand-typed address): the browser logs its 4xx, the slide
   * shows its placeholder. That one error is exempt here, on /deck only;
   * /deck/templates stays strict.
   */
  {
    path: "/deck",
    name: "deck",
    minText: 20,
    expectCount: { selector: ".deck-stage__slide", min: 1 },
    ignoreErrors: [
      /status of 4\d\d.*@ https:\/\/[^/]+\.supabase\.co\/storage\/v1\/object\/public\/chapter-media\/decks\//,
    ],
  },
  /*
   * The slide templates are bundled and never touch the database, so this is
   * the deterministic deck check: all 15 template slides (the ten template
   * layouts) at every width, with or without credentials.
   */
  {
    path: "/deck/templates",
    name: "deck-templates",
    minText: 20,
    expectCount: { selector: ".deck-stage__slide", min: 15 },
  },
  {
    path: "/case-cabinet",
    name: "case-cabinet",
    minText: 50,
    widths: [1280, 1440, 1920],
  },
  // History widget 1, both versions (OPENBRAIN-44): the 3D one loads a GLB
  // and three SVG maps into WebGL, so errors there only show in a browser.
  {
    path: "/phrenology",
    name: "phrenology",
    minText: 30,
    widths: [1280, 1440, 1920],
  },
  {
    path: "/phrenology-3d",
    name: "phrenology-3d",
    minText: 30,
    widths: [1280, 1440, 1920],
  },
  /*
   * The brain atlas (OPENBRAIN-127) is the candidate home cover, so unlike
   * the other prototypes it is checked at every width, phones included: no
   * horizontal scroll, no console errors, and the stage must reach "ready"
   * (a missing model comes back as index.html with a 200, which the stage
   * reports only on the page, never in the console).
   */
  {
    path: "/brain",
    name: "brain",
    minText: 200,
    expectCount: { selector: '.atlas__stage[data-status="ready"]', min: 1 },
  },
  /*
   * Interactive widgets (OPENBRAIN-13/14). Every widget route in the catalog
   * gets a check: these are the pages shown to the authors, and ~15k lines of
   * them shipped with only /sdt guarded. The CSP bug that blocked Pyodide on
   * /direction-selectivity survived precisely because nothing loaded that
   * route in a browser — this list closes that gap.
   *
   * Desktop widths only, matching the other internal routes: the widgets are
   * built desktop-first and several (V1 camera, RetINaBox) have fixed-pixel
   * control panels that overflow at 390px by design.
   *
   * minText is deliberately low. Most of these are canvas/SVG-driven, so text
   * length measures "the chrome rendered", not "the science is right". The
   * error and overflow assertions are what actually gate these routes.
   */
  {
    path: "/sdt",
    name: "sdt-widget",
    minText: 50,
    widths: [1280, 1440, 1920],
  },
  {
    path: "/biased-competition",
    name: "widget-biased-competition",
    minText: 50,
    widths: [1280, 1440, 1920],
  },
  {
    path: "/contrast-response",
    name: "widget-contrast-response",
    minText: 50,
    widths: [1280, 1440, 1920],
  },
  {
    path: "/posner-cueing",
    name: "widget-posner-cueing",
    minText: 50,
    widths: [1280, 1440, 1920],
  },
  {
    // Unlike its siblings this port is built to fit a phone (OPENBRAIN-88),
    // so it is also held to the 390px no-horizontal-scroll check.
    path: "/psychometric-function",
    name: "widget-psychometric-function",
    minText: 50,
    widths: [390, 1280, 1440, 1920],
  },
  {
    path: "/feature-attention",
    name: "widget-feature-attention",
    minText: 50,
    widths: [1280, 1440, 1920],
  },
  {
    path: "/hillyard-erp",
    name: "widget-hillyard-erp",
    minText: 50,
    widths: [1280, 1440, 1920],
  },
  {
    path: "/color-vision",
    name: "widget-color-vision",
    minText: 50,
    widths: [1280, 1440, 1920],
  },
  {
    path: "/visual-pathway",
    name: "widget-visual-pathway",
    minText: 50,
    widths: [1280, 1440, 1920],
  },
  {
    /*
     * Pyodide loads from the jsDelivr CDN, so this route needs network and is
     * slower than the rest. It is also the canary for the CSP allowance in
     * index.html: if script-src stops permitting cdn.jsdelivr.net, the console
     * logs a CSP violation and this check fails — which is the point.
     */
    path: "/direction-selectivity",
    name: "widget-direction-selectivity",
    minText: 50,
    widths: [1280, 1440, 1920],
    slow: true,
  },
  {
    /*
     * Requests camera access. Headless Chromium denies it silently rather than
     * prompting, so this asserts the widget renders its chrome and fails
     * gracefully without a camera — not that the video pipeline works.
     */
    path: "/v1-camera",
    name: "widget-v1-camera",
    minText: 50,
    widths: [1280, 1440, 1920],
  },
  {
    path: "/retinabox",
    name: "widget-retinabox",
    minText: 50,
    widths: [1280, 1440, 1920],
  },
  {
    /*
     * The library itself. Renders the active widget's Vue port in a nested
     * iframe, so this also catches a catalog entry pointing at a dead route.
     */
    path: "/widgets",
    name: "widget-library",
    minText: 50,
    widths: [1280, 1440, 1920],
    slow: true,
  },
];

/* Noise that predates this harness and isn't what we're gating on. Keep this
   list short and justified — every entry is a bug someone chose not to fix. */
const IGNORED_ERRORS = [
  /favicon/i,
  // 404s are REAL failures again — the every-route font 404s were fixed by
  // pruning dead @font-face rules (OPENBRAIN-9 §5). The ONE remaining
  // exemption is the missing Lottie animation files (tracked in OPENBRAIN-9
  // §4b): the app-side lottieAssetOk guard probes them with HEAD and skips
  // the figure, but the browser still logs the probe's 404. Delete this line
  // when the assets ship.
  /404 \(Not Found\).*\/publicAssets\/animations\//i,
  // Third-party noise from the YouTube embed's own player script (mobile
  // inline figures render YT embeds): its permissions-policy probes are not
  // ours to fix.
  /Permissions policy violation.*youtube\.com/i,
  // The 404 on rpc/get_pinned_deck that /deck logged before the decks
  // migration was pushed is no longer ignored (OPENBRAIN-148): the function
  // is live, so a 404 there is a real failure.
];

const isRealError = (text) => !IGNORED_ERRORS.some((re) => re.test(text));

async function main() {
  await rm(OUT, { recursive: true, force: true });
  await mkdir(OUT, { recursive: true });

  if (!HAS_SUPABASE) {
    console.warn(
      "\n  ! No Supabase credentials — chapter CONTENT checks are skipped.\n" +
        "    Structural checks (scroll, errors, status) still run.\n" +
        "    Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY for the full gate.\n"
    );
  }

  const browser = await chromium.launch();
  const failures = [];
  let checks = 0;

  if (HAS_SUPABASE && !ONLY.length) {
    checks++;
    try {
      const blank = await checkFigureArtwork();
      failures.push(...blank);
      console.log(
        blank.length
          ? `  ✗ figures: ${blank.length} without artwork`
          : "  ✓ figures: every figure in a published chapter has artwork"
      );
    } catch (err) {
      failures.push(`figure artwork check failed: ${err.message}`);
    }
  }
  let skippedContent = 0;

  for (const route of ROUTES) {
    if (ONLY.length && !ONLY.includes(route.name)) continue;
    for (const width of route.widths || WIDTHS) {
      checks++;
      const label = `${route.name} @ ${width}`;
      const page = await browser.newPage({
        viewport: { width, height: 900 },
      });

      const errors = [];
      // This existing smoke lane is an anonymous public-reader audit, never
      // an integration-write test. Refuse unexpected auth/database writes
      // before transmission while keeping all content/layout assertions.
      await page.route("**/*", async (requestRoute) => {
        const request = requestRoute.request();
        const url = new URL(request.url());
        const isDataRequest =
          url.hostname.endsWith(".supabase.co") ||
          /^\/(?:rest|auth)\/v1\//.test(url.pathname);
        if (
          isDataRequest &&
          !["GET", "HEAD", "OPTIONS"].includes(request.method())
        ) {
          errors.push(
            `Read-only smoke blocked ${request.method()} ${url.pathname}`
          );
          await requestRoute.abort();
          return;
        }
        await requestRoute.continue();
      });
      page.on("pageerror", (e) => errors.push(e.message));
      page.on(
        "console",
        (m) =>
          m.type() === "error" &&
          // Include the source URL: network-error texts alone don't say WHAT
          // 404'd, and the ignore list below filters by path.
          errors.push(`${m.text()} @ ${m.location()?.url || ""}`)
      );

      try {
        /*
         * `slow` routes pull a large runtime over the network before they
         * finish rendering (Pyodide on /direction-selectivity; a nested widget
         * iframe on /widgets). They get a longer navigation budget and a
         * longer settle so a cold CDN reads as slow, not as broken.
         */
        const res = await page.goto(BASE + route.path, {
          waitUntil: "networkidle",
          timeout: route.slow ? 90_000 : 30_000,
        });
        if (res && res.status() >= 400) {
          failures.push(`${label}: HTTP ${res.status()}`);
        }
        // Let route transitions and entrance animations settle.
        await page.waitForTimeout(route.slow ? 20_000 : 2500);

        const stageCheck =
          route.expectStage && width >= (route.expectStage.minWidth || 0)
            ? route.expectStage
            : null;
        const expectCounts = [].concat(route.expectCount || []);
        const result = await page.evaluate(
          async ([countSelectors, absentSelector, stage]) => {
            const measureScrollX = () => {
              const before = window.scrollX;
              window.scrollTo(9999, window.scrollY);
              const max = window.scrollX;
              window.scrollTo(before, window.scrollY);
              return max;
            };
            let maxScrollX = measureScrollX();
            let stageResult = null;
            if (stage) {
              const el = document.querySelector(stage.selector);
              if (el) {
                // Bring the stage on screen so the lazy widget mounts, wait
                // for it (the placeholder must be gone), then hit-test a
                // point in its left half: with the clip bug elementFromPoint
                // returned <html> there. The horizontal-scroll measurement is
                // repeated with the real widget in the DOM.
                const rail = el.closest("[data-rail-scroller]");
                const part = el.closest("[data-rail-part]");
                if (rail && part) {
                  // Match the rail DOM contract used by railLandingY: a
                  // pinned part's viewport top is not its page landing.
                  const x = Math.max(
                    0,
                    Math.min(
                      Number(rail.dataset.railMax) ||
                        rail.scrollWidth - rail.clientWidth,
                      part.getBoundingClientRect().left -
                        rail.getBoundingClientRect().left +
                        rail.scrollLeft -
                        (parseFloat(getComputedStyle(rail).paddingLeft) || 0) -
                        (Number(rail.dataset.railVisualOffset) || 0)
                    )
                  );
                  const pause = rail.closest("[data-rail-pause]");
                  if (rail.dataset.railPinned === "1" && pause) {
                    scrollTo({
                      top:
                        pause.getBoundingClientRect().top +
                        scrollY -
                        Number(rail.dataset.railTop) +
                        // A track with rests says where each part lands
                        // (useExploreRail); otherwise a pixel for a pixel.
                        (part.dataset.railLanding !== undefined
                          ? Number(part.dataset.railLanding)
                          : Number(rail.dataset.railLead) + x),
                      behavior: "instant",
                    });
                  } else {
                    rail.scrollLeft = x;
                    rail.scrollIntoView({
                      block: "center",
                      behavior: "instant",
                    });
                  }
                  await new Promise((resolve) => setTimeout(resolve, 700));
                } else {
                  el.scrollIntoView({ block: "center", behavior: "instant" });
                }
                const started = Date.now();
                while (
                  el.querySelector(".wb-stage-placeholder") &&
                  Date.now() - started < 15000
                ) {
                  await new Promise((r) => setTimeout(r, 200));
                }
                maxScrollX = Math.max(maxScrollX, measureScrollX());
                const rect = el.getBoundingClientRect();
                const y = Math.min(
                  rect.top + rect.height / 2,
                  window.innerHeight / 2
                );
                const clientWidth = document.documentElement.clientWidth;
                // At the fixed probe the stage shell itself counts: with the
                // clip bug elementFromPoint returned <html> there, and the
                // widget's own centred card can start further in on wide
                // screens. A second probe at a quarter of the width must hit
                // a real widget descendant, so a painted-but-empty stage
                // cannot pass.
                const hit = document.elementFromPoint(stage.probeX, y);
                const hitControl = document.elementFromPoint(
                  Math.round(clientWidth * 0.25),
                  y
                );
                stageResult = {
                  found: true,
                  mounted: !el.querySelector(".wb-stage-placeholder"),
                  left: Math.round(rect.left),
                  width: Math.round(rect.width),
                  right: Math.round(rect.right),
                  clientWidth,
                  presentation: rail && part ? "rail" : "full-bleed",
                  contentWidth:
                    rail && part
                      ? Math.round(
                          (
                            el.closest(".rp-screen") || part
                          ).getBoundingClientRect().width
                        )
                      : clientWidth,
                  nestedFloatingStage: !!part?.querySelector(
                    ".fb-stage--floating"
                  ),
                  hitInside: !!hit && el.contains(hit),
                  hitWidget:
                    !!hitControl &&
                    hitControl !== el &&
                    el.contains(hitControl),
                };
              } else {
                stageResult = { found: false };
              }
            }
            /*
             * Wheel dead zones (OPENBRAIN-39): a scroll container — and
             * overflow:hidden makes one — with overscroll-behavior:none never
             * hands the wheel on to the page, even with nothing to scroll
             * itself. A global `* { overscroll-behavior: none }` froze the
             * reader over the opener hero and every figure. `contain` on a
             * real overlay scroller is fine; `none` below the root is not.
             */
            const isScroller = (v) =>
              v === "hidden" || v === "auto" || v === "scroll";
            const deadZones = [];
            for (const el of document.querySelectorAll("body *")) {
              const cs = getComputedStyle(el);
              if (cs.overscrollBehaviorY !== "none") continue;
              if (!isScroller(cs.overflowY) && !isScroller(cs.overflowX))
                continue;
              const r = el.getBoundingClientRect();
              if (r.width < 200 || r.height < 100) continue;
              deadZones.push(
                `${el.tagName.toLowerCase()}.${(el.getAttribute("class") || "").slice(0, 40)}`
              );
            }
            return {
              maxScrollX,
              deadZones,
              scrollable:
                document.documentElement.scrollHeight >
                window.innerHeight + 600,
              textLength: document.body.innerText.trim().length,
              counts: countSelectors.map(
                (selector) => document.querySelectorAll(selector).length
              ),
              absent: absentSelector
                ? document.querySelectorAll(absentSelector).length
                : null,
              stage: stageResult,
            };
          },
          [
            expectCounts.map(({ selector }) => selector),
            route.expectAbsent || null,
            stageCheck,
          ]
        );

        // 1px of slack absorbs sub-pixel rounding at fractional widths.
        if (result.maxScrollX > 1) {
          failures.push(
            `${label}: scrolls horizontally by ${result.maxScrollX}px`
          );
        }
        // Structural: no wheel dead zones, and a real wheel over the middle
        // of the first screen must move the page (OPENBRAIN-39). scrollTo()
        // always works, so only real input catches this.
        let wheelOk = result.deadZones.length === 0;
        if (!wheelOk) {
          failures.push(
            `${label}: ${result.deadZones.length} wheel dead zone(s) (overscroll-behavior: none on a scroll container), e.g. ${result.deadZones.slice(0, 3).join(", ")}`
          );
        }
        if (result.scrollable) {
          await page.evaluate(() => window.scrollTo(0, 0));
          await page.mouse.move(Math.round(width / 2), 450);
          await page.mouse.wheel(0, 600);
          await page.waitForTimeout(600);
          const wheeledTo = await page.evaluate(() => window.scrollY);
          if (wheeledTo < 1) {
            wheelOk = false;
            failures.push(
              `${label}: a mouse wheel at the top of the page did not scroll it`
            );
          }
        }
        // Inline figures must paint inside themselves (OPENBRAIN-68): their
        // label layers are position: fixed for the desktop pane, and below
        // xl they escaped to the top of the viewport, over the opener. At the
        // top of the page, nothing from a figure that starts below the first
        // screen may be visible in it.
        if (!route.needsData || HAS_SUPABASE) {
          const escaped = await page.evaluate(() => {
            window.scrollTo(0, 0);
            const vh = window.innerHeight;
            let n = 0;
            for (const fig of document.querySelectorAll("figure.illu-inline")) {
              if (fig.getBoundingClientRect().top < vh) continue;
              for (const el of fig.querySelectorAll("*")) {
                const r = el.getBoundingClientRect();
                if (r.width && r.height && r.bottom > 0 && r.top < vh) {
                  const cs = getComputedStyle(el);
                  if (cs.visibility !== "hidden" && cs.opacity !== "0") {
                    n++;
                    break;
                  }
                }
              }
            }
            return n;
          });
          if (escaped > 0) {
            failures.push(
              `${label}: ${escaped} inline figure(s) paint outside themselves, over the top of the page`
            );
          }
        }
        // Structural: things that must never be in the DOM (dev-only chrome).
        if (route.expectAbsent && result.absent > 0) {
          failures.push(
            `${label}: found ${result.absent} × ${route.expectAbsent}, expected none`
          );
        }
        const checkContent = !route.needsData || HAS_SUPABASE;
        if (!checkContent) skippedContent++;
        if (checkContent && result.textLength < route.minText) {
          failures.push(
            `${label}: rendered ${result.textLength} chars, expected >= ${route.minText}`
          );
        }
        let countOk = true;
        if (checkContent) {
          expectCounts.forEach(({ selector, min }, i) => {
            if (result.counts[i] >= min) return;
            countOk = false;
            failures.push(
              `${label}: found ${result.counts[i]} × ${selector}, expected >= ${min}`
            );
          });
        }
        // Inline stage visibility (OPENBRAIN-37): full content width, at
        // x = 0, and hit-testable well left of the prose divider.
        let stageOk = true;
        if (checkContent && stageCheck && result.stage) {
          const st = result.stage;
          if (!st.found) {
            stageOk = false;
            failures.push(`${label}: ${stageCheck.selector} not in the DOM`);
          } else {
            const onRail = st.presentation === "rail";
            const wideEnough =
              st.width >= stageCheck.minWidthRatio * st.contentWidth &&
              (!onRail || st.contentWidth >= st.clientWidth * 0.85);
            const positionOk = onRail
              ? st.left >= -1 &&
                st.left < st.clientWidth * 0.25 &&
                st.right <= st.clientWidth + 1 &&
                !st.nestedFloatingStage
              : st.left <= 1;
            if (
              !wideEnough ||
              !positionOk ||
              !st.hitInside ||
              !st.hitWidget ||
              !st.mounted
            ) {
              stageOk = false;
              failures.push(
                `${label}: ${st.presentation} stage mounted=${st.mounted} left=${st.left} width=${st.width}/${st.contentWidth} viewport=${st.clientWidth} hit-inside=${st.hitInside} hit-widget=${st.hitWidget}`
              );
            }
          }
        }

        // The opener's contents fit their screen, and nothing in them
        // opens (OPENBRAIN-182, 193). Sections are pointed at by keyboard
        // focus, which needs no pointer.
        let contentsOk = true;
        const artContents = await page.locator("#chapter-toc.otoc").count();
        if (checkContent && route.expectStickyContents && !artContents) {
          const problems = await checkOpenerToc(page);
          if (problems.length) {
            contentsOk = false;
            problems.forEach((p) => failures.push(`${label}: contents: ${p}`));
          }
        }
        if (
          checkContent &&
          route.expectContents &&
          (!route.expectStickyContents || artContents) &&
          width >= (route.expectContents.minWidth || 0)
        ) {
          const problems = await page.evaluate(async (selector) => {
            const block = document.querySelector(selector);
            const list = block?.querySelector(".otoc__sections");
            const rows = [...(block?.querySelectorAll(".otoc__row") || [])];
            if (!list || rows.length < 2)
              return [`${selector}: no contents list`];
            const wait = (ms) => new Promise((r) => setTimeout(r, ms));
            const dock =
              parseFloat(
                getComputedStyle(document.documentElement).getPropertyValue(
                  "--reader-timeline-h"
                )
              ) || 0;
            const found = [];
            // Titles only: a link per section, and nothing to expand.
            const links = block.querySelectorAll("nav a").length;
            if (links !== rows.length)
              found.push(`${links} links in the list, ${rows.length} sections`);
            const expanders = block.querySelectorAll(
              "nav svg, nav [aria-expanded], nav [aria-controls], nav button"
            ).length;
            if (expanders)
              found.push(`${expanders} chevron(s) or expanding row(s)`);
            const tall = () =>
              rows.map((r) => Math.round(r.parentElement.offsetHeight)).join();
            const heights = tall();
            let top = null;
            for (const [i, row] of rows.entries()) {
              row.focus({ preventScroll: true });
              await wait(300); // the picture's fade is under way
              const box = block.getBoundingClientRect();
              const foot = Math.round(box.height - dock);
              const at = (el) =>
                Math.round(el.getBoundingClientRect().bottom - box.top);
              const listTop = Math.round(
                list.getBoundingClientRect().top - box.top
              );
              if (top === null) top = listTop;
              const say = (what) => found.push(`section ${i} active: ${what}`);
              if (!row.parentElement.classList.contains("is-active"))
                say("its row is not the active one");
              if (tall() !== heights)
                say(`the rows' heights changed from ${heights} to ${tall()}`);
              if (getComputedStyle(list).transform !== "none")
                say("the list is transformed");
              if (listTop !== top)
                say(`the list's top moved from ${top} to ${listTop}`);
              if (Math.round(box.height) !== window.innerHeight)
                say(
                  `the block is ${Math.round(box.height)} tall, the screen ${window.innerHeight}`
                );
              if (at(rows[rows.length - 1]) > foot)
                say(
                  `the last row ends at ${at(rows[rows.length - 1])}, past ${foot}`
                );
            }
            document.activeElement?.blur?.();
            return found;
          }, route.expectContents.selector);
          if (problems.length) {
            contentsOk = false;
            problems
              .slice(0, 4)
              .forEach((p) => failures.push(`${label}: contents: ${p}`));
          }
        }

        // Boxes read sideways (OPENBRAIN-187): the mode the width calls for.
        let railsOk = true;
        if (checkContent && route.expectRails) {
          const rails = await page.evaluate(() =>
            [...document.querySelectorAll("[data-rail-scroller]")].map((t) => ({
              slug: t.closest("[data-section-slug]")?.dataset.sectionSlug,
              mode: t.getAttribute("data-rail-mode"),
              pinned: t.getAttribute("data-rail-pinned"),
              client: t.clientWidth,
              max: t.scrollWidth - t.clientWidth,
            }))
          );
          const want = width >= 1024 ? "track" : "swipe";
          const problems = [];
          if (rails.length < route.expectRails.min)
            problems.push(
              `${rails.length} sideways box(es), expected >= ${route.expectRails.min}`
            );
          for (const r of rails) {
            if (r.mode !== want)
              problems.push(`${r.slug} is a ${r.mode} track, expected ${want}`);
            if (want === "swipe" && r.pinned === "1")
              problems.push(`${r.slug} pins on a phone`);
            // Whole pages: the travel is a multiple of the track's width
            // (the columns are fitted half a pixel over).
            if (want === "swipe" && r.client > 0) {
              const rest = r.max % r.client;
              if (rest > 2 && r.client - rest > 2)
                problems.push(
                  `${r.slug} travels ${r.max}px on a ${r.client}px track: not whole pages`
                );
            }
          }
          // The pictures on a track: one bottom row per plate, with the
          // expand and folded legend/credit controls (OPENBRAIN-88). No
          // gallery for a set of two or three; images stay inside the
          // track, and phone text never ends on a page of one stray line.
          problems.push(
            ...(await page.evaluate(() => {
              const out = [];
              for (const track of document.querySelectorAll(
                "[data-rail-scroller]"
              )) {
                const slug = track.closest("[data-section-slug]")?.dataset
                  .sectionSlug;
                const box = track.getBoundingClientRect();
                for (const btn of track.querySelectorAll(".fig-legend-btn")) {
                  if (!btn.getClientRects().length) continue;
                  const bar = btn.closest(".fig-toolbar");
                  const art = btn
                    .closest(".fig-shell")
                    ?.querySelector(".fig-area");
                  if (
                    !bar ||
                    !art ||
                    bar.getBoundingClientRect().top <
                      art.getBoundingClientRect().bottom - 1
                  )
                    out.push(
                      `${slug} has a gallery legend outside its bottom row`
                    );
                }
                for (const plate of track.querySelectorAll(
                  "[data-rail-plate]"
                )) {
                  if (!plate.getClientRects().length) continue;
                  const bar = plate.querySelector("[data-rail-figure-bar]");
                  const art = plate.querySelector(".rf-frame");
                  // A phone's plate is the whole page; its caption and legend
                  // live in the box's bottom bar (OPENBRAIN-210), so only the
                  // press-to-open button is asked for there.
                  if (track.dataset.railMode === "swipe") {
                    if (!art?.querySelector("button.rf-zoom"))
                      out.push(`${slug} has a plate that cannot be opened`);
                    continue;
                  }
                  // The picture is pressed to open it full screen
                  // (OPENBRAIN-82): its button lies over the frame.
                  // On the pinned track the row is a toolbar over the
                  // picture's foot (OPENBRAIN-211); on a swipe page it is
                  // still the row under it.
                  const over = track.dataset.railMode !== "swipe";
                  const barBox = bar?.getBoundingClientRect();
                  const artBox = art?.getBoundingClientRect();
                  if (
                    !bar ||
                    !art?.querySelector("button.rf-zoom") ||
                    (over
                      ? Math.abs(barBox.bottom - artBox.bottom) > 1 ||
                        barBox.top < artBox.top - 1
                      : barBox.top < artBox.bottom - 1)
                  )
                    out.push(
                      `${slug} has a plate without its bottom control row`
                    );
                }
                // A late font or credit disclosure can grow the footer
                // between fits. The picture must give up height immediately.
                for (const plate of track.querySelectorAll(
                  "[data-rail-plate]"
                )) {
                  const bar = plate.querySelector("[data-rail-figure-bar]");
                  const img = plate.querySelector("img");
                  if (!bar || !img || !plate.getClientRects().length) continue;
                  const saved = bar.style.paddingBottom;
                  bar.style.paddingBottom = "40px";
                  const r = img.getBoundingClientRect();
                  if (
                    r.height &&
                    (r.top < box.top - 1 || r.bottom > box.bottom + 1)
                  )
                    out.push(
                      `${slug}: a late footer pushes its image outside the track`
                    );
                  bar.style.paddingBottom = saved;
                }
                for (const gallery of track.querySelectorAll(
                  ".figimg--gallery"
                )) {
                  const n =
                    gallery.querySelectorAll(".figimg-thumbnail").length;
                  if (n > 0 && n <= 3)
                    out.push(`${slug} shows a gallery for ${n} images`);
                }
                for (const img of track.querySelectorAll(
                  "[data-rail-plate] img"
                )) {
                  const r = img.getBoundingClientRect();
                  if (!r.height) continue;
                  if (r.top < box.top - 1 || r.bottom > box.bottom + 1)
                    out.push(
                      `${slug}: an image is ${Math.round(r.height)}px tall, outside its ${Math.round(box.height)}px track`
                    );
                }
                if (track.getAttribute("data-rail-mode") !== "swipe") continue;
                for (const text of track.querySelectorAll(
                  "[data-rail-columns]"
                )) {
                  const top = text.getBoundingClientRect().top;
                  const line =
                    parseFloat(getComputedStyle(text).lineHeight) || 24;
                  const pages = new Map();
                  for (const node of text.querySelectorAll("*"))
                    for (const r of node.getClientRects()) {
                      if (!r.width || !r.height) continue;
                      // The page a fragment starts on: floor, not round, or a
                      // footnote mark in the right half of the last page is
                      // read as a page of its own (OPENBRAIN-74).
                      const page = Math.floor(
                        (r.left - box.left + 1) / (box.width || 1)
                      );
                      pages.set(
                        page,
                        Math.max(pages.get(page) || 0, r.bottom - top)
                      );
                    }
                  if (pages.size < 2) continue;
                  const last = pages.get(Math.max(...pages.keys()));
                  if (last < line * 1.5)
                    out.push(
                      `${slug}: a part ends on a page of ${Math.round(last)}px of text`
                    );
                }
              }
              return out;
            }))
          );
          if (problems.length) {
            railsOk = false;
            problems
              .slice(0, 4)
              .forEach((p) => failures.push(`${label}: rails: ${p}`));
          }
        }

        // A tab that resizes a figure must not move the page (OPENBRAIN-188).
        let tabsOk = true;
        const steady = route.expectSteadyTabs;
        if (checkContent && steady && width <= steady.maxWidth) {
          const problems = [];
          const figure = page
            .locator(steady.selector)
            .filter({ visible: true });
          if (!(await figure.count())) {
            problems.push(`no visible ${steady.selector}`);
          } else {
            const fig = figure.first();
            // Twice: figures above it may still grow as it comes into view.
            for (let k = 0; k < 2; k++) {
              const y = await fig.evaluate(
                (el) => el.getBoundingClientRect().top + window.scrollY - 120
              );
              await page.evaluate(
                (y) => window.scrollTo({ top: y, behavior: "instant" }),
                y
              );
              await page.waitForTimeout(1500);
            }
            await page.evaluate(() => {
              const own = window.scrollTo;
              window.__smokeScrolls = [];
              window.__smokeScrollTo = own;
              window.scrollTo = function (...args) {
                window.__smokeScrolls.push(
                  getComputedStyle(document.documentElement).scrollBehavior
                );
                return own.apply(this, args);
              };
            });
            const tabs = fig.locator(steady.tab);
            const n = await tabs.count();
            for (let i = 1; i <= n; i++) {
              const from = await page.evaluate(() =>
                Math.round(window.scrollY)
              );
              await tabs.nth(i % n).click();
              await page.waitForTimeout(700);
              const to = await page.evaluate(() => Math.round(window.scrollY));
              if (Math.abs(to - from) > 2)
                problems.push(
                  `tab ${i % n} moved the page from ${from} to ${to}`
                );
            }
            const smooth = await page.evaluate(() => {
              window.scrollTo = window.__smokeScrollTo;
              return window.__smokeScrolls.filter((b) => b === "smooth").length;
            });
            if (smooth)
              problems.push(
                `${smooth} scroll(s) during the tabs ran with scroll-behavior: smooth`
              );
          }
          if (problems.length) {
            tabsOk = false;
            problems
              .slice(0, 4)
              .forEach((p) =>
                failures.push(`${label}: ${steady.selector} tabs: ${p}`)
              );
          }
        }

        // Without credentials the chapter fetch gets index.html back and throws
        // a JSON parse error. Expected on an unconfigured runner; still a real
        // failure anywhere the keys exist.
        const real = errors
          .filter(isRealError)
          .filter((e) => !(route.ignoreErrors || []).some((re) => re.test(e)))
          .filter(
            (e) =>
              checkContent ||
              !/Error fetching chapter|is not valid JSON/i.test(e)
          );
        if (real.length) {
          failures.push(`${label}: ${real.length} console/page error(s)`);
          real
            .slice(0, 3)
            .forEach((e) => failures.push(`    ${e.slice(0, 160)}`));
        }

        const absentOk = !route.expectAbsent || result.absent === 0;
        const ok =
          result.maxScrollX <= 1 &&
          (!checkContent || result.textLength >= route.minText) &&
          countOk &&
          absentOk &&
          stageOk &&
          contentsOk &&
          railsOk &&
          tabsOk &&
          wheelOk &&
          !real.length;
        if (!ok) {
          await page.screenshot({
            path: path.join(OUT, `${route.name}-${width}.png`),
            fullPage: false,
          });
        }
        console.log(
          `  ${ok ? "✓" : "✗"} ${label.padEnd(28)} ` +
            `scrollX=${result.maxScrollX} text=${result.textLength}`
        );
      } catch (err) {
        failures.push(`${label}: ${err.message.split("\n")[0]}`);
        console.log(`  ✗ ${label.padEnd(28)} ${err.message.split("\n")[0]}`);
      } finally {
        await page.close();
      }
    }
  }

  await browser.close();

  console.log(`\n${checks} checks across ${ROUTES.length} routes.`);
  if (skippedContent) {
    console.warn(
      `  ! ${skippedContent} content assertion(s) skipped — no Supabase credentials.`
    );
  }
  if (failures.length) {
    console.error(`\n${failures.length} failure(s):`);
    failures.forEach((f) => console.error(`  ${f}`));
    console.error(`\nScreenshots in ${OUT}/`);
    process.exit(1);
  }
  console.log("All smoke checks passed.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
