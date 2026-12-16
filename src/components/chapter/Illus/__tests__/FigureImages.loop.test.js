import { publicAsset } from "@/helper/publicAsset.mjs";
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { mount, flushPromises } from "@vue/test-utils";
import FigureImages from "../FigureImages.vue";

/* OPENBRAIN-201: a figure can loop a short film of our own in place of its
   still (Plato and Aristotle): muted, looping, inline, over its poster. */
const PLATO = {
  src: "/publicAssets/video/foundations/plato-aristotle-loop.webp",
  alt: "Plato holds a brain; Aristotle holds a heart.",
  caption: "",
  loop: {
    webm: "/publicAssets/video/foundations/plato-aristotle-loop.webm",
    mp4: "/publicAssets/video/foundations/plato-aristotle-loop.mp4",
    width: 960,
    height: 1280,
  },
};

let wrapper;
const mountOne = (props = {}) => {
  wrapper = mount(FigureImages, {
    attachTo: document.body,
    props: { images: [PLATO], caption: "Legend", ...props },
  });
  return wrapper;
};

describe("FigureImages: a figure's own loop", () => {
  beforeEach(() => {
    document.documentElement.removeAttribute("data-reduce-motion");
  });
  afterEach(() => {
    vi.restoreAllMocks();
    wrapper?.unmount();
    wrapper = null;
    document.body.innerHTML = "";
    document.documentElement.removeAttribute("data-reduce-motion");
  });

  it("plays it muted, looping and inline over its poster", () => {
    mountOne();
    const video = wrapper.find("video.figimg-loop");
    expect(video.exists()).toBe(true);
    expect(wrapper.find("img").exists()).toBe(false);
    const el = video.element;
    expect(el.muted).toBe(true);
    expect(el.hasAttribute("muted")).toBe(true);
    expect(el.hasAttribute("autoplay")).toBe(true);
    expect(el.hasAttribute("loop")).toBe(true);
    expect(el.hasAttribute("playsinline")).toBe(true);
    expect(el.hasAttribute("controls")).toBe(false);
    expect(video.attributes("poster")).toBe(publicAsset(PLATO.src));
    expect(video.attributes("aria-label")).toBe(PLATO.alt);
    expect(video.attributes("width")).toBe("960");
    expect(video.attributes("height")).toBe("1280");
    // WebM first, MP4 for Safari.
    expect(
      wrapper
        .findAll("source")
        .map((s) => [s.attributes("type"), s.attributes("src")])
    ).toEqual([
      ["video/webm", publicAsset(PLATO.loop.webm)],
      ["video/mp4", publicAsset(PLATO.loop.mp4)],
    ]);
  });

  it("shows the still under reduced motion", () => {
    document.documentElement.setAttribute("data-reduce-motion", "1");
    mountOne();
    expect(wrapper.find("video").exists()).toBe(false);
    expect(wrapper.find("img.figimg-img").attributes("src")).toBe(
      publicAsset(PLATO.src)
    );
  });

  it("offers native Play when autoplay is refused, then retries when media is ready", async () => {
    const play = vi
      .spyOn(HTMLMediaElement.prototype, "play")
      .mockRejectedValueOnce(new Error("NotAllowedError"))
      .mockResolvedValue(undefined);
    mountOne();
    await flushPromises();
    const video = wrapper.get("video");
    expect(video.element.controls).toBe(true);
    await video.trigger("loadeddata");
    await flushPromises();
    expect(play).toHaveBeenCalledTimes(2);
    expect(video.element.controls).toBe(false);
  });

  it("is the same film inline in the text column", () => {
    mountOne({ fit: false });
    expect(wrapper.find(".figimg--flow video.figimg-loop").exists()).toBe(true);
  });

  /* OPENBRAIN-84: the film (or its still) covers the pane, cropped around
     its focal point. */
  it("fills its container around the focal point when asked", () => {
    mountOne({ fill: "50% 15%" });
    const figure = wrapper.get(".figimg");
    expect(figure.classes()).toContain("figimg--fill");
    expect(figure.element.style.getPropertyValue("--figimg-focus")).toBe(
      "50% 15%"
    );
    expect(wrapper.find(".figimg--fill video.figimg-loop").exists()).toBe(true);
  });

  it("fills with the still under reduced motion", () => {
    document.documentElement.setAttribute("data-reduce-motion", "1");
    mountOne({ fill: "50% 15%" });
    expect(wrapper.find(".figimg--fill img.figimg-img").exists()).toBe(true);
  });

  it("shows the whole film by default, in the text column and in the dialog", () => {
    for (const props of [
      {},
      { fill: "50% 15%", fit: false },
      { fill: "50% 15%", large: true },
    ]) {
      mountOne(props);
      const figure = wrapper.get(".figimg");
      expect(figure.classes()).not.toContain("figimg--fill");
      expect(figure.element.style.getPropertyValue("--figimg-focus")).toBe("");
      wrapper.unmount();
    }
    wrapper = null;
  });

  it("never crops a gallery", () => {
    mountOne({ images: [PLATO, { src: "/b.jpg" }], fill: "50% 15%" });
    expect(wrapper.find(".figimg--fill").exists()).toBe(false);
  });
});
