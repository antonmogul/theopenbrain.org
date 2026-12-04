import { describe, expect, it } from "vitest";
import { normalizeLinkHref } from "@/editor/linkHref.mjs";

describe("normalizeLinkHref (OPENBRAIN-71)", () => {
  it("keeps web, email, book and on-page addresses as typed", () => {
    for (const href of [
      "https://www.mcgill.ca/neuro/",
      "http://example.org/a?b=c#d",
      "mailto:author@mcgill.ca",
      "/chapters",
      "/chapter/2/the-retina#rods",
      "#references",
    ])
      expect(normalizeLinkHref(`  ${href} `)).toEqual({ href });
  });

  it("completes a site or an email address typed without its scheme", () => {
    expect(normalizeLinkHref("www.nobelprize.org/prizes")).toEqual({
      href: "https://www.nobelprize.org/prizes",
    });
    expect(normalizeLinkHref("doi.org/10.1000/xyz")).toEqual({
      href: "https://doi.org/10.1000/xyz",
    });
    expect(normalizeLinkHref("author@mcgill.ca")).toEqual({
      href: "mailto:author@mcgill.ca",
    });
  });

  it("refuses an address the reader should never be sent to", () => {
    for (const bad of [
      "javascript:alert(1)",
      "JaVaScRiPt:alert(1)",
      "data:text/html,<script>1</script>",
      "file:///etc/passwd",
      "//evil.example/x",
      "ftp://example.org",
    ]) {
      const out = normalizeLinkHref(bad);
      expect(out.href, bad).toBeUndefined();
      expect(out.error, bad).toMatch(/can't be a link here/);
    }
  });

  it("says what is wrong with an empty or malformed address", () => {
    expect(normalizeLinkHref("").error).toMatch(/Type or paste/);
    expect(normalizeLinkHref("   ").error).toMatch(/Type or paste/);
    expect(normalizeLinkHref("the retina page").error).toMatch(/no spaces/);
    expect(normalizeLinkHref("retina").error).toMatch(/doesn't look like/);
  });
});
