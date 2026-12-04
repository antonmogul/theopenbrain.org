/*
 * The part a figure starts on reaches its uploaded widget (OPENBRAIN-78):
 * the pane's wrapper (IllustrationWidget) and the in-text one
 * (WidgetBreakout, below 1024px) provide it, and UploadedWidgetEmbed hands
 * it to the frame, which writes it into the widget's document.
 */
import { describe, expect, it, vi } from "vitest";
import { defineComponent, h, inject, ref } from "vue";
import { flushPromises, mount } from "@vue/test-utils";
import { WIDGET_SELECT } from "../widgetHost.js";

const Probe = defineComponent({
  setup() {
    const select = inject(WIDGET_SELECT, ref("none provided"));
    return () => h("i", { "data-probe": select.value });
  },
});
vi.mock("@/widgets/embeds", () => ({
  hasEmbed: () => true,
  embedLoader: () => () => Promise.resolve(Probe),
}));
vi.mock("@/composables/useReaderEvents", () => ({
  useReaderEvents: () => () => {},
}));
vi.mock("../useUploadedWidgets", async (original) => ({
  ...(await original()),
  fetchUploadedWidget: async () => ({
    html: "<html><head></head><body>w</body></html>",
    title: "Retinal cell types",
    ramp: "perc",
  }),
}));

const states = ["Photoreceptors", "Horizontal cells", "Bipolar cells"];
const record = (extra) => ({
  id: "animationRetinalCellTypes2",
  title: "Retinal cell types",
  widgetId: "upload:retina-retinal-cell-types",
  states,
  ...extra,
});

describe("a figure's starting part", () => {
  it("is provided by the pane's widget wrapper from the record", async () => {
    const { default: IllustrationWidget } =
      await import("@/components/chapter/Illus/IllustrationWidget.vue");
    const probe = async (animation) => {
      const wrapper = mount(IllustrationWidget, { props: { animation } });
      await flushPromises();
      return wrapper.find("[data-probe]").attributes("data-probe");
    };
    expect(await probe(record({ set: 2 }))).toBe("bipolar-cells");
    expect(await probe(record({ set: 1 }))).toBe("horizontal-cells");
    // The plain cell-types figure names none: every button starts unpressed.
    expect(await probe(record())).toBe("");
  });

  it("reaches the widget's document through the embed and the frame", async () => {
    const { default: UploadedWidgetEmbed } =
      await import("../UploadedWidgetEmbed.vue");
    const doc = async (select) => {
      const wrapper = mount(UploadedWidgetEmbed, {
        props: { slug: "retina-retinal-cell-types" },
        global: {
          provide: select === undefined ? {} : { [WIDGET_SELECT]: ref(select) },
        },
      });
      await flushPromises();
      return wrapper.find("iframe").attributes("srcdoc");
    };
    expect(await doc("bipolar-cells")).toContain(
      'window.__obSelect="bipolar-cells";'
    );
    expect(await doc("")).not.toContain("__obSelect=");
    expect(await doc(undefined)).not.toContain("__obSelect=");
  });
});
