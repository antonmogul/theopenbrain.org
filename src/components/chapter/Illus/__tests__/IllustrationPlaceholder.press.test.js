/*
 * A still picture is pressed to open it full screen (OPENBRAIN-82; Maura,
 * 8 Dec: "remove the full screen icon next to FIG 01 and make the image
 * itself clickable"). Stills only: a film, a Lottie, a widget or an empty
 * slot keeps the expand icon, because a press there plays or does nothing.
 */
import { afterEach, describe, expect, it } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import IllustrationPlaceholder from "../IllustrationPlaceholder.vue";
import FigureImages from "../FigureImages.vue";

const STILL = {
  figureNumber: 1,
  title: "Trepanned Incan skull",
  caption: "An Incan skull.",
  images: [{ src: "/skull.jpg", alt: "A skull with a square hole" }],
};
const FILM = {
  figureNumber: 12,
  title: "Huxley",
  images: [{ src: "/huxley.webp", youtube: "KbA3RLz3xUQ", play: "player" }],
};
const LOOP = {
  figureNumber: 6,
  title: "Plato and Aristotle",
  images: [{ src: "/loop.webp", loop: { webm: "/loop.webm", mp4: "/l.mp4" } }],
};
const MIXED = {
  figureNumber: 14,
  title: "A film and a diagram",
  images: [FILM.images[0], { src: "/diagram.jpg" }],
};
const EMPTY = { figureNumber: 20, title: "To come", placeholder: true };

let wrapper;
const mountShell = (animation, props = {}) =>
  (wrapper = mount(IllustrationPlaceholder, {
    attachTo: document.body,
    props: { animation, ...props },
    global: { stubs: { Transition: true } },
  }));
const dialog = () => document.querySelector('[role="dialog"]');
afterEach(() => {
  wrapper?.unmount();
  wrapper = null;
  document.body.innerHTML = "";
});

describe("figure shell: a still picture is the way to full screen", () => {
  it("has no expand icon, and a named button over the picture", async () => {
    mountShell(STILL);
    expect(wrapper.find(".fig-fs-btn").exists()).toBe(false);
    expect(wrapper.find(".fig-toolbar").classes()).toContain(
      "fig-toolbar--plain"
    );
    const picture = wrapper.get(".figimg-zoom");
    expect(picture.element.tagName).toBe("BUTTON");
    expect(picture.attributes("type")).toBe("button");
    expect(picture.attributes("aria-label")).toBe("Open Figure 1 full screen");
    // The button lies over the picture; the picture keeps its description.
    expect(wrapper.get(".fig-shell img").attributes("alt")).toBe(
      "A skull with a square hole"
    );
    expect(picture.find("img").exists()).toBe(false);
    await picture.trigger("click");
    await flushPromises();
    expect(dialog()).not.toBeNull();
    expect(dialog().querySelector("img").getAttribute("src")).toBe(
      "/skull.jpg"
    );
  });

  it("opens from the keyboard: a button's Enter or Space is a click with no pointer", async () => {
    mountShell(STILL);
    const picture = wrapper.get(".figimg-zoom");
    // A pointer went down somewhere else on it earlier and was dragged away.
    await picture.trigger("pointerdown", { clientX: 10, clientY: 10 });
    await picture.trigger("click", { detail: 0, clientX: 0, clientY: 0 });
    await flushPromises();
    expect(dialog()).not.toBeNull();
  });

  it("is the same in the text column and in a breakout box", () => {
    mountShell(STILL, { inline: true });
    expect(wrapper.find(".fig-fs-btn").exists()).toBe(false);
    expect(wrapper.find(".figimg-zoom").exists()).toBe(true);
    wrapper.unmount();
    wrapper = mount(IllustrationPlaceholder, {
      attachTo: document.body,
      props: { animation: STILL, inline: true },
      global: {
        stubs: { Transition: true },
        provide: { breakoutBox: true },
      },
    });
    expect(wrapper.find(".fig-fs-btn").exists()).toBe(false);
    expect(wrapper.find(".figimg-zoom").exists()).toBe(true);
  });

  it.each([
    ["a film", FILM],
    ["a loop", LOOP],
    ["a slot with no artwork", EMPTY],
  ])("keeps the expand icon on %s, which has nothing to press", (_, figure) => {
    mountShell(figure);
    expect(wrapper.get(".fig-fs-btn").attributes("aria-label")).toBe(
      "Expand to full screen"
    );
    expect(wrapper.find(".figimg-zoom").exists()).toBe(false);
    expect(wrapper.find(".fig-toolbar").classes()).not.toContain(
      "fig-toolbar--plain"
    );
  });

  it("keeps the icon on a gallery with a film in it, and its stills are pressed too", async () => {
    mountShell(MIXED);
    // The row does not change as the gallery turns from film to still.
    expect(wrapper.find(".fig-fs-btn").exists()).toBe(true);
    expect(wrapper.find(".figimg-zoom").exists()).toBe(false);
    await wrapper.get('[aria-label="Next image"]').trigger("click");
    await flushPromises();
    expect(wrapper.find(".fig-fs-btn").exists()).toBe(true);
    expect(wrapper.get(".figimg-zoom").attributes("aria-label")).toBe(
      "Open Figure 14, image 2 of 2, full screen"
    );
  });
});

