// The version a reader accepts at sign-up must be the version of the pages
// they were shown (OPENBRAIN-75).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { LEGAL_DOCS, LEGAL_VERSION } from "../legal";

const migration = readFileSync(
  resolve(
    process.cwd(),
    "supabase/migrations/20261222100000_age_gate_14_policy_2026_12_22.sql"
  ),
  "utf8"
);

describe("legal pages", () => {
  it("carry the version sign-up records", () => {
    expect(migration).toContain(
      `alter column policy_version set default '${LEGAL_VERSION}'`
    );
    expect(migration).toContain(`set policy_version = '${LEGAL_VERSION}'`);
  });

  it("names Resend as a processor", () => {
    expect(JSON.stringify(LEGAL_DOCS.privacy)).toContain("Resend");
  });

  it("link each other and contain no placeholder", () => {
    const text = JSON.stringify(LEGAL_DOCS);
    expect(text).toContain('href=\\"/privacy\\"');
    expect(text).not.toMatch(/PENDING|TODO|lorem/i);
    for (const doc of Object.values(LEGAL_DOCS))
      expect(doc.sections.length).toBeGreaterThan(5);
  });
});
