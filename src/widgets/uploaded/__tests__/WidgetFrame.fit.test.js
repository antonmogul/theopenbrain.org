import { readFileSync } from "node:fs";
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
  /* OPENBRAIN-83: a frame shrunk to fit the track's height was drawn
     narrower than the track too (RetINaBox: 1060px of 1470). On a rail it
     is laid out wider by the same factor, so the picture spans the track. */
  const railFrame = (props = {}) => {
    const wrapper = mount(WidgetFrame, {
      props: {
        html: "<p>Tool</p>",
        maxHeight: 600,
        fitContent: true,
        ...props,
      },
    });
    const frame = wrapper.get("iframe").element;
    Object.defineProperty(frame, "contentWindow", {
      value: { postMessage: vi.fn() },
    });
    const size = async (height, viewport, contentHeight = height) => {
      window.dispatchEvent(
        new MessageEvent("message", {
          source: frame.contentWindow,
          data: {
            __ob: 1,
            type: "size",
            height,
            contentHeight,
            scrollWidth: viewport,
            viewport,
          },
        })
      );
      await flushPromises();
    };
    return { wrapper, frame, size };
  };

  it("lays a shrunk rail frame out wider, so its picture spans the track", async () => {
    const { wrapper, frame, size } = railFrame();
    expect(frame.style.width).toBe("");
    await size(750, 1200);
    expect(wrapper.attributes("data-widget-scale")).toBe("0.8");
    expect(wrapper.classes()).toContain("widget-box--wide");
    // 125% of the box at 0.8 is the box.
    expect(frame.style.width).toBe("125%");
    expect(frame.style.height).toBe("750px");
    // A report from before the frame was widened decides nothing.
    await size(750, 1200);
    expect(frame.style.width).toBe("125%");
    // At the new width the tool is no taller: it stays wide.
    await size(750, 1500);
    expect(frame.style.width).toBe("125%");
    // Growing later (a taller tab) is the reader's doing, not the width's.
    await size(1100, 1500);
    expect(frame.style.width).toBe("125%");
    expect(wrapper.attributes("data-widget-scale")).toBe("0.8");
    wrapper.unmount();
  });

  it("goes back to the track's width when the wider layout is a taller one", async () => {
    const { wrapper, frame, size } = railFrame();
    await size(750, 1200);
    expect(frame.style.width).toBe("125%");
    // Artwork that grows with its column: 750 became 930 at 1500 wide.
    await size(930, 1500);
    expect(frame.style.width).toBe("");
    expect(wrapper.classes()).not.toContain("widget-box--wide");
    // The shrink that fitted it is kept, and it is not tried again.
    expect(wrapper.attributes("data-widget-scale")).toBe("0.8");
    await size(750, 1200);
    await size(750, 1500);
    expect(frame.style.width).toBe("");
    // A new box is a new decision.
    await wrapper.setProps({ maxHeight: 500 });
    await size(750, 1200);
    expect(wrapper.attributes("data-widget-scale")).toBe("0.667");
    expect(frame.style.width).toBe("149.925%");
    wrapper.unmount();
  });

  it("keeps a tool too tall to show whole wide: it scrolls either way", async () => {
    const { wrapper, frame, size } = railFrame();
    // Two and a half screens: the shrink stops at a half.
    await size(1500, 390);
    expect(wrapper.attributes("data-widget-scale")).toBe("0.5");
    expect(frame.style.width).toBe("200%");
    await size(1400, 780);
    expect(frame.style.width).toBe("200%");
    wrapper.unmount();
  });

  it("gives the frame back its width when it no longer needs shrinking", async () => {
    const { wrapper, frame, size } = railFrame();
    await size(750, 1200);
    expect(frame.style.width).toBe("125%");
    await wrapper.setProps({ maxHeight: 800 });
    expect(frame.style.width).toBe("");
    await size(800, 1200);
    expect(wrapper.attributes("data-widget-scale")).toBeUndefined();
    expect(wrapper.classes()).not.toContain("widget-box--wide");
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

  it("never widens a figure pane's frame, shrunk or not", async () => {
    const wrapper = mount(WidgetFrame, {
      props: { html: "<p>Tool</p>", maxHeight: 600 },
    });
    const frame = wrapper.get("iframe").element;
    window.dispatchEvent(
      new MessageEvent("message", {
        source: frame.contentWindow,
        data: { __ob: 1, type: "size", height: 750, viewport: 500 },
      })
    );
    await flushPromises();
    expect(wrapper.attributes("data-widget-scale")).toBe("0.8");
    expect(wrapper.classes()).not.toContain("widget-box--wide");
    expect(frame.style.width).toBe("");
    wrapper.unmount();
  });
});

/* The box of a shrunk frame must not scroll (OPENBRAIN-83). The frame is
   drawn at the box's height but laid out taller (a transform moves no
   layout), so a box with overflow-y: auto scrolled over the difference: a
   wheel over the pinned RetINaBox moved it 241px up inside its own box
   while the page stood still. happy-dom lays nothing out, so this holds
   the rule itself; scripts/rail-screen-browser.mjs holds it in a browser. */
describe("a shrunk frame's box", () => {
  it("clips instead of scrolling", () => {
    // Paths are from the repo root, as in the other source-reading tests.
    const source = readFileSync("src/widgets/uploaded/WidgetFrame.vue", "utf8");
    const rule = source.match(/\.widget-box--scaled\s*\{([^}]*)\}/)?.[1] || "";
    const overflow = [...rule.matchAll(/overflow\s*:\s*([a-z]+)/g)].map(
      (m) => m[1]
    );
    // hidden for engines without clip, then clip: no scroll container.
    expect(overflow).toEqual(["hidden", "clip"]);
  });
});
