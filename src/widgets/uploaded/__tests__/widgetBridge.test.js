import { beforeAll, describe, expect, it, vi } from "vitest";
import {
  buildWidgetDoc,
  scaleMessage,
  widgetLinkTarget,
} from "../widgetHost.js";

// The bridge itself, run as the frame runs it (OPENBRAIN-79). In this test
// the window is its own parent, so what the bridge posts lands on the spy.
let native = 1;
let posted;
const sent = (type) =>
  posted.mock.calls.map(([m]) => m).filter((m) => m.type === type);
const fromHost = (data) =>
  window.dispatchEvent(new MessageEvent("message", { data }));
const press = (html) => {
  document.body.innerHTML = html;
  const target = document.body.querySelector("[data-press]");
  const click = new MouseEvent("click", { bubbles: true, cancelable: true });
  target.dispatchEvent(click);
  return click;
};

beforeAll(() => {
  Object.defineProperty(window, "devicePixelRatio", {
    configurable: true,
    get: () => native,
  });
  posted = vi.spyOn(window.parent, "postMessage").mockImplementation(() => {});
  const doc = buildWidgetDoc("<p>hi</p>");
  // eslint-disable-next-line no-new-func
  new Function(doc.match(/<script>([\s\S]*?)<\/script>/)[1])();
});

describe("a link pressed in an uploaded widget", () => {
  it("asks the host to open a full https address, and stops the frame's own try", () => {
    const click = press(
      '<a href="https://github.com/Trenholm-Lab/RetINaBox" target="_blank"><b data-press>GitHub</b></a>'
    );
    expect(click.defaultPrevented).toBe(true);
    expect(sent("open")).toEqual([
      {
        __ob: 1,
        type: "open",
        url: "https://github.com/Trenholm-Lab/RetINaBox",
      },
    ]);
  });

  it("leaves links inside the widget, other schemes and handled presses alone", () => {
    posted.mockClear();
    for (const href of [
      "#part-2",
      "lesson.html",
      "http://example.org/",
      "javascript:void 0",
      "mailto:someone@example.org",
    ])
      press(`<a href="${href}" data-press>x</a>`);
    press("<button data-press>Not a link</button>");
    document.body.innerHTML =
      '<a href="https://example.org/" data-press>handled</a>';
    const own = document.body.firstChild;
    own.addEventListener("click", (e) => e.preventDefault());
    own.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true })
    );
    expect(sent("open")).toEqual([]);
  });

  it("gives the author OB.open for a link that is not an <a>", () => {
    posted.mockClear();
    window.OB.open("https://example.org/paper.pdf");
    expect(sent("open")).toEqual([
      { __ob: 1, type: "open", url: "https://example.org/paper.pdf" },
    ]);
  });
});

describe("the frame's pixel ratio while the host draws it smaller", () => {
  it("is at least 2, and the widget hears a resize so it redraws its canvases", () => {
    const resized = vi.fn();
    window.addEventListener("resize", resized);
    expect(window.devicePixelRatio).toBe(1);
    fromHost(scaleMessage(0.95));
    expect(window.devicePixelRatio).toBe(2);
    expect(window.OB.scale).toBe(0.95);
    expect(resized).toHaveBeenCalledTimes(1);
    // A second decision at another shrunk size changes nothing to redraw.
    fromHost(scaleMessage(0.9));
    expect(resized).toHaveBeenCalledTimes(1);
    native = 3;
    expect(window.devicePixelRatio).toBe(3);
    native = 1;
    fromHost(scaleMessage(1));
    expect(window.devicePixelRatio).toBe(1);
    expect(window.OB.scale).toBe(1);
    expect(resized).toHaveBeenCalledTimes(2);
    window.removeEventListener("resize", resized);
  });

  it("only ever hears a scale between 0 and 1", () => {
    expect(scaleMessage(0.8)).toEqual({ __ob: 1, type: "scale", scale: 0.8 });
    for (const odd of [1, 1.4, 0, -2, NaN, "abc", null, undefined])
      expect(scaleMessage(odd).scale).toBe(1);
  });
});

describe("widgetLinkTarget", () => {
  it("passes a full https address", () => {
    expect(widgetLinkTarget("https://github.com/a/b/blob/main/x%20y.pdf")).toBe(
      "https://github.com/a/b/blob/main/x%20y.pdf"
    );
  });

  it("refuses everything else", () => {
    for (const bad of [
      "http://example.org/",
      "javascript:alert(1)",
      "data:text/html,<script>1</script>",
      "blob:https://example.org/1",
      "file:///etc/passwd",
      "//example.org/",
      "/dashboard",
      "https://user:secret@example.org/",
      "https://",
      "",
      null,
      undefined,
      { href: "https://example.org/" },
      `https://example.org/${"a".repeat(2100)}`,
    ])
      expect(widgetLinkTarget(bad)).toBeNull();
  });
});

it("opts into named stages and replays the host's current stage to late listeners", () => {
  const listener = vi.fn();
  window.OB.onStep(listener);
  expect(sent("steps-ready")).toHaveLength(1);
  const data = { __ob: 1, type: "step", index: 1, name: "Detail", count: 3 };
  fromHost(data);
  expect(listener).not.toHaveBeenCalled();
  window.dispatchEvent(
    new MessageEvent("message", { data, source: window.parent })
  );
  expect(listener).toHaveBeenCalledWith(1, "Detail", 3);
  const late = vi.fn();
  window.OB.onStep(late);
  expect(late).toHaveBeenCalledWith(1, "Detail", 3);
  expect(sent("steps-ready")).toHaveLength(1);
});
