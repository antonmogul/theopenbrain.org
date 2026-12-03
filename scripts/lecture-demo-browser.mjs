// The lecture flow in a browser (OPENBRAIN-65), end to end, with proof
// screenshots: a professor opens Lectures in their dashboard, builds a deck
// from the Retina, publishes it and makes two dated links (next week, then
// today); today's lecture locks the deck, which reopens read-only with
// Duplicate. A student takes notes on the slides, and the notes turn up in
// the chapter beside the paragraphs the slides came from.
//
//   npm run build && npx vite preview --port 4265 &
//   node scripts/lecture-demo-browser.mjs http://localhost:4265 [out dir]
//
// What is real and what is not:
//   real    the app, and the chapter content, read from the Supabase project
//           in .env with anonymous GETs (the publishable key, as any visitor)
//   mocked  the two people (a professor and a student: fake sessions,
//           profiles answered here) and everything they own: the decks,
//           lecture_sessions, lecture_notes, the lecture functions and the
//           lock. 20261203650000_lecture_sessions.sql and
//           20261203650100_decks_professors_and_lock.sql are not pushed when
//           this runs, so those answers come from an in-memory copy of their
//           rules; the SQL itself is tested in
//           src/__tests__/lectureSessions.sql.test.js. The professor's other
//           dashboard requests (courses, stats) are answered empty.
// No request with a fake session, and no write of any kind, leaves the
// machine: anything but an anonymous GET is answered here or refused.
import { chromium, devices } from "@playwright/test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { randomBytes, randomUUID } from "node:crypto";
import assert from "node:assert/strict";

const base = process.argv[2] || "http://localhost:4265";
const out =
  process.argv[3] ||
  "/Volumes/Brain/artifacts/feedback-2026-12-03/OPENBRAIN-65";
await mkdir(out, { recursive: true });

const env = await readFile(".env", "utf8");
const ref = env.match(/VITE_SUPABASE_URL=.*https:\/\/([^.\s]+)/)[1];

const TEACHER = { id: randomUUID(), email: "teacher@example.invalid" };
const STUDENT = { id: randomUUID(), email: "student@example.invalid" };
const ROLES = { [TEACHER.id]: "professor", [STUDENT.id]: "student" };

// Dates as the teacher's browser sees them: today, and a week from now.
const iso = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const TODAY = iso(new Date());
const NEXT_WEEK = iso(new Date(Date.now() + 7 * 86400000));
const label = (day) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
// The book's content: read from the real project as any visitor would.
const CONTENT =
  /^(modules|sections|paragraphs|animations|animation_\w+|references|content_versions|widget_uploads)$/;

// ── the in-memory database ──────────────────────────────────────────────
const now = () => new Date().toISOString();
const deck = {
  id: randomUUID(),
  slug: "retina-week-3",
  title: "Retina, week 3",
  kind: "talk",
  status: "draft",
  schema_version: 1,
  slides: [
    {
      id: "s-title",
      label: "Title",
      layout: "section",
      props: {
        eyebrow: "NEUR 310 · Week 3",
        title: "The retina",
        lead: "From photons to spikes: what the eye tells the brain.",
      },
    },
  ],
  published_slides: null,
  published_title: null,
  published_version: null,
  published_at: null,
  version: 1,
  pinned: false,
  share_token: null,
  created_by: TEACHER.id,
  created_at: now(),
  updated_at: now(),
};
const decks = [deck];
const sessions = [];
const notes = [];
const refused = [];

const publicSlides = (slides, keepNotes) =>
  (slides || [])
    .filter((s) => s.hidden !== true)
    .map((s) => {
      if (keepNotes) return s;
      const rest = { ...s };
      delete rest.notes;
      return rest;
    });
const rowOf = (d) => ({ ...d, slide_count: d.slides.length });
// The lock: the day of the deck's first lecture that has been held.
const taughtOn = (id) =>
  sessions
    .filter((s) => s.deck_id === id && s.held_on <= TODAY)
    .map((s) => s.held_on)
    .sort()[0] || null;
const lockedError = (route, id) =>
  error(route, 400, {
    code: "P0001",
    message: "deck_locked",
    details: `Taught on ${taughtOn(id)}.`,
    hint: "Duplicate the deck to make changes.",
  });
const pick = (row, select) => {
  if (!select || select === "*") return row;
  return Object.fromEntries(
    select
      .split(",")
      .map((c) => c.split(":").pop().split("->")[0])
      .filter((c) => c in row)
      .map((c) => [c, row[c]])
  );
};
const error = (route, status, body) =>
  route.fulfill({ status, json: body, contentType: "application/json" });

