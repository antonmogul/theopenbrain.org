import { describe, expect, it, vi } from "vitest";
import {
  CSP,
  FULLSCREEN_CLOSE_CLEAR,
  answerMotionQueries,
  buildWidgetDoc,
  motionChoiceOf,
  fitHeight,
  fitMessage,
  fitScale,
  fitWidthPercent,
  initialSelectOf,
  staticChecks,
  themeMessage,
  widenedFit,
  widgetSlug,
  widgetTokens,
} from "../widgetHost.js";
import { uploadSlug } from "../useUploadedWidgets.js";
import { embedLoader, hasEmbed } from "../../embeds.js";

// Uploaded widgets run in a sandbox the book builds (OPENBRAIN-105).
describe("buildWidgetDoc", () => {
  it("shares an explicit pane ground with the legacy site family without changing standalone widgets", () => {
    const html = '<html class="tob-site"><head></head><body></body></html>';
    const doc = buildWidgetDoc(html, { paneGround: "rgb(247, 245, 240)" });
    expect(doc).toContain("--ob-pane-ground:rgb(247, 245, 240)");
    expect(doc).toContain('<html class="tob-site" data-ob-pane-ground>');
    expect(buildWidgetDoc(html)).not.toContain("--ob-pane-ground:");
    expect(
      buildWidgetDoc(html, {
        paneGround: "red;}</style><script>bad()</script>",
      })
    ).not.toContain("bad()");
  });
  it("passes a safe authored part to the sandbox without injecting host presentation", () => {
    expect(
      buildWidgetDoc("<html><head></head><body>Source</body></html>", {
        part: "spectrum",
      })
    ).toContain('data-ob-part="spectrum"');
    expect(
      buildWidgetDoc("<html><head></head></html>", { part: 'x" onload="bad' })
    ).not.toContain("data-ob-part=");
    expect(buildWidgetDoc("<html><head></head></html>")).not.toContain(
      "data-ob-part="
    );
  });
  it("waits for an authored Lottie and two paint opportunities before a prewarmed handoff", () => {
    const handlers = {},
      frames = [],
      postMessage = vi.fn();
    const anim = { isLoaded: false };
    const frameWindow = {
      tobWidget: { anim },
      addEventListener: (name, fn) => (handlers[name] = fn),
    };
    const frameDocument = {
      documentElement: document.createElement("html"),
      body: document.createElement("body"),
      addEventListener: vi.fn(),
      querySelector: vi.fn(() =>
        anim.isLoaded
          ? {
              getBoundingClientRect: () => ({
                x: 120,
                y: 60,
                width: 300,
                height: 400,
              }),
              getAttribute: () => "0 0 1920 1920",
            }
          : null
      ),
    };
    const script = buildWidgetDoc("<p>widget</p>", {
      waitForArtwork: true,
    }).match(/<script>([\s\S]*?)<\/script>/)[1];
    new Function(
      "window",
      "document",
      "parent",
      "console",
      "setInterval",
      "requestAnimationFrame",
      script
    )(
      frameWindow,
      frameDocument,
      { postMessage },
      { error: vi.fn() },
      vi.fn(),
      (fn) => frames.push(fn)
    );
    const ready = () =>
      postMessage.mock.calls.some(([m]) => m.type === "ready");
    handlers.load();
    expect(ready()).toBe(false);
    frames.shift()();
    expect(ready()).toBe(false);
    anim.isLoaded = true;
    frames.shift()();
    frames.shift()();
    expect(ready()).toBe(false);
    frames.shift()();
    expect(ready()).toBe(true);
    expect(
      postMessage.mock.calls.find(([m]) => m.type === "ready")[0].artwork
    ).toEqual({
      x: 120,
      y: 60,
      width: 300,
      height: 400,
      viewBox: "0 0 1920 1920",
    });
  });

  it("puts the policy, tokens and bridge first in <head>", () => {
    const doc = buildWidgetDoc(
      '<!doctype html><html><head><title>T</title><script src="https://cdnjs.cloudflare.com/x.js"></script></head><body>hi</body></html>',
      { ramp: "perc" }
    );
    const head = doc.slice(doc.indexOf("<head>"));
    expect(head.indexOf("Content-Security-Policy")).toBeLessThan(
      head.indexOf("<title>")
    );
    expect(head.indexOf("window.OB")).toBeLessThan(
      head.indexOf('src="https://cdnjs')
    );
    expect(doc).toContain("--ob-accent:#39D8BA");
  });

  it("wraps a bare fragment in a document", () => {
    const doc = buildWidgetDoc("<p>hi</p>");
    expect(doc).toMatch(/^<!doctype html><html><head>/);
    expect(doc).toContain("<body><p>hi</p></body>");
  });

  it("marks reduced motion on <html>", () => {
    expect(
      buildWidgetDoc("<html><head></head></html>", { reduceMotion: true })
    ).toMatch(/<html data-ob-reduce-motion>/);
  });

  it("allows no network calls and only the kit's origins", () => {
    expect(CSP).toContain("connect-src 'none'");
    expect(CSP).toContain("https://cdnjs.cloudflare.com");
    expect(CSP).not.toMatch(/script-src[^;]*\*/);
  });

  it.each([false, true])(
    "applies initial explanation preference %s only at load, preserving dismissal on fit/theme",
    (initialExplanation) => {
      const handlers = {};
      const setInfo = vi.fn();
      const frameWindow = {
        addEventListener: (name, handler) => (handlers[name] = handler),
        tobWidget: { setInfo },
      };
      const frameDocument = {
        documentElement: document.createElement("html"),
        body: document.createElement("body"),
        addEventListener: vi.fn(),
      };
      const script = buildWidgetDoc("<p>widget</p>", {
        initialExplanation,
      }).match(/<script>([\s\S]*?)<\/script>/)[1];
      new Function(
        "window",
        "document",
        "parent",
        "console",
        "setInterval",
        script
      )(
        frameWindow,
        frameDocument,
        { postMessage: vi.fn() },
        { error: vi.fn() },
        vi.fn()
      );
      expect(setInfo).not.toHaveBeenCalled();
      handlers.load();
      expect(setInfo).toHaveBeenCalledTimes(initialExplanation ? 1 : 0);
      if (initialExplanation) expect(setInfo).toHaveBeenCalledWith(true);
      setInfo.mockClear();
      handlers.message({ data: fitMessage(844) });
      handlers.message({ data: themeMessage("perc", true) });
      expect(setInfo).not.toHaveBeenCalled();
    }
  );
});

