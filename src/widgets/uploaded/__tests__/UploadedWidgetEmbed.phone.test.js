import { afterEach, expect, it, vi } from "vitest";
import { mount, flushPromises } from "@vue/test-utils";
import { ref } from "vue";
import UploadedWidgetEmbed from "../UploadedWidgetEmbed.vue";
import {
  WIDGET_PHONE_FIT,
  WIDGET_FIT_CONTENT,
  WIDGET_FIT,
} from "../widgetHost";
import { extractChapter1Meta } from "@/composables/chapterTransform.mjs";
import { blocksToDoc, docToBlocks } from "@/editor/blocks";

const media = vi.hoisted(() => ({ phone: false }));
vi.mock("@/composables/useMediaQuery", async () => {
  const { ref } = await import("vue");
  return { useMediaQuery: () => ref(media.phone) };
});
vi.mock("../useUploadedWidgets", () => ({
  fetchUploadedWidget: async () => ({
    html: "<p>Example</p>",
    title: "Example",
  }),
}));
let wrapper;
afterEach(() => wrapper?.unmount());

it.each([
  [true, "native", false],
  [false, "native", true],
  [true, "", true],
])(
  "phone=%s option=%s keeps shrink/fitContent=%s for any upload",
  async (phone, option, expected) => {
    media.phone = phone;
    wrapper = mount(UploadedWidgetEmbed, {
      props: { slug: "any-author-upload" },
      global: {
        provide: {
          [WIDGET_PHONE_FIT]: ref(option),
          [WIDGET_FIT_CONTENT]: ref(true),
          [WIDGET_FIT]: ref(391),
        },
        stubs: {
          WidgetFrame: {
            name: "WidgetFrame",
            props: ["shrinkToFit", "fitContent", "maxHeight"],
            template: "<div />",
          },
        },
      },
    });
    await flushPromises();
    expect(
      wrapper.findComponent({ name: "WidgetFrame" }).props()
    ).toMatchObject({
      shrinkToFit: expected,
      fitContent: expected,
      maxHeight: 391,
    });
  }
);

it("carries the explicit block option into the reader and preserves it through editing", () => {
  const blocks = [
    { type: "widget", widgetId: "upload:example", phoneFit: "native" },
  ];
  expect(extractChapter1Meta(blocks).widget.phoneFit).toBe("native");
  expect(docToBlocks(blocksToDoc(blocks))).toEqual(blocks);
});