function rest(route, url, req, user) {
  const name = url.pathname.replace("/rest/v1/", "");
  const q = url.searchParams;
  const method = req.method();
  const body = method === "GET" ? null : req.postDataJSON?.() || {};
  const uid = user?.id || null;
  const role = ROLES[uid];
  // Decks are a creator's, or the professor's who made them.
  const mine = (d) =>
    role === "creator" || (role === "professor" && d.created_by === uid);
  const eq = (key) => (q.get(key) || "").replace(/^eq\./, "") || null;

  if (name === "profiles")
    return route.fulfill({
      json: uid
        ? [
            {
              id: uid,
              role,
              full_name:
                role === "professor" ? "Professor (demo)" : "Student (demo)",
              email: user.email,
            },
          ]
        : [],
    });

  if (name === "decks") {
    const hit = decks.filter(
      (d) =>
        mine(d) &&
        (!eq("id") || d.id === eq("id")) &&
        (!eq("slug") || d.slug === eq("slug"))
    );
    if (method === "GET")
      return route.fulfill({
        json: hit.map((d) => {
          const row = pick(rowOf(d), q.get("select"));
          if ((q.get("select") || "").includes("first_slide:"))
            row.first_slide = d.slides[0] ?? null;
          return row;
        }),
      });
    if (method === "POST") {
      if (!["creator", "professor"].includes(role))
        return error(route, 403, { code: "42501" });
      if (decks.some((d) => d.slug === body.slug))
        return error(route, 409, { code: "23505" });
      const row = {
        ...deck,
        id: randomUUID(),
        status: "draft",
        published_slides: null,
        published_title: null,
        published_version: null,
        published_at: null,
        version: 1,
        share_token: randomBytes(16).toString("hex"),
        created_by: uid,
        created_at: now(),
        updated_at: now(),
        ...body,
      };
      decks.unshift(row);
      return route.fulfill({
        status: 201,
        json: [pick(rowOf(row), q.get("select"))],
      });
    }
    if (method === "PATCH") {
      const d = hit[0];
      if (!d) return route.fulfill({ json: [] });
      const content = ["slides", "title", "version"].some(
        (k) => k in body && JSON.stringify(body[k]) !== JSON.stringify(d[k])
      );
      if (content && taughtOn(d.id)) return lockedError(route, d.id);
      if (q.has("version") && Number(eq("version")) !== d.version)
        return route.fulfill({ json: [] });
      Object.assign(d, body, { updated_at: now() });
      return route.fulfill({ json: [pick(rowOf(d), q.get("select"))] });
    }
    if (method === "DELETE") {
      const d = hit[0];
      if (d && taughtOn(d.id)) return lockedError(route, d.id);
      if (d) decks.splice(decks.indexOf(d), 1);
      return route.fulfill({
        json: d ? [pick(rowOf(d), q.get("select"))] : [],
      });
    }
  }

  if (name === "rpc/deck_taught_on") {
    const d = decks.find((x) => x.id === q.get("p_deck_id"));
    return route.fulfill({ json: d && mine(d) ? taughtOn(d.id) : null });
  }

  if (name === "rpc/publish_deck") {
    const d = decks.find((x) => x.id === body.p_id);
    if (!d || !mine(d)) return error(route, 403, { code: "42501" });
    if (taughtOn(d.id)) return lockedError(route, d.id);
    if (body.p_version !== d.version)
      return error(route, 400, { code: "P0001", message: "deck_conflict" });
    Object.assign(d, {
      status: "published",
      published_slides: structuredClone(d.slides),
      published_title: d.title,
      published_version: d.version,
      published_at: now(),
      share_token: d.share_token || randomBytes(16).toString("hex"),
    });
    return route.fulfill({ json: pick(rowOf(d), "*") });
  }

  if (name === "lecture_sessions") {
    const id = eq("id");
    const owned = (s2) => mine(decks.find((d) => d.id === s2.deck_id) || {});
    if (method === "DELETE") {
      const i = sessions.findIndex((s2) => s2.id === id && owned(s2));
      // A held lecture is permanent (trigger lecture_sessions_guard).
      if (i >= 0 && sessions[i].held_on <= TODAY)
        return error(route, 400, {
          code: "P0001",
          message: "lecture_held",
          details: `Held on ${sessions[i].held_on}.`,
          hint: "A held lecture can't be deleted or moved: students' notes belong to it.",
        });
      const gone = i >= 0 ? sessions.splice(i, 1) : [];
      for (let n = notes.length - 1; n >= 0; n -= 1)
        if (notes[n].session_id === id) notes.splice(n, 1);
      return route.fulfill({ json: gone });
    }
    return route.fulfill({
      json: sessions
        .filter((s2) => owned(s2) && s2.deck_id === eq("deck_id"))
        .sort((x, y) => y.held_on.localeCompare(x.held_on))
        .map((s2) => pick(s2, q.get("select"))),
    });
  }

  if (name === "rpc/create_lecture_session") {
    const d = decks.find((x) => x.id === body.p_deck_id);
    if (!d || !mine(d)) return error(route, 403, { code: "42501" });
    if (d.status !== "published" || !d.published_slides)
      return error(route, 400, {
        code: "P0001",
        message: "deck_not_published",
      });
    const row = {
      id: randomUUID(),
      deck_id: d.id,
      title: String(body.p_title || "").trim() || d.published_title,
      held_on: body.p_held_on || TODAY,
      share_token: randomBytes(16).toString("hex"),
      created_by: uid,
      created_at: now(),
    };
    sessions.push(row);
    return route.fulfill({ json: row });
  }

  // A session and its deck's published slides, as get_lecture() joins them.
  const lectureOf = (token) => {
    const session = sessions.find((s2) => s2.share_token === token);
    const d = decks.find((x) => x.id === session?.deck_id);
    const open =
      d?.published_slides &&
      (d.status === "published" || session.held_on <= TODAY);
    return open ? { session, d } : null;
  };

  if (name === "rpc/get_lecture") {
    const found = lectureOf(q.get("p_token"));
    if (!found) return route.fulfill({ json: null });
    const { session, d } = found;
    return route.fulfill({
      json: {
        id: session.id,
        title: session.title,
        held_on: session.held_on,
        deck_title: d.published_title,
        slides: publicSlides(d.published_slides, mine(d)),
        notes: notes
          .filter((n) => n.user_id === uid && n.session_id === session.id)
          .map(({ slide_id, content, updated_at }) => ({
            slide_id,
            content,
            updated_at,
          })),
      },
    });
  }

  if (name === "rpc/save_lecture_note") {
    if (!uid)
      return error(route, 403, {
        code: "42501",
        message: "Sign in to take notes",
      });
    const found = lectureOf(body.p_token);
    if (!found)
      return error(route, 400, { code: "P0001", message: "lecture_not_found" });
    const { session, d } = found;
    const slides = publicSlides(d.published_slides, true);
    const slide = slides.find((s) => s.id === body.p_slide_id);
    if (!slide)
      return error(route, 400, { code: "P0001", message: "slide_not_found" });
    const i = notes.findIndex(
      (n) =>
        n.user_id === uid &&
        n.session_id === session.id &&
        n.slide_id === slide.id
    );
    const text = String(body.p_content || "");
    if (text.trim() === "") {
      if (i >= 0) notes.splice(i, 1);
      return route.fulfill({ json: null });
    }
    const row = {
      id: i >= 0 ? notes[i].id : randomUUID(),
      user_id: uid,
      session_id: session.id,
      slide_id: slide.id,
      slide_label: slide.label || "",
      slide_number: slides.indexOf(slide) + 1,
      content: text,
      module_slug: slide.source?.moduleSlug || null,
      section_slug: slide.source?.sectionSlug || null,
      paragraph_id: slide.source?.paragraphId || null,
      updated_at: now(),
    };
    if (i >= 0) notes[i] = row;
    else notes.push(row);
    return route.fulfill({ json: row });
  }

  if (name === "rpc/my_lecture_notes") {
    if (!uid) return error(route, 403, { code: "42501" });
    const slug = q.get("p_module_slug");
    return route.fulfill({
      json: notes
        .filter((n) => n.user_id === uid && (!slug || n.module_slug === slug))
        .map((n) => {
          const session = sessions.find((s) => s.id === n.session_id);
          return {
            ...n,
            lecture_title: session.title,
            held_on: session.held_on,
            share_token: session.share_token,
          };
        })
        .sort((a, b) => a.held_on.localeCompare(b.held_on)),
    });
  }

  // The professor's dashboard asks for courses, students and statistics:
  // nothing of the book's, so answered empty here and never sent on.
  if (role === "professor" && !CONTENT.test(name))
    return route.fulfill({ json: [] });

  // Everything else: the book's own content, read as any visitor would.
  if (method === "GET") {
    const headers = { ...req.headers() };
    headers.authorization = `Bearer ${headers.apikey}`;
    return route.continue({ headers });
  }
  // A write this script has no answer for never leaves the machine.
  refused.push(`${method} ${name}`);
  return route.fulfill({ json: [] });
}