// OPENBRAIN-78: a figure's record says which state it opens in (the 2023
// `set`); an uploaded widget hears it through the bridge and presses that
// button itself, once.
describe("the part a figure starts on", () => {
  const states = ["Photoreceptors", "Horizontal cells", "Bipolar cells"];

  it("names the record's starting state as a slug, or nothing", () => {
    expect(initialSelectOf({ set: 2, states })).toBe("bipolar-cells");
    expect(initialSelectOf({ set: 1, states })).toBe("horizontal-cells");
    for (const record of [
      null,
      {},
      { states },
      { set: 2 },
      { set: 9, states },
      { set: "2", states },
      { set: 0, states: [{ title: "Not a name" }] },
      { set: 0, states: ['"><script>bad()</script>'.repeat(4)] },
    ])
      expect(initialSelectOf(record)).toBe("");
  });

  it("writes only a slug into the widget's document", () => {
    const html = "<html><head></head></html>";
    expect(buildWidgetDoc(html, { select: "bipolar-cells" })).toContain(
      'window.__obSelect="bipolar-cells";'
    );
    for (const select of ["", 'x";alert(1);"', "Bipolar cells", "a".repeat(9)])
      expect(
        buildWidgetDoc(html, { select: `${select}</script>` })
      ).not.toContain("__obSelect=");
    expect(buildWidgetDoc(html)).not.toContain("__obSelect=");
  });

  const load = (select, widget) => {
    const handlers = {};
    const frameWindow = {
      addEventListener: (name, handler) => (handlers[name] = handler),
      tobWidget: widget,
    };
    const script = buildWidgetDoc("<p>widget</p>", { select }).match(
      /<script>([\s\S]*?)<\/script>/
    )[1];
    new Function(
      "window",
      "document",
      "parent",
      "console",
      "setInterval",
      script
    )(
      frameWindow,
      {
        documentElement: document.createElement("html"),
        body: document.createElement("body"),
        addEventListener: vi.fn(),
      },
      { postMessage: vi.fn() },
      { error: vi.fn() },
      vi.fn()
    );
    handlers.load();
    // Later reports never press it again: the reader may have cleared it.
    handlers.message({ data: fitMessage(844) });
    handlers.message({ data: themeMessage("perc", true) });
  };
  const picker = (mode = "single") => ({
    mode,
    items: [
      { label: "Photoreceptors" },
      { label: "Horizontal cells" },
      { label: "<b>Bipolar</b> cells" },
    ],
  });

  it("presses that button through the widget's own picker, once", () => {
    const pick = vi.fn();
    load("bipolar-cells", { pick, picked: -1, config: { picker: picker() } });
    expect(pick).toHaveBeenCalledTimes(1);
    expect(pick).toHaveBeenCalledWith(2);
  });

  it.each([
    ["no part is asked for", "", { picked: -1, config: { picker: picker() } }],
    [
      "the reader's own choice is there",
      "bipolar-cells",
      { picked: 0, config: { picker: picker() } },
    ],
    [
      "the picker shows and hides parts",
      "bipolar-cells",
      { picked: -1, config: { picker: picker("toggle") } },
    ],
    [
      "the widget has no such part",
      "amacrine-cells",
      { picked: -1, config: { picker: picker() } },
    ],
    ["the widget has no picker", "bipolar-cells", { picked: -1, config: {} }],
  ])("presses nothing when %s", (_name, select, widget) => {
    const pick = vi.fn();
    load(select, { ...widget, pick });
    expect(pick).not.toHaveBeenCalled();
  });

  it("leaves a widget without the hook alone", () => {
    expect(() => load("bipolar-cells", undefined)).not.toThrow();
    expect(() => load("bipolar-cells", { config: {} })).not.toThrow();
  });
});

