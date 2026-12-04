import { afterEach, describe, expect, it, vi } from "vitest";
import { mount, flushPromises } from "@vue/test-utils";
import WidgetFrame from "../WidgetFrame.vue";

// A link out of an uploaded widget is opened by the book, on the book's
// terms (OPENBRAIN-79): the frame's sandbox opens nothing.
function framed(props = {}) {
  const wrapper = mount(WidgetFrame, {
    props: { html: "<p>Tool</p>", ...props },
  });
  const frame = wrapper.get("iframe").element;
  const post = vi.fn();
  Object.defineProperty(frame, "contentWindow", {
    value: { postMessage: post },
  });
  const say = (data, source = frame.contentWindow) =>
    window.dispatchEvent(
      new MessageEvent("message", { source, data: { __ob: 1, ...data } })
    );
  return { wrapper, frame, post, say };
}
const activation = (isActive) =>
  Object.defineProperty(navigator, "userActivation", {
    configurable: true,
    value: isActive === undefined ? undefined : { isActive },
  });

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  activation(undefined);
});

describe("a link out of an uploaded widget", () => {
  it("opens in a new tab that gets no handle on the book", () => {
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    const { wrapper, say } = framed();
    expect(wrapper.get("iframe").attributes("sandbox")).toBe("allow-scripts");
    say({ type: "open", url: "https://github.com/Trenholm-Lab/RetINaBox" });
    expect(open.mock.calls).toEqual([
      [
        "https://github.com/Trenholm-Lab/RetINaBox",
        "_blank",
        "noopener,noreferrer",
      ],
    ]);
    wrapper.unmount();
  });

  it("opens nothing but https, and nothing a stranger asks for", () => {
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    const { wrapper, say } = framed();
    say({ type: "open", url: "javascript:alert(1)" });
    say({ type: "open", url: "http://example.org/" });
    say({ type: "open", url: "/dashboard" });
    say({ type: "open" });
    say({ type: "open", url: "https://example.org/" }, window);
    expect(open).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it("opens one tab a second", () => {
    vi.useFakeTimers();
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    const { wrapper, say } = framed();
    say({ type: "open", url: "https://example.org/1" });
    say({ type: "open", url: "https://example.org/2" });
    expect(open).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1100);
    say({ type: "open", url: "https://example.org/3" });
    expect(open.mock.calls.map(([url]) => url)).toEqual([
      "https://example.org/1",
      "https://example.org/3",
    ]);
    wrapper.unmount();
  });

  it("opens only on the reader's press, where the browser can say", () => {
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    const { wrapper, say } = framed();
    activation(false);
    say({ type: "open", url: "https://example.org/" });
    expect(open).not.toHaveBeenCalled();
    activation(true);
    say({ type: "open", url: "https://example.org/" });
    expect(open).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });
});

describe("the scale the frame is drawn at", () => {
  it("is told to the widget, shrunk and back", async () => {
    const { wrapper, post, say } = framed({ maxHeight: 600, fitContent: true });
    const scales = () =>
      post.mock.calls.map(([m]) => m).filter((m) => m.type === "scale");
    say({
      type: "size",
      height: 600,
      contentHeight: 750,
      scrollWidth: 1200,
      viewport: 1200,
    });
    await flushPromises();
    expect(wrapper.attributes("data-widget-scale")).toBe("0.8");
    expect(scales().at(-1)).toEqual({ __ob: 1, type: "scale", scale: 0.8 });
    await wrapper.setProps({ maxHeight: 800 });
    say({
      type: "size",
      height: 800,
      contentHeight: 800,
      scrollWidth: 1200,
      viewport: 1200,
    });
    await flushPromises();
    expect(wrapper.attributes("data-widget-scale")).toBeUndefined();
    expect(scales().at(-1)).toEqual({ __ob: 1, type: "scale", scale: 1 });
    wrapper.unmount();
  });
});
