import { publicAsset } from "@/helper/publicAsset.mjs";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { mount, flushPromises } from "@vue/test-utils";

/*
 * HeadCover (OPENBRAIN-171): the History opener. The asset probe and Image
 * are stubbed; these pin what the opener relies on: a missing still means
 * "unavailable" and the chapter cover, a present one shows the still at
 * once and reports ready, the layers are fetched and the canvas takes over
 * only when motion is allowed, and the arrow is ink on the paper ground.
 */

const { assetOk, reduced, loaded } = vi.hoisted(() => ({
  assetOk: vi.fn(),
  reduced: vi.fn(() => false),
  loaded: [],
}));
vi.mock("@/helper/animationResolve", () => ({ imageAssetOk: assetOk }));
vi.mock("@/helper/readerJump", () => ({
  reducedMotionPreferred: reduced,
  jumpToElement: vi.fn(),
}));

import HeadCover from "../HeadCover.vue";
import OpenerHero from "../OpenerHero.vue";
import { reactiveCoverForModule } from "@/helper/chapterCover";

const spec = reactiveCoverForModule({ slug: "foundations-of-neuroscience" });

class FakeImage {
  set src(url) {
    this._src = url;
    loaded.push(url);
    queueMicrotask(() => this.onload?.());
  }
  get src() {
    return this._src;
  }
  decode() {
    return Promise.resolve();
  }
}
// happy-dom has no canvas: enough of one for the cover to draw on.
const ctx = () => ({
  canvas: { width: 0, height: 0 },
  setTransform() {},
  clearRect() {},
  save() {},
  restore() {},
  translate() {},
  rotate() {},
  drawImage() {},
  fillRect() {},
  createLinearGradient: () => ({ addColorStop() {} }),
});

let frames = [];
beforeEach(() => {
  loaded.length = 0;
  frames = [];
  reduced.mockReturnValue(false);
  assetOk.mockResolvedValue(true);
  vi.stubGlobal("Image", FakeImage);
  vi.stubGlobal("requestAnimationFrame", (cb) => frames.push(cb));
  vi.stubGlobal("cancelAnimationFrame", () => {});
  HTMLCanvasElement.prototype.getContext = ctx;
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete HTMLCanvasElement.prototype.getContext;
});