// OPENBRAIN-192: a sandboxed frame only knows the device's motion setting,
// so the reader's own choice in the book has to be answered for it.
describe("the reader's motion choice", () => {
  const widget = `<html><head><style>
    @media (prefers-reduced-motion: reduce){.spin{animation:none}}
    @media (prefers-reduced-motion:no-preference){.spin{animation:spin 1s}}
    @media screen and (PREFERS-REDUCED-MOTION : reduce){.x{transition:none}}
  </style></head><body><script>
    var still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  </script></body></html>`;

  it("reads the choice from the book's <html>", () => {
    const root = (v) => ({
      getAttribute: (k) => (k === "data-reduce-motion" ? v : null),
    });
    expect(motionChoiceOf(root("0"))).toBe("on");
    expect(motionChoiceOf(root("1"))).toBe("off");
    expect(motionChoiceOf(root(null))).toBe(null);
    expect(motionChoiceOf(null)).toBe(null);
  });

  it("answers the widget's queries when the reader asked for animations", () => {
    const doc = answerMotionQueries(widget, "on");
    expect(doc).not.toMatch(/prefers-reduced-motion/i);
    // In styles and in scripts alike: reduce never matches, no-preference always.
    expect(doc).toContain(
      "@media (max-width: 0px) and (min-width: 1px){.spin{animation:none}}"
    );
    expect(doc).toContain("@media (min-width: 0px){.spin{animation:spin 1s}}");
    expect(doc).toContain(
      "@media screen and (max-width: 0px) and (min-width: 1px){.x"
    );
    expect(doc).toContain(
      'matchMedia("(max-width: 0px) and (min-width: 1px)")'
    );
  });

  it("answers them the other way when the reader asked for less", () => {
    const doc = answerMotionQueries(widget, "off");
    expect(doc).toContain("@media (min-width: 0px){.spin{animation:none}}");
    expect(doc).toContain(
      "@media (max-width: 0px) and (min-width: 1px){.spin{animation:spin 1s}}"
    );
  });

  it("leaves the widget alone while the book follows the device", () => {
    expect(answerMotionQueries(widget, null)).toBe(widget);
    expect(buildWidgetDoc(widget)).toContain(
      "@media (prefers-reduced-motion: reduce){.spin"
    );
    expect(buildWidgetDoc(widget)).not.toContain('window.__obMotion="');
  });

  it("tells the bridge, which keeps its own query to the device", () => {
    const doc = buildWidgetDoc(widget, { motionChoice: "on" });
    expect(doc).toContain('window.__obMotion="on";');
    // The bridge is the book's code: its device query is not rewritten,
    // it consults __obMotion first.
    expect(doc).toContain(
      'window.__obMotion==="on"?false:!!(window.matchMedia&&matchMedia("(prefers-reduced-motion: reduce)").matches)'
    );
    expect(doc).not.toContain("@media (prefers-reduced-motion: reduce){.spin");
    const off = buildWidgetDoc(widget, {
      motionChoice: "off",
      reduceMotion: true,
    });
    expect(off).toContain('window.__obMotion="off";');
    expect(off).toMatch(/<html data-ob-reduce-motion>/);
    // Anything else is not a choice.
    expect(buildWidgetDoc(widget, { motionChoice: "x" })).not.toContain(
      'window.__obMotion="'
    );
  });
});

