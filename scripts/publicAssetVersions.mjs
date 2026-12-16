import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

// Vite copies public/ verbatim. Hash once per build, including files whose
// names only arrive later in chapter data. Never write into the source tree.
export function publicAssetVersions(root = "public/publicAssets") {
  const versions = {};
  function visit(dir, prefix) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith(".")) continue;
      const file = join(dir, entry.name);
      const url = prefix + entry.name;
      if (entry.isDirectory()) visit(file, url + "/");
      else if (entry.isFile())
        versions[url] = createHash("sha256")
          .update(readFileSync(file))
          .digest("hex")
          .slice(0, 8);
    }
  }
  visit(root, "/publicAssets/");
  return versions;
}
