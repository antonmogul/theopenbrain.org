// Local, read-only fixture refresh. CI uses the committed public chapter rows.
import { readFile, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import prettier from "prettier";

const env = Object.fromEntries(
  (await readFile(".env", "utf8")).split(/\r?\n/).flatMap((line) => {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
    return m ? [[m[1], m[2].replace(/^(["'])(.*)\1$/, "$2")]] : [];
  })
);
const key = env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY;
assert(key && !key.startsWith("sb_secret_"));
async function get(path) {
  const res = await fetch(`${env.VITE_SUPABASE_URL}/rest/v1/${path}`, {
    method: "GET",
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
  assert(res.ok, `GET ${path.split("?")[0]}: ${res.status}`);
  const rows = await res.json();
  assert(rows.length < 1000, "Unexpected REST page limit");
  return rows;
}
const [module] = await get("modules?slug=eq.the-retina&select=*");
assert.equal(module.status, "published");
const sections = await get(
  `sections?module_id=eq.${module.id}&select=*&order=order_index`
);
const paragraphs = await get(
  `paragraphs?section_id=in.(${sections.map((s) => s.id).join(",")})&select=*&order=order_index`
);
const ids = [...new Set(paragraphs.map((p) => p.animation_id).filter(Boolean))];
const animations = await get(
  `animations?id=in.(${ids.join(",")})&select=*&order=title`
);
// Only public content, no author/account bookkeeping or credentials.
function publicRow(row) {
  return Object.fromEntries(
    Object.entries(row).filter(
      ([k]) =>
        ![
          "created_by",
          "created_at",
          "updated_at",
          "content_version_id",
        ].includes(k)
    )
  );
}
const data = {
  source: "Published Retina, GET with publishable key; no database writes",
  exportedAt: new Date().toISOString(),
  module: publicRow(module),
  sections: sections.map(publicRow),
  paragraphs: paragraphs.map(publicRow),
  animations: animations.map(publicRow),
};
await writeFile(
  "src/editor/__tests__/fixtures/retina.editor.json",
  await prettier.format(JSON.stringify(data), { parser: "json" })
);
console.log(
  `Exported ${sections.length} sections, ${paragraphs.length} paragraphs, ${animations.length} linked figures.`
);