describe("staticChecks", () => {
  const byId = (checks) => Object.fromEntries(checks.map((c) => [c.id, c.ok]));

  it("passes a widget made to the kit", () => {
    const html = `<title>Field</title><style>:root{--a:var(--ob-accent,#39D8BA)}
      @media (prefers-reduced-motion: reduce){*{animation:none}}</style>
      <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans">`;
    expect(byId(staticChecks(html))).toEqual({
      size: true,
      outside: true,
      network: true,
      tokens: true,
      motion: true,
      title: true,
    });
  });

  it("flags outside hosts, network calls and missing basics", () => {
    const html = `<script src="https://unpkg.com/d3"></script><script>fetch("/api")</script>`;
    const c = byId(staticChecks(html));
    expect(c.outside).toBe(false);
    expect(c.network).toBe(false);
    expect(c.tokens).toBe(false);
    expect(c.title).toBe(false);
  });
});

describe("tokens and ids", () => {
  it("colours the accent by subject, defaulting to Fundamentals", () => {
    expect(widgetTokens("lear")["--ob-accent"]).toBe("#FF3351");
    expect(widgetTokens("nope")["--ob-accent"]).toBe("#8D4CF6");
    // readable text on the accent: dark on the light teal, white on violet
    expect(widgetTokens("perc")["--ob-on-accent"]).toBe("#1c1c1c");
    expect(widgetTokens("fund")["--ob-on-accent"]).toBe("#ffffff");
    expect(themeMessage("perc", true)).toMatchObject({
      __ob: 1,
      type: "theme",
      ramp: "perc",
      reduceMotion: true,
    });
  });

  it("slugs titles and reads upload ids", () => {
    expect(widgetSlug("ON-centre receptive field!")).toBe(
      "on-centre-receptive-field"
    );
    expect(widgetSlug("")).toBe("widget");
    expect(uploadSlug("upload:lateral-inhibition")).toBe("lateral-inhibition");
    expect(uploadSlug("retinabox")).toBeNull();
  });

  it("embeds an upload by id, alongside the built-in views", () => {
    expect(hasEmbed("upload:lateral-inhibition")).toBe(true);
    expect(hasEmbed("upload:")).toBe(false);
    expect(hasEmbed("retinabox")).toBe(true);
    expect(typeof embedLoader("upload:x")).toBe("function");
    expect(embedLoader("nope")).toBeNull();
  });
});