describe("HeadCover", () => {
  it("reports unavailable, and shows nothing, when the still is missing", async () => {
    assetOk.mockResolvedValue(false);
    const w = mount(HeadCover, { props: { spec } });
    await flushPromises();
    expect(w.emitted("state").map(([s]) => s)).toEqual([
      "loading",
      "unavailable",
    ]);
    expect(loaded).toEqual([]); // no layer was asked for
    w.unmount();
  });

  it("shows the still at once, then the canvas once every layer is in", async () => {
    const w = mount(HeadCover, { props: { spec }, attachTo: document.body });
    expect(w.find(".head-cover__poster").attributes("src")).toBe(
      publicAsset(spec.poster)
    );
    await flushPromises();
    expect(w.emitted("state").map(([s]) => s)).toEqual(["loading", "ready"]);
    // The five layers and the girl's nineteen frames.
    expect(loaded).toHaveLength(5 + 19);
    expect(loaded).toContain(publicAsset(spec.hand.src));
    expect(loaded).toContain(publicAsset(spec.body.frames[18]));
    expect(w.find(".head-cover").attributes("data-live")).toBe("");
    expect(frames.length).toBeGreaterThan(0); // the loop is running
    w.unmount();
  });

  it("waits for the pixels, not for `load` (WebKit drew an empty hand)", async () => {
    // OPENBRAIN-198: every layer has loaded, none has decoded yet.
    const decoded = [];
    vi.stubGlobal(
      "Image",
      class extends FakeImage {
        decode() {
          return new Promise((resolve) => decoded.push(resolve));
        }
      }
    );
    const w = mount(HeadCover, { props: { spec }, attachTo: document.body });
    await flushPromises();
    expect(decoded).toHaveLength(5 + 19);
    expect(w.find(".head-cover").attributes("data-live")).toBeUndefined();
    decoded.forEach((done) => done());
    await flushPromises();
    expect(w.find(".head-cover").attributes("data-live")).toBe("");
    w.unmount();
  });

  it("leaves the reader's cursor alone: the tool is not on the pointer", async () => {
    const w = mount(HeadCover, { props: { spec }, attachTo: document.body });
    await flushPromises();
    window.dispatchEvent(
      new MouseEvent("pointermove", { clientX: 10, clientY: 10 })
    );
    frames.splice(0).forEach((cb) => cb(performance.now() + 16));
    expect(w.find(".head-cover__stage").element.style.cursor).toBe("");
    w.unmount();
  });

  it("stays on the still under reduced motion, and fetches no layers", async () => {
    reduced.mockReturnValue(true);
    const w = mount(HeadCover, { props: { spec }, attachTo: document.body });
    await flushPromises();
    expect(w.emitted("state").map(([s]) => s)).toEqual(["loading", "ready"]);
    expect(loaded).toEqual([]);
    expect(w.find(".head-cover").attributes("data-live")).toBeUndefined();
    expect(frames).toEqual([]);
    w.unmount();
  });

  it("autoplays on phones without installing pointer or touch handlers", async () => {
    const width = window.innerWidth;
    window.innerWidth = 390;
    const listener = vi.spyOn(window, "addEventListener");
    const turns = [];
    const context = ctx();
    context.rotate = (angle) => turns.push(angle);
    HTMLCanvasElement.prototype.getContext = () => context;
    const w = mount(HeadCover, { props: { spec }, attachTo: document.body });
    await flushPromises();
    expect(
      listener.mock.calls.filter(([type]) => /^(pointer|touch)/.test(type))
    ).toEqual([]);
    const start = performance.now();
    for (let i = 1; i <= 120; i++)
      frames.splice(0).forEach((cb) => cb(start + i * 20));
    expect(turns.some((angle) => Math.abs(angle) > 0.02)).toBe(true);
    w.unmount();
    listener.mockRestore();
    window.innerWidth = width;
  });

  it("changes input mode on resize and ignores desktop touch events", async () => {
    const width = window.innerWidth;
    window.innerWidth = 1440;
    const add = vi.spyOn(window, "addEventListener");
    const remove = vi.spyOn(window, "removeEventListener");
    const w = mount(HeadCover, { props: { spec }, attachTo: document.body });
    await flushPromises();
    expect(add.mock.calls.some(([type]) => type === "pointermove")).toBe(true);
    expect(add.mock.calls.some(([type]) => type === "pointerdown")).toBe(false);
    window.innerWidth = 390;
    window.dispatchEvent(new Event("resize"));
    expect(remove.mock.calls.some(([type]) => type === "pointermove")).toBe(
      true
    );
    w.unmount();
    add.mockRestore();
    remove.mockRestore();
    window.innerWidth = width;
  });

  it("keeps the still when a layer fails to load", async () => {
    vi.stubGlobal(
      "Image",
      class extends FakeImage {
        set src(url) {
          this._src = url;
          queueMicrotask(() =>
            url === publicAsset(spec.hand.src)
              ? this.onerror?.()
              : this.onload?.()
          );
        }
        decode() {
          return this._src === publicAsset(spec.hand.src)
            ? Promise.reject(new Error("no"))
            : Promise.resolve();
        }
      }
    );
    const w = mount(HeadCover, { props: { spec }, attachTo: document.body });
    await flushPromises();
    expect(w.emitted("state").map(([s]) => s)).toEqual(["loading", "ready"]);
    expect(w.find(".head-cover").attributes("data-live")).toBeUndefined();
    w.unmount();
  });
});

describe("OpenerHero with a head cover", () => {
  const mountHero = () =>
    mount(OpenerHero, {
      props: { cover: "/cover.jpg", title: "History", reactive: spec },
      attachTo: document.body,
    });

  it("paints no chapter cover behind it, and inks the arrow", async () => {
    const w = mountHero();
    await flushPromises();
    expect(w.attributes("data-reactive-cover")).toBe("ready");
    expect(w.find(".opener-hero__cover").attributes("style")).toContain(
      "--hero-image: none"
    );
    const arrow = w.find(".opener-hero__arrow");
    expect(arrow.classes()).toContain("opener-hero__arrow--ink");
    expect(arrow.attributes("style")).toMatch(
      /color:\s*(#1c1c1c|rgb\(28, 28, 28\))/
    );
    w.unmount();
  });

  // OPENBRAIN-83: the cover bleeds past the hero so its scroll blur has no
  // dark edge; the head stays in the hero's own box, and its paper fills
  // the bleed.
  it("lays the head out in the hero's own box, on its paper", async () => {
    const w = mountHero();
    await flushPromises();
    const cover = w.find(".opener-hero__cover");
    expect(cover.find(".opener-hero__stage > .head-cover").exists()).toBe(true);
    expect(cover.attributes("style")).toMatch(
      /background-color:\s*(#F8F2E4|rgb\(248, 242, 228\))/i
    );
    w.unmount();
  });

  it("falls back to the chapter cover when the artwork is missing", async () => {
    assetOk.mockResolvedValue(false);
    const w = mountHero();
    await flushPromises();
    expect(w.attributes("data-reactive-cover")).toBe("unavailable");
    expect(w.find(".head-cover").exists()).toBe(false);
    expect(w.find(".opener-hero__cover").attributes("style")).toContain(
      "/cover.jpg"
    );
    expect(w.find(".opener-hero__arrow").classes()).not.toContain(
      "opener-hero__arrow--ink"
    );
    w.unmount();
  });
});
