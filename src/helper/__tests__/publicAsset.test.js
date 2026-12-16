import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { publicAssetVersions } from "../../../scripts/publicAssetVersions.mjs";
import { versionedLottie } from "../../composables/useLottie.js";
import { publicAsset } from "../publicAsset.mjs";

describe("public figure addresses", () => {
  it("bypasses a warm cache on the next build after a same-name replacement", () => {
    const root = mkdtempSync(join(tmpdir(), "figure-"));
    const file = join(root, "figure.svg");
    const src = "/publicAssets/figure.svg";
    const film = "/publicAssets/film.mp4";
    try {
      writeFileSync(file, "<svg>old</svg>");
      writeFileSync(join(root, "film.mp4"), "unchanged");
      const before = publicAssetVersions(root);
      const cache = new Map([
        [publicAsset(src, before), readFileSync(file, "utf8")],
      ]);
      writeFileSync(file, "<svg>new</svg>");
      const after = publicAssetVersions(root);
      const next = publicAsset(src, after);
      expect(next).toMatch(/^\/publicAssets\/figure\.svg\?v=[a-f0-9]{8}$/);
      expect(cache.get(next) ?? readFileSync(file, "utf8")).toBe(
        "<svg>new</svg>"
      );
      expect(publicAsset(film, after)).toBe(publicAsset(film, before));
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("replaces stale versions once and preserves other parameters and media fragments", () => {
    const src = "/publicAssets/video/foundations/plato-aristotle-loop.mp4";
    const url = publicAsset(src + "?lang=en&v=old&v=older#t=3");
    expect(url).toMatch(/\.mp4\?lang=en&v=[a-f0-9]{8}#t=3$/);
    expect(publicAsset(url)).toBe(url);
    expect(
      publicAsset("/publicAssets/a%20b.svg", {
        "/publicAssets/a b.svg": "12345678",
      })
    ).toBe("/publicAssets/a%20b.svg?v=12345678");
  });

  it("distinguishes a filename containing # from a media fragment", () => {
    const path = "/publicAssets/figure#1.svg";
    const manifest = { [path]: "12345678" };
    const url = publicAsset(path, manifest);
    expect(url).toBe("/publicAssets/figure%231.svg?v=12345678");
    expect(publicAsset(url, manifest)).toBe(url);
  });

  it.each([
    undefined,
    "",
    "data:image/png;base64,AA",
    "https://example.org/publicAssets/figure.svg?v=1",
    "/publicAssets/missing.jpg?v=old",
  ])("leaves %s alone", (src) => {
    expect(publicAsset(src)).toBe(src);
  });

  it("versions Lottie JSON and its separately cached image before preloading", () => {
    const asset = { u: "images/", p: "cellstructure-image.jpg" };
    const animation = {
      animationData: { assets: [asset] },
      addEventListener: vi.fn(),
    };
    const loadAnimation = vi.fn(() => animation);
    versionedLottie({ loadAnimation }).loadAnimation({
      path: "/publicAssets/animations/animationEye.json",
    });
    expect(loadAnimation.mock.calls[0][0].path).toMatch(
      /animationEye\.json\?v=[a-f0-9]{8}$/
    );
    const [event, ready] = animation.addEventListener.mock.calls[0];
    expect(event).toBe("config_ready");
    ready();
    expect(asset.p).toMatch(
      /^\/publicAssets\/animations\/images\/cellstructure-image\.jpg\?v=[a-f0-9]{8}$/
    );
    expect(asset.e).toBe(1);
  });
});
