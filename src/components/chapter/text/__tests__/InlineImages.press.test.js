/*
 * An image set in the text column of the two-column reader is pressed to
 * open it full screen (OPENBRAIN-82; Maura, 8 Dec: "make the image itself
 * clickable to go full screen"). Below 1024px the figure shell does this.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import InlineImages from "../InlineImages.vue";
import { READER_NARROW_QUERY } from "@/helper/readerLayout";

vi.mock("gsap/ScrollTrigger", () => ({
  default: { refresh: vi.fn() },
}));

const PARAGRAPH = {
  id: "p1",
  img: "absorption-spectra",
  imgAlt: "Four curves, one for each photoreceptor",
  imgCap: "The normalized absorption spectra of rod and cone photoreceptors.",
};
const NUMBERED = { ...PARAGRAPH, imgNumber: 9, imgTitle: "Absorption spectra" };

const stubs = {
  Transition: true,
  DemoModal: {
    props: ["show", "title", "ground"],
    template:
      '<div v-if="show" class="stub-dialog" :data-title="title" :data-ground="ground"><slot /></div>',
  },
  FigureImages: {
    props: ["images", "caption", "label", "title", "large"],
    template:
      '<div class="stub-viewer" :data-label="label" :data-large="large"><img :src="images[0].src" /><p>{{ caption }}</p></div>',
  },
};

let wrapper;
const realMatchMedia = window.matchMedia;
async function mountImage(paragraph, { narrow = false, ground } = {}) {
  window.matchMedia = (query) => ({
    matches: query === READER_NARROW_QUERY ? narrow : false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
  });
  const reader = document.createElement("div");
  reader.className = "chapter-reader";
  const pane = document.createElement("div");
  pane.className = "figure-pane";
  if (ground) pane.dataset.ground = ground;
  const column = document.createElement("div");
  reader.append(pane, column);
  document.body.append(reader);
  wrapper = mount(InlineImages, {
    props: { paragraph },
    attachTo: column,
    global: { stubs },
  });
  await flushPromises();
  return wrapper;
}
const picture = () => wrapper.find(".ii-zoom");
const dialog = () => wrapper.find(".stub-dialog");

afterEach(() => {
  wrapper?.unmount();
  wrapper = null;
  document.body.innerHTML = "";
  window.matchMedia = realMatchMedia;
});

describe("InlineImages: the picture in the two-column reader", () => {
  it("has a named button over it, and keeps its own description", async () => {
    await mountImage(NUMBERED);
    expect(picture().element.tagName).toBe("BUTTON");
    expect(picture().attributes("type")).toBe("button");
    expect(picture().attributes("aria-label")).toBe(
      "Open Figure 9 full screen"
    );
    // Over the picture, not around it.
    expect(picture().find("img").exists()).toBe(false);
    const img = wrapper.get(".ii-art img");
    expect(img.attributes("alt")).toBe(PARAGRAPH.imgAlt);
    expect(img.element.nextElementSibling).toBe(picture().element);
  });

  it("is named by its title, or plainly, when it has no number", async () => {
    await mountImage({ ...PARAGRAPH, imgTitle: "The fovea" });
    expect(picture().attributes("aria-label")).toBe(
      "Open The fovea full screen"
    );
    wrapper.unmount();
    document.body.innerHTML = "";
    await mountImage(PARAGRAPH);
    expect(picture().attributes("aria-label")).toBe(
      "Open the image full screen"
    );
  });

  it("opens the book's viewer with the caption, on the chapter's ground", async () => {
    await mountImage(NUMBERED, { ground: "paper" });
    expect(dialog().exists()).toBe(false);
    await picture().trigger("click");
    expect(dialog().attributes("data-title")).toBe(
      "FIG 09: Absorption spectra"
    );
    expect(dialog().attributes("data-ground")).toBe("paper");
    const viewer = dialog().get(".stub-viewer");
    expect(viewer.attributes("data-label")).toBe("FIG 09");
    expect(viewer.attributes("data-large")).toBeDefined();
    expect(viewer.get("p").text()).toBe(PARAGRAPH.imgCap);
    expect(viewer.get("img").attributes("src")).toBe(
      wrapper.get(".ii-art img").attributes("src")
    );
  });

  it("is dark where the chapter's pane is dark", async () => {
    await mountImage(PARAGRAPH);
    await picture().trigger("click");
    expect(dialog().attributes("data-ground")).toBe("dark");
  });

  it("opens from the keyboard, and not when the press ended a drag", async () => {
    await mountImage(PARAGRAPH);
    await picture().trigger("pointerdown", { clientX: 400, clientY: 300 });
    await picture().trigger("click", { clientX: 320, clientY: 296, detail: 1 });
    expect(dialog().exists()).toBe(false);
    // Enter or Space on a button is a click with no pointer (detail 0).
    await picture().trigger("pointerdown", { clientX: 400, clientY: 300 });
    await picture().trigger("click", { clientX: 0, clientY: 0, detail: 0 });
    expect(dialog().exists()).toBe(true);
  });

  it("caps the picture's box as the picture is capped", async () => {
    await mountImage({ ...PARAGRAPH, imgScreenFit: true });
    expect(wrapper.get(".ii-art").classes()).toContain("ii-art--screen-fit");
    wrapper.unmount();
    document.body.innerHTML = "";
    await mountImage(PARAGRAPH);
    expect(wrapper.get(".ii-art").classes()).not.toContain(
      "ii-art--screen-fit"
    );
  });

  it("leaves the press to the figure shell below the two-column reader", async () => {
    await mountImage(PARAGRAPH, { narrow: true });
    expect(wrapper.find("[data-inline-image]").exists()).toBe(true);
    expect(picture().exists()).toBe(false);
  });
});
