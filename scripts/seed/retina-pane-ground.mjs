// Regenerate the common upload contract and guarded migration, locally only.
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import {
  PANE_GROUND_STYLE,
  withPaneGround,
} from "../lib/retina-pane-ground.mjs";
const slugs = readdirSync("src/widgets/uploads")
  .filter(
    (name) =>
      name.startsWith("retina-") &&
      name.endsWith(".html") &&
      readFileSync("src/widgets/uploads/" + name, "utf8").includes(
        "--tob-stage: #F3F4F6"
      )
  )
  .map((name) => name.slice(0, -5))
  .sort();
const fixturePath = "src/stories/retinaFullReaderData.json";
let fixtureText = readFileSync(fixturePath, "utf8");
for (const slug of slugs) {
  const path = `src/widgets/uploads/${slug}.html`;
  const html = withPaneGround(readFileSync(path, "utf8"));
  writeFileSync(path, html);
  fixtureText = fixtureText.replace(
    new RegExp(
      `("slug": "${slug}"[\\s\\S]*?"bytes": )\\d+(,[\\s\\S]*?"sha256": ")[a-f0-9]+(")`
    ),
    (_, prefix, middle, suffix) =>
      prefix +
      Buffer.byteLength(html) +
      middle +
      createHash("sha256").update(html).digest("hex") +
      suffix
  );
}
writeFileSync(fixturePath, fixtureText);
writeFileSync(
  "supabase/migrations/20261202060000_retina_pane_ground.sql",
  `-- OPENBRAIN-106: shared site-template opt-in, preserving all author content.
-- Deploy the pane-ground bridge first; old hosts ignore this opt-in safely.
do $migration$
declare
  slug_value text;
  source_html text;
  ground_style constant text := $ground$${PANE_GROUND_STYLE}$ground$;
begin
  foreach slug_value in array array[${slugs.map((s) => `'${s}'`).join(", ")}] loop
    select html into source_html from public.widget_uploads where slug = slug_value for update;
    if not found then raise exception 'Missing pane template: %', slug_value; end if;
    if strpos(source_html, ground_style) > 0 then continue; end if;
    if strpos(source_html, 'OPENBRAIN-106') > 0 or
       strpos(source_html, '--tob-stage: #F3F4F6') = 0 or
       (length(source_html) - length(replace(source_html, '</head>', ''))) / length('</head>') <> 1 then
      raise exception 'Pane template changed: %', slug_value;
    end if;
    update public.widget_uploads set html = replace(source_html, '</head>', ground_style || '</head>'), updated_at = now() where slug = slug_value;
  end loop;
end
$migration$;
`
);
