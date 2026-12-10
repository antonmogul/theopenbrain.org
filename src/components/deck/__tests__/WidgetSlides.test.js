import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { markRaw } from "vue";
import DeckStage from "../DeckStage.vue";
import SlidePreview from "../SlidePreview.vue";
import WidgetSlide from "../slides/WidgetSlide.vue";
import WidgetFrame from "@/widgets/uploaded/WidgetFrame.vue";
import { fetchUploadedWidget } from "@/widgets/uploaded/useUploadedWidgets";
import { chapterOutline, slidesFromOutline } from "@/data/decks/lecture";
import { normalizeSlide, validateDeck } from "@/data/decks/validate";

vi.mock("@/widgets/uploaded/useUploadedWidgets", () => ({
  fetchUploadedWidget: vi.fn(),
}));
vi.mock("@/composables/useChapterCatalog", () => ({
  useChapterCatalog: () => ({
    fetchCatalog: async () => [],
    findBySlug: () => null,
  }),
}));
beforeAll(() => {
  globalThis.ResizeObserver = class {
    constructor(fn) {
      this.fn = fn;
    }
    observe() {
      this.fn([{ contentRect: { width: 1920, height: 900 } }]);
    }
    disconnect() {}
  };
});
let wrapper;
afterEach(() => {
  wrapper?.unmount();
  vi.clearAllMocks();
});
const entry = {
  id: "live",
  label: "Live",
  layout: "widget",
  source: { moduleSlug: "the-retina" },
  props: {
    widgetId: "upload:test",
    title: "Live",
    select: "bipolar",
    still: { src: "/still.png", alt: "Still" },
  },
};
async function stage(status = "published") {
  vi.mocked(fetchUploadedWidget).mockResolvedValue({
    status,
    html: "<button>Change</button>",
    ramp: "fund",
  });
  wrapper = mount(DeckStage, {
    attachTo: document.body,
    props: {
      slides: [entry, { ...entry, id: "second" }].map((e) => ({
        ...e,
        component: markRaw(WidgetSlide),
      })),
      "onUpdate:modelValue": (modelValue) => wrapper.setProps({ modelValue }),
    },
  });
  await flushPromises();
}
describe("live uploaded slides", () => {
  it("mounts only the current frame; leaving destroys it and returning starts fresh", async () => {
    await stage();
    const first = wrapper.find("iframe").element;
    expect(wrapper.findAll("iframe")).toHaveLength(1);
    expect(wrapper.findComponent(WidgetFrame).props()).toMatchObject({
      ramp: "perc",
      select: "bipolar",
      shrinkToFit: true,
      fitContent: true,
      fullScreen: false,
      escapeToHost: true,
    });
    expect(wrapper.find("iframe").attributes("srcdoc")).toContain(
      "window.__obEscape=true;"
    );
    expect(wrapper.find("iframe").attributes("srcdoc")).not.toContain(
      "window.__obFull=true;"
    );
    await wrapper.setProps({ modelValue: 1 });
    await flushPromises();
    expect(first.isConnected).toBe(false);
    expect(wrapper.findAll("iframe")).toHaveLength(1);
    await wrapper.setProps({ modelValue: 0 });
    await flushPromises();
    expect(wrapper.find("iframe").element).not.toBe(first);
  });
  it("accepts Escape only from its own bridge and returns focus for arrow navigation", async () => {
    await stage();
    const frame = wrapper.find("iframe").element;
    frame.focus();
    window.dispatchEvent(
      new MessageEvent("message", {
        source: window,
        data: { __ob: true, type: "escape" },
      })
    );
    expect(document.activeElement).toBe(frame);
    window.dispatchEvent(
      new MessageEvent("message", {
        source: frame.contentWindow,
        data: { __ob: true, type: "escape" },
      })
    );
    await flushPromises();
    expect(document.activeElement).toBe(wrapper.element);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }));
    await flushPromises();
    expect(wrapper.props("modelValue")).toBe(1);
  });
  it("never navigates on widget taps and replaces the frame with a still for print", async () => {
    await stage();
    await wrapper
      .find("iframe")
      .trigger("pointerup", { pointerType: "touch", clientX: 1900 });
    expect(wrapper.emitted("update:modelValue")).toBeUndefined();
    window.dispatchEvent(new Event("beforeprint"));
    await flushPromises();
    expect(wrapper.find("iframe").exists()).toBe(false);
    window.dispatchEvent(new Event("afterprint"));
    await flushPromises();
    expect(wrapper.findAll("iframe")).toHaveLength(1);
  });
  it.each(["draft", undefined])(
    "shows a still for an unavailable upload (%s)",
    async (status) => {
      await stage(status === undefined ? "missing" : status);
      expect(wrapper.find("iframe").exists()).toBe(false);
      expect(wrapper.find("img").attributes("src")).toBe("/still.png");
    }
  );
  it("does not fetch in a preview", async () => {
    wrapper = mount(SlidePreview, { props: { entry, thumb: true } });
    await flushPromises();
    expect(fetchUploadedWidget).not.toHaveBeenCalled();
    expect(wrapper.find("iframe").exists()).toBe(false);
  });
  it.each([
    "retinabox",
    "upload:",
    "upload:Bad",
    "upload:../x",
    `upload:${"a".repeat(81)}`,
  ])("rejects %s in validation and normalization", (widgetId) => {
    const invalid = { ...entry, props: { ...entry.props, widgetId } };
    expect(validateDeck([invalid]).some((p) => p.code === "E_WIDGET")).toBe(
      true
    );
    expect(() => normalizeSlide(invalid)).toThrow(/upload:/);
  });
  it.each(["upload:retina-direction-selectivity", "retinabox", "upload:Bad"])(
    "only picks valid uploads live (%s)",
    (widgetId) => {
      const rows = {
        module: { slug: "the-retina" },
        sections: [{ id: 1, title: "Retina" }],
        paragraphs: [
          {
            id: "p",
            section_id: 1,
            animation_id: "a",
            content: { blocks: [{ type: "widget", widgetId }] },
          },
        ],
        animations: [
          {
            id: "a",
            animation_key: widgetId.replace("upload:", "widget-upload:"),
            title: "Cells",
            states: ["All", "Bipolar"],
            config: {
              set: 1,
              figureNumber: 3,
              caption: "Legend",
              credit: "Author",
            },
          },
        ],
      };
      const outline = chapterOutline(rows, {
        widgetThumbs: { [widgetId]: "/still.png" },
      });
      const slides = slidesFromOutline(
        outline,
        outline.sections[0].items.map((i) => i.key),
        { dividers: false }
      );
      expect(slides.map((s) => s.layout)).toEqual(
        widgetId === "upload:retina-direction-selectivity"
          ? ["widget", "widget"]
          : ["image", "image"]
      );
      if (slides[0].layout === "widget")
        expect(slides[0].props).toMatchObject({
          select: "bipolar",
          eyebrow: "Figure 3",
          caption: "Legend",
          credit: "Author",
          still: { src: "/still.png" },
        });
    }
  );
});
