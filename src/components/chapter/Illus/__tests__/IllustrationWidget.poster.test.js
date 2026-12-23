import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import { defineComponent, h, onMounted } from "vue";

// An embed that reports itself unavailable, as an unpublished upload does.
vi.mock("@/widgets/embeds", () => ({
  hasEmbed: (id) => id === "upload:gone",
  embedLoader: () => () =>
    Promise.resolve(
      defineComponent({
        emits: ["unavailable"],
        setup(_, { emit }) {
          onMounted(() => emit("unavailable"));
          return () => h("p", { class: "embed" }, "embed");
        },
      })
    ),
}));
vi.mock("@/composables/useReaderEvents", () => ({
  useReaderEvents: () => () => {},
}));

import IllustrationWidget from "../IllustrationWidget.vue";

const record = {
  id: "animationAttentionV2Fig1",
  title: "The guru and princes by Nandalal Bose",
  figureNumber: 1,
  widgetId: "upload:gone",
  poster: "/publicAssets/images/attention/fig01.jpeg",
  posterAlt: "A painting.",
};
const flush = () => new Promise((r) => setTimeout(r, 0));

describe("IllustrationWidget poster (OPENBRAIN-215)", () => {
  it("shows the poster when the widget has no embed", () => {
    const wrapper = mount(IllustrationWidget, {
      props: { animation: { ...record, widgetId: "upload-not-known" } },
    });
    const img = wrapper.get("img.iw-poster");
    expect(img.attributes("src")).toBe(record.poster);
    expect(img.attributes("alt")).toBe("A painting.");
    expect(wrapper.text()).not.toContain("isn't available");
  });

  it("swaps to the poster when the upload reports itself unavailable", async () => {
    const wrapper = mount(IllustrationWidget, {
      props: { animation: record },
    });
    await flush();
    await flush();
    expect(wrapper.find("img.iw-poster").exists()).toBe(true);
    expect(wrapper.emitted("unavailable")).toBeTruthy();
    expect(wrapper.find(".embed").exists()).toBe(false);
  });

  it("says so, as before, when there is no poster", () => {
    const wrapper = mount(IllustrationWidget, {
      props: {
        animation: { ...record, poster: undefined, widgetId: "nope" },
      },
    });
    expect(wrapper.find("img.iw-poster").exists()).toBe(false);
    expect(wrapper.text()).toContain("isn't available");
  });
});
