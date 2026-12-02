// Compare scroll-aligned, lossless pane samples from two passes. Intentional
// widget loops can differ; the retained scroll entrance must be repeatable.
import { readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { PNG } = require("../node_modules/playwright-core/lib/utilsBundle.js");
const root =
  process.env.PANE_COMPARE_ROOT ||
  "/Volumes/Brain/artifacts/feedback-2026-12-02/OPENBRAIN-106";
const results = {};
for (const name of ["before", "after-final"]) {
  const dir = `${root}/${name}`;
  const trace = JSON.parse(readFileSync(`${dir}/samples.json`, "utf8"));
  const rows = [];
  for (const file of readdirSync(dir).filter((f) =>
    /^pass1-\d+\.png$/.test(f)
  )) {
    const second = file.replace("pass1-", "pass2-");
    // Compare the same scroll positions before and after, even when the
    // original capture was denser than the final verification.
    if (
      !existsSync(`${dir}/${second}`) ||
      !existsSync(`${root}/after-final/${file}`) ||
      !existsSync(`${root}/after-final/${second}`)
    )
      continue;
    const y = Number(file.match(/-(\d+)\./)[1]);
    const a = PNG.sync.read(readFileSync(`${dir}/${file}`));
    const b = PNG.sync.read(readFileSync(`${dir}/${second}`));
    const diff = new PNG({ width: a.width, height: a.height });
    let changed = 0,
      sum = 0;
    for (let i = 0; i < a.data.length; i += 4) {
      const d = Math.max(
        Math.abs(a.data[i] - b.data[i]),
        Math.abs(a.data[i + 1] - b.data[i + 1]),
        Math.abs(a.data[i + 2] - b.data[i + 2])
      );
      if (d > 8) changed++;
      sum += d;
      diff.data[i] = d > 8 ? 255 : Math.floor(a.data[i] * 0.2);
      diff.data[i + 1] = d > 8 ? 0 : Math.floor(a.data[i + 1] * 0.2);
      diff.data[i + 2] = d > 8 ? 120 : Math.floor(a.data[i + 2] * 0.2);
      diff.data[i + 3] = 255;
    }
    const state = trace.samples.find((s) => s.pass === 1 && s.y === y);
    const row = {
      y,
      key: state?.key || "section/box",
      changedFraction: changed / (a.width * a.height),
      meanMaxChannelDifference: sum / (a.width * a.height),
    };
    rows.push(row);
    if (row.key === "animationretinalcircuitstransition")
      writeFileSync(`${dir}/diff-${y}.png`, PNG.sync.write(diff));
  }
  const grouped = {};
  for (const row of rows) (grouped[row.key] ??= []).push(row);
  results[name] = {
    errors: trace.errors,
    frames: rows.length,
    figures: Object.fromEntries(
      Object.entries(grouped).map(([key, items]) => [
        key,
        {
          frames: items.length,
          meanChangedFraction:
            items.reduce((s, x) => s + x.changedFraction, 0) / items.length,
          maxChangedFraction: Math.max(...items.map((x) => x.changedFraction)),
        },
      ])
    ),
    rows,
  };
}
writeFileSync(
  `${root}/frame-comparison.json`,
  JSON.stringify(results, null, 2)
);
console.log(
  JSON.stringify(
    Object.fromEntries(
      Object.entries(results).map(([name, r]) => [
        name,
        { frames: r.frames, figures: r.figures },
      ])
    ),
    null,
    2
  )
);