describe("FigureImages: the picture's button", () => {
  const mountImages = (props) =>
    (wrapper = mount(FigureImages, {
      attachTo: document.body,
      props: { images: STILL.images, ...props },
    }));

  it("is there only where it is asked for (never in the dialog)", () => {
    mountImages({ label: "FIG 01" });
    expect(wrapper.find(".figimg-zoom").exists()).toBe(false);
  });

  it("is named by the figure's number, else its title, else plainly", () => {
    mountImages({ zoomable: true, label: "FIG B", title: "The rete mirabile" });
    expect(wrapper.get(".figimg-zoom").attributes("aria-label")).toBe(
      "Open Figure B full screen"
    );
    wrapper.unmount();
    mountImages({ zoomable: true, title: "Absorption spectra" });
    expect(wrapper.get(".figimg-zoom").attributes("aria-label")).toBe(
      "Open Absorption spectra full screen"
    );
    wrapper.unmount();
    mountImages({ zoomable: true });
    expect(wrapper.get(".figimg-zoom").attributes("aria-label")).toBe(
      "Open the image full screen"
    );
  });

  it("says which image was pressed, and not when the press ended a drag", async () => {
    mountImages({
      zoomable: true,
      label: "FIG 06",
      images: [{ src: "/one.jpg" }, { src: "/two.jpg" }],
      index: 1,
    });
    const picture = wrapper.get(".figimg-zoom");
    await picture.trigger("pointerdown", { clientX: 300, clientY: 120 });
    await picture.trigger("click", { clientX: 220, clientY: 124, detail: 1 });
    expect(wrapper.emitted("zoom")).toBeUndefined();
    await picture.trigger("pointerdown", { clientX: 300, clientY: 120 });
    await picture.trigger("click", { clientX: 303, clientY: 121, detail: 1 });
    expect(wrapper.emitted("zoom")).toEqual([[1]]);
  });

  it("is sized to the picture as painted once the picture has loaded", async () => {
    mountImages({ zoomable: true, label: "FIG 01" });
    const box = () => wrapper.get(".figimg-zoom-box");
    expect(box().attributes("style")).toBeUndefined();
    const img = wrapper.get("img");
    Object.defineProperty(img.element, "naturalWidth", { value: 1200 });
    Object.defineProperty(img.element, "naturalHeight", { value: 800 });
    await img.trigger("load");
    expect(box().attributes("style")).toContain("--zoom-ratio: 1.5");
    expect(box().attributes("style")).toContain("--zoom-w: 1200px");
  });
});