async function person(browser, options, user) {
  const context = await browser.newContext(options);
  if (user)
    await context.addInitScript(
      ({ ref, user }) => {
        // A sandboxed widget frame has no storage: nothing to set there.
        try {
          localStorage.setItem(
            `sb-${ref}-auth-token`,
            JSON.stringify({
              access_token: "lecture-demo-only",
              expires_at: Math.floor(Date.now() / 1000) + 3600,
              user,
            })
          );
        } catch {
          /* a frame without storage */
        }
      },
      { ref, user }
    );
  await context.addInitScript(() => {
    try {
      localStorage.setItem("ob.motionNotice", "1");
      localStorage.setItem("ob.reduceMotion", "1");
    } catch {
      /* a frame without storage */
    }
  });
  const errors = [];
  await context.route("**/*", (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.pathname.startsWith("/rest/v1/"))
      return rest(route, url, req, user);
    if (url.pathname.startsWith("/auth/v1/"))
      return route.fulfill({ json: {} });
    if (!["GET", "HEAD"].includes(req.method())) {
      refused.push(`${req.method()} ${url.origin}${url.pathname}`);
      return route.abort();
    }
    return route.continue();
  });
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(e.stack || e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  return { context, page, errors };
}

const shot = (page, name) =>
  page.screenshot({
    path: `${out}/${name}.png`,
    animations: "disabled",
    caret: "initial",
  });
