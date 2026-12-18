// Real app + public Retina snapshot, fake creator session and in-memory REST.
// No authenticated production request or production write is made.
import { chromium, webkit, devices } from "@playwright/test";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readFile, mkdir, mkdtemp, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
const fixture = JSON.parse(
  await readFile("src/editor/__tests__/fixtures/retina.editor.json", "utf8")
);
// See docs/retina-editing-safety.md for the matching local Vite command.
// Never require a real project key, sign-in or a developer's private .env.
const ref = new URL(
  process.env.VITE_SUPABASE_URL || "https://dashboard-fixture.supabase.co"
).hostname.split(".")[0];
const origin = new URL(process.argv[2] || "http://127.0.0.1:4210");
assert(
  ["127.0.0.1", "localhost", "[::1]"].includes(origin.hostname),
  "Use a local test server"
);
const base = origin.origin;
const out =
  process.env.EDITOR_OUT || (await mkdtemp(join(tmpdir(), "retina-editor-")));
console.log("Writing editor screenshots to", out);
await mkdir(out, { recursive: true });
const results = [];
for (const [engine, options] of [
  [chromium, { viewport: { width: 1920, height: 947 } }],
  [chromium, { viewport: { width: 1470, height: 749 } }],
  [chromium, { viewport: { width: 1024, height: 768 } }],
  [
    chromium,
    { ...devices["iPhone 13"], viewport: { width: 390, height: 844 } },
  ],
  [webkit, { ...devices["iPhone 13"] }],
]) {
  if (
    process.env.EDITOR_WIDTH &&
    Number(process.env.EDITOR_WIDTH) !== options.viewport.width
  )
    continue;
  // WebKit can leave document.fonts.ready pending even with local fonts.
  // Capture its rendered state without an unbounded screenshot font wait.
  if (engine === webkit) process.env.PW_TEST_SCREENSHOT_NO_FONTS_READY = "1";
  else delete process.env.PW_TEST_SCREENSHOT_NO_FONTS_READY;
  const browser = await engine.launch({ headless: true });
  try {
    const context = await browser.newContext({
      ...options,
      serviceWorkers: "block",
    });
    const rows = structuredClone(fixture.paragraphs);
    const writes = [];
    const errors = [];
    const blocked = [];
    await context.addInitScript(
      ({ ref }) => {
        localStorage.setItem(
          `sb-${ref}-auth-token`,
          JSON.stringify({
            access_token: "editor-test-only",
            expires_at: Math.floor(Date.now() / 1000) + 3600,
            user: { id: "editor-test-user", email: "creator@example.invalid" },
          })
        );
        localStorage.setItem("ob.reduceMotion", "1");
        localStorage.setItem("ob.motionNotice", "1");
      },
      { ref }
    );
    await context.route("**/*", async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.pathname.startsWith("/rest/v1/")) {
        const table = url.pathname.split("/").at(-1);
        let data = [];
        if (req.method() !== "GET") {
          assert.equal(req.method(), "PATCH");
          assert.equal(table, "paragraphs");
          const id = url.searchParams.get("id")?.slice(3);
          const row = rows.find((r) => r.id === id);
          assert(row);
          assert.equal(
            url.searchParams.get("updated_at"),
            row.updated_at ? "eq." + row.updated_at : "is.null"
          );
          const body = req.postDataJSON();
          writes.push({ id, body });
          Object.assign(row, body);
          data = [row];
        } else if (table === "modules") data = [fixture.module];
        else if (table === "sections") data = fixture.sections;
        else if (table === "paragraphs") {
          const id = url.searchParams.get("id")?.slice(3);
          data = id ? rows.filter((r) => r.id === id) : rows;
        } else if (table === "animations") data = fixture.animations;
        else if (table === "profiles")
          data = [
            {
              id: "editor-test-user",
              role: "creator",
              full_name: "Test Creator",
            },
          ];
        return route.fulfill({ json: data });
      }
      if (url.pathname.startsWith("/auth/v1/"))
        return route.fulfill({ json: {} });
      if (url.origin !== base || !["GET", "HEAD"].includes(req.method())) {
        blocked.push(req.url());
        return route.abort();
      }
      return route.continue();
    });
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.stack || e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    await page.goto(`${base}/dashboard/chapters/the-retina`);
    await page.locator(".ce-block-view").last().waitFor({ timeout: 30000 });
    assert.equal(await page.locator(".ce-block-view").count(), 206);
    assert.equal(writes.length, 0);
    const name = `${engine.name()}-${options.viewport.width}`;
    const button = (name) => page.getByRole("button", { name, exact: true });
    const copies = () =>
      page.evaluate(() =>
        Object.keys(sessionStorage)
          .filter((k) => k.startsWith("ob.chapterDraft."))
          .map((k) => JSON.parse(sessionStorage.getItem(k)))
      );
    await page.locator(".ce-cover-img").first().waitFor();
    await page.screenshot({
      path: `${out}/${name}-overview.png`,
      animations: "disabled",
      caret: "initial",
      timeout: 15000,
    });
    const paragraph = fixture.paragraphs.find(
      (p) =>
        p.content.blocks[0]?.type === "text" &&
        p.content.blocks[0].content.includes("citation-ref") &&
        p.animation_id
    );
    const section = page.locator(`#sec-${paragraph.section_id}`);
    const index = fixture.paragraphs
      .filter((p) => p.section_id === paragraph.section_id)
      .findIndex((p) => p.id === paragraph.id);
    await section.locator(".ce-block-view").nth(index).click();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    const prose = page.locator(".pe-content .tiptap");
    await prose.waitFor();
    await page.waitForFunction(
      () => document.querySelector(".pe-content .tiptap")?.editor?.isInitialized
    );
    const before = await prose.innerText();
    await prose.click();
    await prose.evaluate((el) => {
      el.editor.commands.setTextSelection({ from: 1, to: 15 });
    });
    await page.keyboard.type("Retinal cells");
    await page.getByText("Saved in this tab", { exact: true }).waitFor();
    await page
      .locator(".pe")
      .evaluate((el) =>
        el.scrollIntoView({ block: "center", behavior: "instant" })
      );
    await page.screenshot({
      path: `${out}/${name}-editing.png`,
      animations: "disabled",
      caret: "initial",
      timeout: 15000,
    });
    // An unsaved preview, search and recovery must never publish.
    assert.equal((await copies())[0]?.id, paragraph.id);
    await button("Preview").click();
    assert(
      (await page.locator(".pe-render").textContent()).includes("Retinal cells")
    );
    await button("Back to editing").click();
    await button("Find in chapter").click();
    const search = page.getByRole("combobox", { name: /Search chapter/ });
    await search.fill("photoreceptors");
    await search.press("ArrowDown");
    await search.press("Enter");
    await page.waitForFunction(
      () =>
        document.activeElement.hasAttribute("data-block-id") ||
        document.activeElement.hasAttribute("data-section-id")
    );
    await button("Back to edit").click();
    await page.waitForFunction(() =>
      document.activeElement.matches(".pe-content .tiptap")
    );
    await page.keyboard.press("Escape");
    await button("Keep editing").click();
    assert.equal(writes.length, 0);
    page.once("dialog", (dialog) => dialog.accept());
    await page.reload();
    await button("Resume editing").click();
    await button("Continue").click();
    await page.waitForFunction(
      () => document.querySelector(".pe-content .tiptap")?.editor?.isInitialized
    );
    assert((await prose.innerText()).includes("Retinal cells"));
    assert.equal(writes.length, 0);
    await page
      .locator(".pe-footer")
      .getByRole("button", { name: "Save", exact: true })
      .click();
    await prose.waitFor({ state: "detached" });
    await prose.waitFor({ state: "detached" });
    assert.deepEqual(await copies(), []);
    assert.equal(writes.length, 1);
    assert.equal(writes[0].id, paragraph.id);
    assert.deepEqual(
      rows.filter((r) => r.id !== paragraph.id),
      fixture.paragraphs.filter((r) => r.id !== paragraph.id)
    );
    assert.deepEqual(
      writes[0].body.content.animationFlags,
      paragraph.content.animationFlags
    );
    assert.equal(
      rows.find((r) => r.id === paragraph.id).animation_id,
      paragraph.animation_id
    );
    assert(
      writes[0].body.content.blocks[0].content.startsWith("Retinal cells ")
    );
    const undo = page
      .locator(".ce-top")
      .getByRole("button", { name: "Undo", exact: true });
    await undo.click();
    await undo.waitFor({ state: "hidden" });
    assert.equal(writes.length, 2);
    assert.deepEqual(
      rows.find((r) => r.id === paragraph.id).content,
      paragraph.content
    );
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth + 1
    );
    if (overflow)
      console.log(
        await page.evaluate(() => ({
          width: document.documentElement.clientWidth,
          scrollWidth: document.documentElement.scrollWidth,
          wide: [...document.querySelectorAll("body *")]
            .filter(
              (el) =>
                el.getBoundingClientRect().right >
                  document.documentElement.clientWidth + 1 ||
                el.getBoundingClientRect().width >
                  document.documentElement.clientWidth + 1
            )
            .slice(0, 25)
            .map((el) => [
              el.tagName,
              el.className,
              el.getBoundingClientRect().width,
              el.getBoundingClientRect().right,
            ]),
        }))
      );
    assert.equal(overflow, false);
    assert.deepEqual(errors, []);
    assert.deepEqual(blocked, []);
    results.push({
      engine: engine.name(),
      width: options.viewport.width,
      paragraphs: 206,
      preview: true,
      search: true,
      recovered: true,
      saves: 1,
      undos: 1,
      errors,
      overflow,
      beforeCharacters: before.length,
    });
    console.log(`${name}: 206 rows, preview/find/recover/save/undo passed`);
  } finally {
    await browser.close();
  }
}
assert(results.length, "No configured device matched EDITOR_WIDTH");
await writeFile(
  `${out}/browser-results.json`,
  JSON.stringify(results, null, 2)
);
