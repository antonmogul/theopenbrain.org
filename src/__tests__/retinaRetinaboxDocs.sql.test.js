// @vitest-environment node
/** Runs 20261205790200_retina_retinabox_docs.sql in PGlite (OPENBRAIN-79).
 * HISTORY_SQL_HARNESS=/absolute/path/to/@electric-sql/pglite npm test --
 * --pool=forks src/__tests__/retinaRetinaboxDocs.sql.test.js (the SQL runs
 * are skipped without it; the file checks always run).
 */
import { createRequire } from "node:module";
import { readFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { MAX_WIDGET_BYTES, staticChecks } from "@/widgets/uploaded/widgetHost";

const require = createRequire(import.meta.url);
const harness = process.env.HISTORY_SQL_HARNESS;
const read = (path) => readFileSync(path, "utf8");
const md5 = (s) => createHash("md5").update(s).digest("hex");
const sql = read(
  "supabase/migrations/20261205790200_retina_retinabox_docs.sql"
);
const file = read("src/widgets/uploads/retina-retinabox.html");
const MARK = "<!-- Open Brain book (OPENBRAIN-79):";
const block = sql.slice(
  sql.indexOf("$ob79_retinabox$") + "$ob79_retinabox$".length,
  sql.lastIndexOf("$ob79_retinabox$")
);
// The published file before this migration: the committed one less the block.
const before = file.replace(block, "");

describe("RetinaBox documents in the book (OPENBRAIN-79)", () => {
  it("adds one marked block before </head> and nothing else", () => {
    expect(block.startsWith(MARK)).toBe(true);
    expect(file).toBe(before.replace("</head>", block + "</head>"));
    expect(file.split(MARK)).toHaveLength(2);
    expect(sql).toContain(`'${md5(before)}'`);
    expect(sql).toContain(`'${md5(file)}'`);
    expect(Buffer.byteLength(file)).toBeLessThanOrEqual(MAX_WIDGET_BYTES);
    expect(staticChecks(file).filter((c) => !c.ok)).toEqual([]);
  });

  it("swaps the PDF frame for a link only inside the book", () => {
    const script = block.slice(block.indexOf("<script>"));
    expect(script).toMatch(/if \(window\.OB\)/);
    // The widget's viewer returns early on a mounted box: no frame is made.
    expect(script).toContain('box.dataset.mounted = "1"');
    expect(file).toMatch(/if\(box\.dataset\.mounted\) return;/);
    // The card's link is the tab's own "Open in new tab" address.
    for (const id of ["lp-new", "sl-new", "lp-frame", "sl-frame"])
      expect(script).toContain(`"${id}"`);
    expect(script).toContain('target="_blank"');
  });

  it("draws the canvases at 2x or more inside the book only (the Signal Monitor)", () => {
    const script = block.slice(block.indexOf("<script>"));
    expect(script).toMatch(
      /if \(window\.OB\) \(function \(\) \{\n {2}var d = Object\.getOwnPropertyDescriptor\(window, "devicePixelRatio"\)/
    );
    expect(script).toContain("Math.max(2, d.get.call(window) || 1)");
    // The author's canvases read the ratio when they size themselves.
    expect(file).toMatch(/dpr=Math\.min\(window\.devicePixelRatio\|\|1,2\)/);
    // The block runs before the author's scripts.
    expect(file.indexOf(MARK)).toBeLessThan(file.indexOf("<body"));
  });
});

describe.skipIf(!harness || !existsSync(harness))(
  "RetinaBox documents guarded SQL",
  () => {
    it("applies once, keeps metadata, and refuses an edited upload", async () => {
      const { PGlite } = require(harness);
      const db = new PGlite();
      try {
        await db.exec(
          "create table widget_uploads(slug text primary key, html text, title text, updated_at timestamptz default now());"
        );
        await db.query(
          "insert into widget_uploads(slug,html,title) values('retina-retinabox',$1,'RetINaBox'),('other','Unchanged','Other')",
          [before]
        );
        await db.exec(sql);
        const rows = async () =>
          (await db.query("select * from widget_uploads order by slug")).rows;
        const first = await rows();
        expect(first.find((r) => r.slug === "retina-retinabox")).toMatchObject({
          html: file,
          title: "RetINaBox",
        });
        expect(first.find((r) => r.slug === "other").html).toBe("Unchanged");
        await db.exec(sql);
        expect(await rows()).toEqual(first);
        await db.query(
          "update widget_uploads set html=$1 where slug='retina-retinabox'",
          [before + "<!-- author edit -->"]
        );
        await expect(db.exec(sql)).rejects.toThrow(/changed since review/);
        await db.query(
          "delete from widget_uploads where slug='retina-retinabox'"
        );
        await expect(db.exec(sql)).rejects.toThrow(/upload missing/);
      } finally {
        await db.close();
      }
    });
  }
);