const noSideScroll = async (page, what) => {
  const over = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth
  );
  assert(over <= 1, `${what}: the page scrolls sideways by ${over}px`);
};

const SIZES = [
  ["1440", { viewport: { width: 1440, height: 900 } }],
  [
    "390",
    {
      ...devices["iPhone 13"],
      viewport: { width: 390, height: 844 },
    },
  ],
];
const NOTE_A = "Rods saturate in daylight, so day vision is all cones.";
const NOTE_B = "Asked in class: why is the fovea rod-free? Check Fig. 4.";
const NOTE_SECOND =
  "Second time round: the convergence ratio is the point, not the count.";

const browser = await chromium.launch({ headless: true });
const report = { base, out, sizes: {}, refused };
try {
  // ── 1. the professor builds the lecture ───────────────────────────────
  for (const [size, options] of SIZES) {
    const teacher = await person(browser, options, TEACHER);
    const { page } = teacher;
    if (size === "1440") {
      // Lectures in the professor dashboard: the decks they made.
      await page.goto(`${base}/professor`);
      await page.getByRole("button", { name: "Lectures" }).first().click();
      await page.locator(".ds-card").first().waitFor();
      await page.waitForTimeout(600);
      await shot(page, `00-professor-lectures-${size}`);
      await noSideScroll(page, `professor lectures ${size}`);
    }
    // The phone pass comes second, when the deck has been taught and is
    // locked: its picker is shown on the copy the laptop pass made.
    const editing = size === "390" ? decks[0] : deck;
    await page.goto(`${base}/dashboard/decks/${editing.slug}`);
    const open = page.getByTestId(
      size === "390" ? "de-from-chapter-narrow" : "de-from-chapter"
    );
    await open.click();
    await page.locator("#afc-chapter").selectOption("the-retina");
    const section = page.locator(
      '.afc__section[data-section="photoreceptors-and-phototransduction"]'
    );
    await section.locator(".afc__section-toggle").click();
    const items = section.locator(".afc__item");
    await items.first().waitFor();
    // Three paragraphs and the section's first figure.
    const texts = section.locator('.afc__item:has([data-kind="text"])');
    for (const i of [0, 1, 2]) await texts.nth(i).locator("input").check();
    const figure = section.locator('.afc__item:has([data-kind="figure"])');
    if (await figure.count()) await figure.first().locator("input").check();
    await page.locator(".afc__thumbs li").first().waitFor();
    await page.waitForTimeout(400);
    await shot(page, `01-teacher-picker-${size}`);
    await noSideScroll(page, `picker ${size}`);

    if (size === "1440") {
      await page.getByTestId("afc-add").click();
      await page.getByTestId("de-source").waitFor();
      await page.waitForTimeout(1500); // autosave
      // A professor has no image upload: creators only for now.
      assert.equal(await page.getByTestId("de-upload-slides").count(), 0);
      await shot(page, `02-editor-slides-from-chapter-${size}`);
      await page.getByRole("button", { name: /^Publish/ }).click();
      await page
        .getByRole("dialog")
        .getByRole("button", { name: /^Publish/ })
        .click();
      await page
        .getByRole("status")
        .filter({ hasText: "Published." })
        .waitFor({ state: "attached" });
      assert.equal(deck.status, "published");

      // The first publish opens the Share dialog (the deck's own link).
      const share = page.getByRole("dialog", { name: "Share" });
      await share.waitFor();
      assert.equal(await share.locator("#deck-share-pin").count(), 0);
      await page.waitForTimeout(400);
      await page.keyboard.press("Escape");
      await share.waitFor({ state: "detached" });
      await page.waitForTimeout(400);
      await page.getByRole("button", { name: "More deck actions" }).click();
      await page.getByTestId("de-lectures").click();
      // Next week's lecture first: the deck stays open until its day.
      await page.locator("#lec-title").fill("Retina, week 3");
      await page.locator("#lec-date").fill(NEXT_WEEK);
      assert.equal(await page.getByTestId("lec-locks").count(), 0);
      await page.getByTestId("lec-create").click();
      await page.locator(".lec__session").first().waitFor();
      assert.equal(taughtOn(deck.id), null);
      // The same lecture today: the dialog says this one locks the deck.
      await page.locator("#lec-date").fill(TODAY);
      await page.getByTestId("lec-locks").waitFor();
      await page.getByTestId("lec-create").click();
      await page.locator(".lec__session").nth(1).waitFor();
      // Today's lecture is held: no Delete, and the dialog says why. Next
      // week's can still be deleted.
      const rows = page.locator(".lec__session");
      const deletes = (row) => row.getByRole("button", { name: /^Delete / });
      assert.equal(await deletes(rows.nth(0)).count(), 1, "next week: Delete");
      assert.equal(await deletes(rows.nth(1)).count(), 0, "today: no Delete");
      assert.equal(
        (await page.getByTestId("lec-held").textContent()).trim(),
        "Held lectures can't be deleted or moved, because students' notes belong to them."
      );
      assert.equal(
        await page.locator(".lec__session input[type=date]").count(),
        0
      );
      await shot(page, `03-lectures-dialog-${size}`);
      assert.equal(sessions.length, 2);
      assert.equal(taughtOn(deck.id), TODAY);

      // Back in the editor the deck is now a record: read-only.
      await page.getByRole("button", { name: "Done" }).click();
      const banner = page.getByTestId("de-locked");
      await banner.waitFor();
      assert(
        (await banner.textContent()).includes(
          `Taught on ${label(TODAY)}. Duplicate to make changes.`
        ),
        "the banner names the day"
      );
      assert.equal(await page.getByTestId("de-from-chapter").count(), 0);
      assert(
        await page
          .locator("fieldset.de-fieldset")
          .evaluate((el) => el.disabled),
        "the slide's form is off"
      );
      assert.equal(
        await page.getByRole("button", { name: /^Publish/ }).count(),
        0
      );
      // Let the earlier "Published." message go before the picture.
      await page
        .getByRole("status")
        .filter({ hasText: "Published." })
        .waitFor({ state: "detached", timeout: 15000 })
        .catch(() => {});
      await shot(page, `08-editor-locked-${size}`);
      const patchesBefore = refused.length;

      // Duplicate: a draft copy, free to change.
      await page.getByTestId("de-duplicate-locked").click();
      await page.waitForURL(/\/dashboard\/decks\/retina-week-3-copy$/);
      await page.getByTestId("de-from-chapter").waitFor();
      assert.equal(await page.getByTestId("de-locked").count(), 0);
      assert.equal(decks.length, 2);
      assert.equal(decks[0].status, "draft");
      assert.equal(decks[0].slides.length, deck.slides.length);
      assert.equal(refused.length, patchesBefore);
      await page.waitForTimeout(600);
      await shot(page, `09-duplicate-editable-${size}`);
    }
    report.sizes[size] = { teacherErrors: teacher.errors };
    await teacher.context.close();
  }

  const first = sessions.find((s) => s.held_on === TODAY);
  const second = sessions.find((s) => s.held_on === NEXT_WEEK);
  const slides = publicSlides(deck.published_slides, false);
  const noted = slides.findIndex((s) => s.layout === "text" && s.source);
  assert(noted > 0, "a paragraph slide to take notes on");
  const paragraphId = slides[noted].source.paragraphId;

  for (const [size, options] of SIZES) {
    // ── 2. anyone with the link sees the slides ─────────────────────────
    const anon = await person(browser, options, null);
    await anon.page.goto(`${base}/lecture/${first.share_token}#${noted + 1}`);
    await anon.page.getByTestId("lnp-signin").waitFor();
    await shot(anon.page, `04-lecture-signed-out-${size}`);
    await noSideScroll(anon.page, `lecture signed out ${size}`);
    await anon.context.close();

    // ── 3. a student takes notes ────────────────────────────────────────
    const student = await person(browser, options, STUDENT);
    const { page } = student;
    if (size === "1440") {
      await page.goto(`${base}/lecture/${first.share_token}#${noted + 1}`);
      await page.getByTestId("lnp-note").fill(NOTE_A);
      await page.getByTestId("lnp-state").getByText("Saved").waitFor();
      await page.keyboard.press("Escape");
      await page
        .locator(".lnp__dot")
        .nth(noted + 1)
        .click();
      await page.getByTestId("lnp-note").fill(NOTE_B);
      await page.getByTestId("lnp-state").getByText("Saved").waitFor();
      // The second session: its own notes on the same slide.
      await page.goto(`${base}/lecture/${second.share_token}#${noted + 1}`);
      await page.getByTestId("lnp-note").fill(NOTE_SECOND);
      await page.getByTestId("lnp-state").getByText("Saved").waitFor();
      assert.equal(notes.length, 3);
      assert.equal(notes[0].paragraph_id, paragraphId);
    }
    await page.goto(`${base}/lecture/${first.share_token}#${noted + 1}`);
    await page.getByTestId("lnp-note").waitFor();
    assert.equal(await page.getByTestId("lnp-note").inputValue(), NOTE_A);
    await page.waitForTimeout(600);
    await shot(page, `05-lecture-with-note-${size}`);
    await noSideScroll(page, `lecture ${size}`);

    // ── 4. the note in the Retina, beside its paragraph ─────────────────
    await page.getByRole("link", { name: /Open in the chapter/ }).click();
    await page.waitForURL(/\/chapter\/\d+\/the-retina/);
    const card = page.getByTestId("lecture-note-card");
    await card.waitFor({ timeout: 30000 });
    await page.waitForTimeout(2500); // the landing settles
    await shot(page, `06-reader-note-beside-paragraph-${size}`);
    const labels = await card.locator(".lnm-note__label").allTextContents();
    // Two notes from the first lecture (the paragraph's slide and its
    // figure's slide), one from the second: two labelled sets.
    assert.deepEqual(labels, [
      `Retina, week 3 · ${label(TODAY)}`,
      `Retina, week 3 · ${label(TODAY)}`,
      `Retina, week 3 · ${label(NEXT_WEEK)}`,
    ]);
    assert((await card.textContent()).includes(NOTE_A));
    const where = await page.evaluate((id) => {
      const p =
        document.getElementById(id) ||
        document.querySelector(`[data-paragraph-id="${id}"]`);
      const r = p.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, h: window.innerHeight };
    }, paragraphId);
    assert(
      where.bottom > 0 && where.top < where.h,
      "the source paragraph is on screen"
    );
    await noSideScroll(page, `reader ${size}`);

    // ── 5. the Notebook's lecture-notes layer ───────────────────────────
    await page.getByTestId("lecture-note-card").getByLabel("Close").click();
    await page.getByTestId("reader-tools-button").click();
    await page.locator('[data-tool="notebook"]').click();
    await page.getByRole("button", { name: /^\s*Notes/ }).click();
    await page.getByTestId("notebook-lecture-notes").waitFor();
    assert.equal(await page.getByTestId("lecture-layer").count(), 2);
    await page.waitForTimeout(600);
    await shot(page, `07-notebook-lecture-layers-${size}`);
    report.sizes[size].studentErrors = student.errors;
    await student.context.close();
  }
} finally {
  await browser.close();
  await writeFile(`${out}/demo-run.json`, JSON.stringify(report, null, 2));
}

const errors = Object.values(report.sizes).flatMap((s) => [
  ...(s.teacherErrors || []),
  ...(s.studentErrors || []),
]);
console.log(
  JSON.stringify(
    {
      notes: notes.length,
      sessions: sessions.length,
      decks: decks.map((d) => `${d.slug} (${d.status})`),
      lockedOn: taughtOn(deck.id),
      errors,
      refused,
    },
    null,
    2
  )
);
assert.deepEqual(errors, [], "no console errors");
