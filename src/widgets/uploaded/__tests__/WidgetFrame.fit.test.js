import { describe, expect, it, vi } from "vitest";
import { mount, flushPromises } from "@vue/test-utils";
import WidgetFrame from "../WidgetFrame.vue";

describe("whole rail widget fitting", () => {
  it("fits nested controls and expands their virtual stage without shrinking repeatedly", async () => {
    const wrapper = mount(WidgetFrame, {
      props: { html: "<p>Tool</p>", maxHeight: 600, fitContent: true },
    });
    const frame = wrapper.get("iframe").element;
    const post = vi.fn();
    Object.defineProperty(frame, "contentWindow", {
      value: { postMessage: post },
    });
    const size = (height, contentHeight) =>
      window.dispatchEvent(
        new MessageEvent("message", {
          source: frame.contentWindow,
          data: {
            __ob: 1,
            type: "size",
            height,
            contentHeight,
            scrollWidth: 1200,
            viewport: 1200,
          },
        })
      );
    size(600, 750);
    await flushPromises();
    expect(wrapper.attributes("data-widget-scale")).toBe("0.8");
    expect(frame.style.height).toBe("750px");
    expect(
      post.mock.calls.some(
        ([message]) => message.type === "fit" && message.maxHeight === 750
      )
    ).toBe(true);
    size(750, 750);
    await flushPromises();
    expect(wrapper.attributes("data-widget-scale")).toBe("0.8");
    await wrapper.setProps({ maxHeight: 800 });
    size(800, 800);
    await flushPromises();
    expect(wrapper.attributes("data-widget-scale")).toBeUndefined();
    expect(frame.style.height).toBe("800px");
    wrapper.unmount();
  });
  it("keeps normal bands and figure panes on the existing document fit contract", async () => {
    const wrapper = mount(WidgetFrame, {
      props: { html: "<p>Tool</p>", maxHeight: 600 },
    });
    const frame = wrapper.get("iframe").element;
    window.dispatchEvent(
      new MessageEvent("message", {
        source: frame.contentWindow,
        data: { __ob: 1, type: "size", height: 600, contentHeight: 750 },
      })
    );
    await flushPromises();
    expect(wrapper.attributes("data-widget-scale")).toBeUndefined();
    wrapper.unmount();
  });
});