// In the figure pane the frame is told its height (OPENBRAIN-148): the
// Loewi widget's controls were cut off on a 900px-tall screen because the
// widget sized its scene to the frame, which it could then grow past.
describe("fitHeight", () => {
  it("follows the widget between 80 and 6000 px when nothing is fixed", () => {
    expect(fitHeight(700)).toBe(700);
    expect(fitHeight(10)).toBe(80);
    expect(fitHeight(9000)).toBe(6000);
    expect(fitHeight(0)).toBe(240);
    expect(fitHeight(0, { minHeight: 300 })).toBe(300);
  });

  it("fills the measured host even when an older widget reports a shorter height", () => {
    expect(fitHeight(1200, { maxHeight: 776 })).toBe(776);
    expect(fitHeight(500, { maxHeight: 776 })).toBe(776);
    expect(fitHeight(1000.4, { maxHeight: 676.6 })).toBe(677);
  });

  it("starts at the pane's height, not minHeight, so the box doesn't jump", () => {
    expect(fitHeight(0, { minHeight: 240, maxHeight: 776 })).toBe(776);
    expect(fitHeight(0, { minHeight: 240, maxHeight: 0 })).toBe(240);
    expect(fitHeight(0, { minHeight: 240, maxHeight: null })).toBe(240);
  });
});

describe("fitMessage and the bridge's fit handling", () => {
  it("sends a rounded height, or null to release the frame", () => {
    expect(fitMessage(776.4)).toEqual({ __ob: 1, type: "fit", maxHeight: 776 });
    expect(fitMessage(null).maxHeight).toBeNull();
    expect(fitMessage(0).maxHeight).toBeNull();
    expect(fitMessage("abc").maxHeight).toBeNull();
  });

  it("gives the widget OB.maxHeight, --ob-max-height and html[data-ob-fit]", () => {
    const doc = buildWidgetDoc("<p>hi</p>");
    expect(doc).toContain('m.type==="fit"');
    expect(doc).toContain("--ob-max-height");
    expect(doc).toContain("data-ob-fit");
    expect(doc).toContain("onFit:");
    expect(doc).toContain("maxHeight:window.__obFit||null");
  });
});

describe("fitScale", () => {
  it("is 1 when the widget fits or nothing is fixed", () => {
    expect(fitScale(700, 776)).toBe(1);
    expect(fitScale(776, 776)).toBe(1);
    expect(fitScale(900, null)).toBe(1);
    expect(fitScale(0, 776)).toBe(1);
  });

  it("shrinks a taller widget to the box, never under a half", () => {
    expect(fitScale(910, 764)).toBe(0.84);
    expect(fitScale(1552, 776)).toBe(0.5);
    expect(fitScale(4000, 776)).toBe(0.5);
  });
});

/* A shrunk frame that still spans its box (OPENBRAIN-83). */
describe("fitWidthPercent", () => {
  it("is the box's width when the frame is not shrunk", () => {
    expect(fitWidthPercent(1)).toBe(100);
    expect(fitWidthPercent(0)).toBe(100);
    expect(fitWidthPercent(undefined)).toBe(100);
    expect(fitWidthPercent(1.4)).toBe(100);
  });

  it("is wider by what the shrink takes, so the picture is the box's width", () => {
    expect(fitWidthPercent(0.8)).toBe(125);
    expect(fitWidthPercent(0.5)).toBe(200);
    // RetINaBox on a 1470 x 749 laptop: 1470px of track drawn from 2039.
    const percent = fitWidthPercent(0.721);
    expect(percent).toBe(138.696);
    expect((1470 * percent * 0.721) / 100).toBeCloseTo(1470, 1);
  });
});

