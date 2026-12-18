// The media picker narrows the library (OPENBRAIN-71): to this chapter, by
// kind and by a search over title, key and caption.
import { afterEach, describe, expect, it } from "vitest";
import { mount, flushPromises } from "@vue/test-utils";
import { ref } from "vue";
import MediaPicker from "../MediaPicker.vue";

const media = [
  {
    id: "img-here",
    title: "Starburst amacrine cell",
    media_type: "image",
    image_file_url: "GABAergic",
  },
  {
    id: "img-there",
    title: "Cortisol curve",
    media_type: "image",
    image_file_url: "cortisol",
    config: { caption: "Stress hormones over a day" },
  },
  {
    id: "anim-here",
    title: "Lateral organization",
    media_type: "lottie",
    animation_key: "animationLatteralOrganization",
  },
  {
    id: "anim-there",
    title: "HPA axis",
    media_type: "lottie",
    animation_key: "animationHpaAxis",
  },
  { id: "vid-there", title: "Glaucoma", media_type: "video" },
  {
    id: "yt-there",
    title: "A retina dissection",
    media_type: "youtube",
    youtube_id: "abc",
  },
  {
    id: "gallery-there",
    title: "Plates",
    media_type: "image",
    image_file_url: "plate-1",
    config: {
      images: [{ src: "plate-2", alt: "Golgi's drawing of a neuron" }],
    },
  },
];
const FIGURES = ["lottie", "video", "youtube"];
const HERE = ["img-here", "anim-here"];

let wrapper;
afterEach(() => wrapper?.unmount());

function open(props = {}, options = {}) {
  wrapper = mount(MediaPicker, {
    props: { open: true, media, ...props },
    attachTo: document.body,
    ...options,
  });
  return wrapper;
}
const dialog = () => document.body.querySelector('[role="dialog"]');
const titles = () =>
  [...dialog().querySelectorAll(".mp-title")].map((el) => el.textContent);
const status = () =>
  dialog().querySelector('[role="status"]').textContent.replace(/\s+/g, " ");
const button = (text) =>
  [...dialog().querySelectorAll("button")].find((b) =>
    b.textContent.replace(/\s+/g, " ").trim().startsWith(text)
  );
async function type(text) {
  const input = dialog().querySelector(".mp-search input");
  input.value = text;
  input.dispatchEvent(new Event("input"));
  await flushPromises();
}

describe("MediaPicker", () => {
  it("applies an in-memory search before a quick click can select a stale result", async () => {
    open({ types: ["image"] });
    await type("Cortisol");
    dialog().querySelector(".mp-item").click();
    expect(wrapper.emitted("pick")[0][0].id).toBe("img-there");
  });
  it("waits for media before picking the initial scope", async () => {
    open({ types: ["image"], chapterIds: HERE, loading: true, media: [] });
    expect(status()).toContain("Loading figures");
    await wrapper.setProps({ loading: false, media });
    expect(titles()).toEqual(["Starburst amacrine cell"]);
  });
  it("lists the whole library when it isn't told the chapter", async () => {
    open({ types: ["image"] });
    await flushPromises();
    expect(titles()).toEqual([
      "Starburst amacrine cell",
      "Cortisol curve",
      "Plates",
    ]);
    expect(dialog().querySelector('[role="radiogroup"]')).toBeNull();
    expect(status()).toContain("3 items.");
  });

  it("opens on this chapter's media, with the rest one press away", async () => {
    open({ types: ["image"], chapterIds: HERE });
    await flushPromises();
    expect(titles()).toEqual(["Starburst amacrine cell"]);
    expect(status()).toContain("1 item in this chapter.");
    const all = button("All chapters (3)");
    expect(button("This chapter (1)").getAttribute("aria-checked")).toBe(
      "true"
    );
    all.click();
    await flushPromises();
    expect(titles()).toHaveLength(3);
    expect(dialog().querySelector(".mp-item .mp-meta").textContent).toContain(
      "this chapter"
    );
  });

  it("takes the chapter from the editor around it", async () => {
    open(
      { types: ["image"] },
      { global: { provide: { chapterMediaIds: ref(new Set(HERE)) } } }
    );
    await flushPromises();
    expect(titles()).toEqual(["Starburst amacrine cell"]);
  });

  it("has no chapter switch when the chapter has none of what's offered", async () => {
    open({ types: ["video", "youtube"], chapterIds: HERE });
    await flushPromises();
    expect(dialog().querySelector('[role="radiogroup"]')).toBeNull();
    expect(titles()).toEqual(["Glaucoma", "A retina dissection"]);
  });

  it("counts the current choice as this chapter's", async () => {
    open({ types: FIGURES, chapterIds: HERE, currentId: "vid-there" });
    await flushPromises();
    expect(titles()).toEqual(["Lateral organization", "Glaucoma"]);
    const current = dialog().querySelector('[aria-current="true"]');
    expect(current.textContent).toContain("Glaucoma");
  });

  it("filters by kind, with counts, when more than one kind is offered", async () => {
    open({ types: FIGURES });
    await flushPromises();
    const chips = dialog().querySelector('[aria-label="Kind of media"]');
    expect(chips.getAttribute("role")).toBe("group");
    expect(chips.textContent.replace(/\s+/g, " ")).toMatch(
      /All\s*4.*Animations\s*2.*Videos\s*2/
    );
    expect(chips.textContent).not.toContain("Images");
    button("Videos").click();
    await flushPromises();
    expect(titles()).toEqual(["Glaucoma", "A retina dissection"]);
    expect(button("Videos").getAttribute("aria-pressed")).toBe("true");
    expect(status()).toContain("2 items found.");
  });

  it("shows no kind chips for a single kind", async () => {
    open({ types: ["image"] });
    await flushPromises();
    expect(dialog().querySelector('[aria-label="Kind of media"]')).toBeNull();
  });

  it("searches titles, keys, captions and frame descriptions", async () => {
    open({ types: ["image", ...FIGURES] });
    await flushPromises();
    expect(
      dialog().querySelector(".mp-search input").getAttribute("aria-label")
    ).toBe("Search the library");
    await type("hormones");
    expect(titles()).toEqual(["Cortisol curve"]);
    await type("golgi");
    expect(titles()).toEqual(["Plates"]);
    await type("HpaAxis");
    expect(titles()).toEqual(["HPA axis"]);
  });

  it("says when the match is in another chapter, and goes there", async () => {
    open({ types: ["image"], chapterIds: HERE });
    await flushPromises();
    await type("cortisol");
    expect(titles()).toEqual([]);
    expect(dialog().textContent).toContain("Nothing in this chapter matches.");
    button("Show 1 more from other chapters").click();
    await flushPromises();
    expect(titles()).toEqual(["Cortisol curve"]);
  });

  it("says when nothing matches anywhere", async () => {
    open({ types: ["image"], chapterIds: HERE });
    await flushPromises();
    await type("zebrafish");
    expect(dialog().textContent).toContain("Nothing in the library matches.");
    expect(button("Show")).toBeUndefined();
  });

  it("starts again on this chapter each time it opens", async () => {
    open({ types: ["image"], chapterIds: HERE });
    await flushPromises();
    button("All chapters").click();
    await flushPromises();
    await wrapper.setProps({ open: false });
    await wrapper.setProps({ open: true });
    await flushPromises();
    expect(titles()).toEqual(["Starburst amacrine cell"]);
  });

  it("picks what is pressed", async () => {
    open({ types: ["image"], chapterIds: HERE });
    await flushPromises();
    dialog().querySelector(".mp-item").click();
    expect(wrapper.emitted("pick")[0][0].id).toBe("img-here");
  });
});
