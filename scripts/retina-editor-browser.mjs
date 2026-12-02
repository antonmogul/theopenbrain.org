// Real app + public Retina snapshot, fake creator session and in-memory REST.
// No authenticated production request or production write is made.
import { chromium, webkit, devices } from "@playwright/test";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
const fixture = JSON.parse(
  await readFile("src/editor/__tests__/fixtures/retina.editor.json", "utf8")
);
const env = await readFile(".env", "utf8");
const ref = env.match(/VITE_SUPABASE_URL=.*https:\/\/([^.]+)/)[1];
const base = process.argv[2] || "http://127.0.0.1:4210";
const out = "/Volumes/Brain/artifacts/feedback-2026-12-02/OPENBRAIN-110";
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
    const context = await browser.newContext(options);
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
      if (req.method() !== "GET") {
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
    await page.keyboard.type("Editedword");
    await page.screenshot({
      path: `${out}/${name}-editing.png`,
      animations: "disabled",
      caret: "initial",
      timeout: 15000,
    });
    await page
      .locator(".pe-footer")
      .getByRole("button", { name: "Save", exact: true })
      .click();
    await prose.waitFor({ state: "detached" });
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
    assert(writes[0].body.content.blocks[0].content.startsWith("Editedword "));
    await page
      .locator(".ce-top")
      .getByRole("button", { name: "Undo", exact: true })
      .click();
    await page.waitForFunction(
      () =>
        !document.querySelector(".ce-top button")?.textContent?.includes("Undo")
    );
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
      saves: 1,
      undos: 1,
      errors,
      overflow,
      beforeCharacters: before.length,
    });
    console.log(`${name}: 206 rows, edit/save/undo passed`);
  } finally {
    await browser.close();
  }
}
await writeFile(
  `${out}/browser-results.json`,
  JSON.stringify(results, null, 2)
);