describe("widenedFit", () => {
  // 863px of tool in a 622px track: shrunk to 0.721, laid out 2039px wide.
  const trial = { before: 1470, scale: 0.721, frameHeight: 863, whole: true };

  it("waits for a report made at the new width", () => {
    expect(widenedFit({ ...trial, viewport: 1470, content: 863 })).toBe("wait");
    expect(widenedFit({ ...trial, viewport: 1700, content: 2000 })).toBe(
      "wait"
    );
    expect(widenedFit({ ...trial, viewport: undefined, content: 863 })).toBe(
      "wait"
    );
  });

  it("keeps the wider layout when the tool still fits the frame", () => {
    expect(widenedFit({ ...trial, viewport: 2039, content: 863 })).toBe("keep");
    // A classic scrollbar's width short of the frame is still the new width.
    expect(widenedFit({ ...trial, viewport: 2024, content: 863 })).toBe("keep");
    // The shrink is rounded: a hair over is not growth.
    expect(widenedFit({ ...trial, viewport: 2039, content: 866 })).toBe("keep");
  });

  it("refuses it when the tool grew with the room", () => {
    expect(widenedFit({ ...trial, viewport: 2039, content: 900 })).toBe(
      "refuse"
    );
  });

  it("keeps it for a tool that never fitted whole", () => {
    expect(
      widenedFit({
        before: 390,
        scale: 0.5,
        frameHeight: 1168,
        whole: false,
        viewport: 780,
        content: 1500,
      })
    ).toBe("keep");
  });

  it("has nothing to judge for a frame that is not shrunk", () => {
    expect(widenedFit({ ...trial, scale: 1, viewport: 1470 })).toBe("keep");
    expect(widenedFit()).toBe("keep");
  });
});

describe("buildWidgetDoc with a fixed height", () => {
  it("lays the widget out for the box from its first paint", () => {
    const doc = buildWidgetDoc("<html><head></head><body>x</body></html>", {
      maxHeight: 776.4,
    });
    expect(doc).toMatch(/<html data-ob-fit>/);
    expect(doc).toContain("--ob-max-height:776px");
    expect(doc).toContain("window.__obFit=776;");
  });

  it("leaves a free frame alone", () => {
    const doc = buildWidgetDoc("<html><head></head><body>x</body></html>");
    expect(doc).not.toMatch(/<html[^>]*data-ob-fit/);
    expect(doc).not.toContain("--ob-max-height:");
    expect(doc).not.toContain("__obFit=");
  });

  it("keeps reduced motion beside it", () => {
    expect(
      buildWidgetDoc("<html><head></head></html>", {
        reduceMotion: true,
        maxHeight: 500,
      })
    ).toMatch(/<html data-ob-reduce-motion data-ob-fit>/);
  });
});

describe("buildWidgetDoc in the full-screen dialog (OPENBRAIN-178)", () => {
  it("tells the widget it is full screen and which corner the Close button covers", () => {
    const doc = buildWidgetDoc("<html><head></head><body>x</body></html>", {
      maxHeight: 900,
      fullScreen: true,
    });
    expect(doc).toMatch(/<html data-ob-fit data-ob-fullscreen>/);
    expect(doc).toContain(`--ob-close-clear:${FULLSCREEN_CLOSE_CLEAR}px`);
    expect(doc).toContain("window.__obFull=true;");
    expect(doc).toContain("fullScreen:!!window.__obFull");
  });

  it("says nothing of it anywhere else", () => {
    const doc = buildWidgetDoc("<html><head></head><body>x</body></html>", {
      maxHeight: 900,
    });
    expect(doc).not.toMatch(/<html[^>]*data-ob-fullscreen/);
    expect(doc).not.toContain("--ob-close-clear:");
    expect(doc).not.toContain("__obFull=true");
    expect(doc).not.toContain("__obEscape=true");
  });

  it("passes Escape from fullscreen or an opted-in slide, only if the widget left it", () => {
    const doc = buildWidgetDoc("<p>hi</p>", { fullScreen: true });
    expect(doc).toContain(
      'if(window.__obFull||window.__obEscape)window.addEventListener("keydown",function(e){if(e.key==="Escape"&&!e.defaultPrevented)post({type:"escape"})})'
    );
  });
});
