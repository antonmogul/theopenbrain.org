import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/* Stub the widget loaders so the test never pulls a 1,500-line view into
   happy-dom. The contract under test is when/where a widget mounts, not what
   the widget draws. */
vi.mock("@/widgets/embeds", async () => {
  // Resolve straight to a component: defineAsyncComponent only unwraps
  // `.default` from a real ES-module namespace, and a render function beats
  // a `template:` string under the runtime-only Vue build Vitest uses.
  const { h } = await import("vue");
  const fake = (name) => () =>
    Promise.resolve({
      name,
      setup(_props, { slots }) {
        return () =>
          h("div", { class: "fake-widget" }, [name, slots.actions?.()]);
      },
    });
  const WIDGET_EMBEDS = {
    "color-vision": fake("ColorVision"),
    retinabox: fake("RetINaBox"),
    phrenology: fake("Phrenology"),
  };
  const isUpload = (id) => /^upload:.+/.test(id || "");
  return {
    WIDGET_EMBEDS,
    hasEmbed: (id) =>
      isUpload(id) || Object.prototype.hasOwnProperty.call(WIDGET_EMBEDS, id),
    embedLoader: (id) =>
      isUpload(id) ? fake("Uploaded") : WIDGET_EMBEDS[id] || null,
  };
});

/* Uploaded widgets: "upload:built" is published, anything else isn't yet. */
vi.mock("@/widgets/uploaded/useUploadedWidgets", () => ({
  uploadSlug: (id) =>
    typeof id === "string" && id.startsWith("upload:") ? id.slice(7) : null,
  fetchUploadedWidget: vi.fn(async (slug) =>
    slug === "built" ? { slug, html: "<p>hi</p>" } : null
  ),
}));

/* The stage refreshes ScrollTrigger when its slot height changes; gsap
   itself is not under test here. */
const { refreshSpy } = vi.hoisted(() => ({ refreshSpy: vi.fn() }));
vi.mock("gsap/ScrollTrigger", () => ({ default: { refresh: refreshSpy } }));

import { fetchUploadedWidget } from "@/widgets/uploaded/useUploadedWidgets";
import blocks from "@/__tests__/fixtures/retinaWidgetBlocks.json";
import { transformParagraph } from "@/composables/chapterTransform.mjs";
import WidgetBreakout from "@/components/chapter/text/WidgetBreakout.vue";
import {
  WIDGET_SCROLLABLE,
  WIDGET_PART,
  WIDGET_FIT_CONTENT,
  WIDGET_PHONE_FIT,
} from "@/widgets/uploaded/widgetHost";
import { STAGE_LAYER_ID } from "@/helper/stageLayer";

const RouterLinkStub = {
  props: ["to"],
  template: '<a :href="to" class="router-link-stub"><slot /></a>',
};

function mountBreakout(placement) {
  return mount(WidgetBreakout, {
    props: { placement },
    attachTo: document.body,
    global: {
      // Stub transitions: happy-dom never fires transitionend, so a real
      // <Transition> would keep the closed modal in the DOM.
      stubs: { RouterLink: RouterLinkStub, Transition: true },
    },
  });
}

const breakout = {
  placementId: "retina-color-vision",
  widgetId: "color-vision",
  kind: "breakout",
  title: "Colour vision starts in the retina",
  blurb: "Three pigment classes become the colours we see.",
  credit: "Interactive by Example Author",
  route: "/color-vision",
};

let savedIO;
let savedMatchMedia;
/* A controllable matchMedia: `desktop.matches` decides the breakpoint and
   `desktop.fire(bool)` simulates crossing it. */
const desktop = {
  matches: false,
  listeners: new Set(),
  fire(matches) {
    this.matches = matches;
    for (const fn of this.listeners) fn({ matches });
  },
};
beforeEach(() => {
  savedIO = globalThis.IntersectionObserver;
  // No observer → inline stages mount eagerly, which is what the assertions
  // below need. The observer path is exercised in the browser smoke run.
  globalThis.IntersectionObserver = undefined;
  savedMatchMedia = window.matchMedia;
  desktop.matches = false;
  desktop.listeners.clear();
  window.matchMedia = () => ({
    get matches() {
      return desktop.matches;
    },
    addEventListener: (_, fn) => desktop.listeners.add(fn),
    removeEventListener: (_, fn) => desktop.listeners.delete(fn),
  });
  refreshSpy.mockClear();
  fetchUploadedWidget.mockClear();
});

afterEach(() => {
  globalThis.IntersectionObserver = savedIO;
  window.matchMedia = savedMatchMedia;
  document.body.innerHTML = "";
  document.body.style.overflow = "";
});

function addStageLayer() {
  const container = document.createElement("div");
  container.id = "container";
  const layer = document.createElement("div");
  layer.id = STAGE_LAYER_ID;
  container.appendChild(layer);
  document.body.appendChild(container);
  return layer;
}

describe("WidgetBreakout — breakout card", () => {
  it("renders the card without loading the widget, then mounts it in a wide modal on demand", async () => {
    const wrapper = mountBreakout(breakout);
    await flushPromises();

    const root = wrapper.find("[data-widget-breakout='color-vision']");
    expect(root.exists()).toBe(true);
    expect(root.classes()).toContain("wb--breakout");
    expect(wrapper.text()).toContain("Colour vision starts in the retina");
    expect(wrapper.text()).toContain("Three pigment classes");
    expect(wrapper.text()).not.toContain("Interactive by Example Author");
    expect(document.querySelector(".fake-widget")).toBeNull();
    expect(document.querySelector('[role="dialog"]')).toBeNull();

    const link = wrapper.find("a.router-link-stub");
    expect(link.attributes("href")).toBe("/color-vision");

    const open = wrapper.find("button.wb-btn--primary");
    expect(open.text()).toBe("Open interactive");
    await open.trigger("click");
    await flushPromises();

    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog.classList.contains("demo-panel--wide")).toBe(true);
    // defineAsyncComponent resolves over a few microtasks; wait for it.
    await vi.waitFor(() =>
      expect(document.querySelector(".fake-widget")?.textContent).toBe(
        "ColorVision"
      )
    );

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await flushPromises();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    wrapper.unmount();
  });

  it("is labelled for assistive tech and opts out of highlighting", async () => {
    const wrapper = mountBreakout(breakout);
    await flushPromises();
    const root = wrapper.find("aside");
    expect(root.classes()).toContain("noHighlight");
    const labelledBy = root.attributes("aria-labelledby");
    expect(labelledBy).toBeTruthy();
    expect(wrapper.find(`#${labelledBy}`).text()).toBe(
      "Colour vision starts in the retina"
    );
    wrapper.unmount();
  });
});

describe("WidgetBreakout — inline stage", () => {
  it("fits a rail upload without a duplicate heading or nested viewport", async () => {
    const wrapper = mountBreakout({
      ...breakout,
      widgetId: "upload:built",
      kind: "inline",
      phoneFit: "native",
    });
    await flushPromises();
    expect(wrapper.vm.$.provides[WIDGET_SCROLLABLE].value).toBe(true);
    await wrapper.setProps({ railPart: true });
    await flushPromises();
    expect(wrapper.vm.$.provides[WIDGET_SCROLLABLE].value).toBe(false);
    expect(wrapper.vm.$.provides[WIDGET_FIT_CONTENT].value).toBe(true);
    expect(wrapper.vm.$.provides[WIDGET_PART].value).toBe("");
    expect(wrapper.vm.$.provides[WIDGET_PHONE_FIT].value).toBe("native");
    expect(wrapper.find(".wb-head").exists()).toBe(false);
    const label = wrapper.find(".wb-stage").attributes("aria-labelledby");
    expect(wrapper.find(`[id="${label}"]`).text()).toBe(breakout.title);
    expect(wrapper.find(".fb-screen-hold").exists()).toBe(false);
    expect(wrapper.find(".wb-stage").exists()).toBe(true);
    wrapper.unmount();
  });

  it("mounts the widget in the prose and offers a full-screen escape hatch", async () => {
    const wrapper = mountBreakout({
      ...breakout,
      placementId: "generic-retinabox",
      widgetId: "retinabox",
      kind: "inline",
      title: "RetINaBox",
      route: "/retinabox",
    });
    await flushPromises();

    expect(wrapper.find(".wb--inline").exists()).toBe(true);
    await vi.waitFor(() =>
      expect(wrapper.find(".wb-stage .fake-widget").exists()).toBe(true)
    );
    expect(wrapper.find(".wb-stage .fake-widget").text()).toBe("RetINaBox");
    const full = wrapper.find("button.wb-btn--primary");
    expect(full.text()).toBe("");
    expect(full.attributes("aria-label")).toBe("Full screen");
    expect(full.attributes("title")).toBe("Full screen");
    expect(full.find('svg[aria-hidden="true"]').exists()).toBe(true);

    await full.trigger("click");
    await flushPromises();
    // One instance at a time: the stage yields to the modal while it is open.
    expect(wrapper.find(".wb-stage .fake-widget").exists()).toBe(false);
    await vi.waitFor(() =>
      expect(
        document.querySelector('[role="dialog"] .fake-widget')
      ).not.toBeNull()
    );
    wrapper.unmount();
  });
});

describe("WidgetBreakout — full-bleed stage (OPENBRAIN-37)", () => {
  const inline = {
    ...breakout,
    placementId: "generic-retinabox",
    widgetId: "retinabox",
    kind: "inline",
    title: "RetINaBox",
    route: "/retinabox",
  };

  it("teleports the stage into the reader's stage layer at desktop widths and vacates a same-height slot", async () => {
    const layer = addStageLayer();
    desktop.matches = true;
    const wrapper = mountBreakout(inline);
    await flushPromises();

    const stage = layer.querySelector('[data-widget-stage="retinabox"]');
    expect(stage).not.toBeNull();
    expect(stage.classList.contains("wb-stage--floating")).toBe(true);
    // Out of the clipping column: nothing of the stage remains in the card.
    expect(wrapper.find(".wb-slot .wb-stage").exists()).toBe(false);
    const slot = wrapper.find(".wb-slot");
    expect(slot.classes()).toContain("fb-slot--vacated");
    expect(slot.attributes("style")).toMatch(/height: \d+px/);
    // Geometry: fake rects (happy-dom lays nothing out) and let a resize
    // drive one sync — the slot takes the stage's height and the stage
    // sits at the slot's offset from the layer; ScrollTrigger re-measures.
    // FullBleed (OPENBRAIN-72) positions its own stage box, which wraps the
    // widget's stage.
    const box = stage.closest(".fb-stage");
    expect(box.classList.contains("fb-stage--floating")).toBe(true);
    layer.getBoundingClientRect = () => ({ top: 100, left: 24, height: 0 });
    slot.element.getBoundingClientRect = () => ({ top: 1000, height: 0 });
    box.getBoundingClientRect = () => ({ top: 0, height: 300 });
    window.dispatchEvent(new Event("resize"));
    await flushPromises();
    expect(slot.attributes("style")).toBe("height: 300px;");
    expect(box.style.top).toBe("900px");
    // The viewport edge, not the layer's accidental inset, is the left edge.
    expect(box.style.left).toBe("-24px");
    expect(refreshSpy).toHaveBeenCalledTimes(1);
    // Same height again: no second refresh.
    window.dispatchEvent(new Event("resize"));
    await flushPromises();
    expect(refreshSpy).toHaveBeenCalledTimes(1);
    // The widget still mounts, in the teleported stage, and the modal still
    // takes over from it.
    await vi.waitFor(() =>
      expect(layer.querySelector(".fake-widget")?.textContent).toBe("RetINaBox")
    );
    // The footer travels with the band (OPENBRAIN-112), so its button is in
    // the layer too.
    layer.querySelector("button.wb-btn--primary").click();
    await flushPromises();
    expect(layer.querySelector(".fake-widget")).toBeNull();
    wrapper.unmount();
    // Unmounting removes the teleported stage too.
    expect(layer.querySelector('[data-widget-stage="retinabox"]')).toBeNull();
  });

  it("stays in the card below the breakpoint and moves when the viewport crosses it", async () => {
    const layer = addStageLayer();
    desktop.matches = false;
    const wrapper = mountBreakout(inline);
    await flushPromises();

    expect(wrapper.find(".wb-slot .wb-stage").exists()).toBe(true);
    expect(layer.querySelector(".wb-stage")).toBeNull();

    desktop.fire(true);
    await flushPromises();
    expect(layer.querySelector(".wb-stage--floating")).not.toBeNull();
    expect(wrapper.find(".wb-slot .wb-stage").exists()).toBe(false);

    desktop.fire(false);
    await flushPromises();
    expect(layer.querySelector(".wb-stage")).toBeNull();
    expect(wrapper.find(".wb-slot .wb-stage").exists()).toBe(true);
    expect(wrapper.find(".wb-stage").classes()).not.toContain(
      "wb-stage--floating"
    );
    wrapper.unmount();
  });

  it("is one screen with the pause when the placement is full-screen (OPENBRAIN-147)", async () => {
    const layer = addStageLayer();
    desktop.matches = true;
    // A DB-authored block: inline, no flag of its own, the History
    // placement's id. The flag comes from src/widgets/placements.js.
    const wrapper = mountBreakout({
      placementId: "foundations-phrenology",
      widgetId: "phrenology",
      kind: "inline",
      title: "Explore phrenology",
      blurb: "Click on different parts of the skull.",
      credit: "Interactive by The Open Brain",
      route: "/phrenology",
    });
    await flushPromises();
    const band = layer.querySelector(".wb-body");
    expect(band.classList.contains("wb-body--full")).toBe(true);
    const pause = band.closest(".fb-screen-hold");
    expect(pause).not.toBeNull();
    expect(pause.querySelector(".fb-screen-room")).not.toBeNull();
    // The header is the band's: Stuart's title and line, with no kicker
    // over them: the band is in the chapter's text, not a breakout box
    // (Stuart, 12 Nov; OPENBRAIN-190). Phrenology now owns the legend
    // row and receives the expand action there (OPENBRAIN-48).
    expect(band.querySelector(".wb-title").textContent).toBe(
      "Explore phrenology"
    );
    expect(band.querySelector(".wb-head").classList).toContain("wb-head--full");
    expect(band.querySelector(".wb-kicker")).toBeNull();
    expect(band.querySelector(".wb-foot")).toBeNull();
    const trigger = band.querySelector(".wb-btn--legend");
    // The pane's own expand icon, the four corners (OPENBRAIN-91), not the
    // arrows the band used to draw.
    const paneIcon = readFileSync(
      resolve(__dirname, "../../Illus/IllustrationPlaceholder.vue"),
      "utf8"
    ).match(/class="fig-fs-btn"[\s\S]*?<path d="([^"]+)"/)[1];
    expect(trigger.querySelector("svg path").getAttribute("d")).toBe(paneIcon);
    expect(trigger.querySelector("svg").getAttribute("viewBox")).toBe(
      "0 0 14 14"
    );
    trigger.focus();
    trigger.click();
    await flushPromises();
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    document.querySelector(".demo-close").click();
    await flushPromises();
    const remounted = band.querySelector(".wb-btn--legend");
    expect(remounted).not.toBe(trigger);
    expect(document.activeElement).toBe(remounted);
    // Browser navigation dismisses without sending focus back to a widget
    // the reader may have left. Explicit close still restores it above.
    remounted.click();
    await flushPromises();
    // A popstate with the same URL still belongs to navigation.
    window.dispatchEvent(new Event("popstate"));
    await flushPromises();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).not.toBe(
      band.querySelector(".wb-btn--legend")
    );

    // Small screens keep the full-width viewport treatment.
    desktop.fire(false);
    await flushPromises();
    expect(wrapper.find(".wb-body--full").exists()).toBe(true);
    expect(wrapper.find(".fb-screen-hold").exists()).toBe(true);
    wrapper.unmount();
  });

  it("gives every inline band a viewport and short hold, without a placement flag", async () => {
    const layer = addStageLayer();
    desktop.matches = true;
    const wrapper = mountBreakout(inline);
    await flushPromises();
    expect(layer.querySelector(".wb-body--full")).not.toBeNull();
    expect(layer.querySelector(".fb-screen-hold")).not.toBeNull();
    expect(layer.querySelector(".fb-screen-room")).not.toBeNull();
    wrapper.unmount();
  });

  it("yields reader chrome only while the viewport covers the screen", async () => {
    const layer = addStageLayer();
    desktop.matches = true;
    const wrapper = mountBreakout(inline);
    await flushPromises();
    const screen = layer.querySelector(".fb-screen");
    screen.getBoundingClientRect = () => ({
      width: document.documentElement.clientWidth,
      top: 0,
      bottom: window.innerHeight,
    });
    window.dispatchEvent(new Event("scroll"));
    await flushPromises();
    expect(screen.hasAttribute("data-reader-immersive")).toBe(true);
    screen.getBoundingClientRect = () => ({
      width: document.documentElement.clientWidth,
      top: -100,
      bottom: window.innerHeight - 100,
    });
    window.dispatchEvent(new Event("scroll"));
    await flushPromises();
    expect(screen.hasAttribute("data-reader-immersive")).toBe(false);
    wrapper.unmount();
    expect(document.querySelector("[data-reader-immersive]")).toBeNull();
  });

  it("stays in the card when no stage layer exists (Storybook, other hosts)", async () => {
    desktop.matches = true;
    const wrapper = mountBreakout(inline);
    await flushPromises();
    expect(wrapper.find(".wb-slot .wb-stage").exists()).toBe(true);
    expect(wrapper.find(".wb-stage--floating").exists()).toBe(false);
    wrapper.unmount();
  });

  it("does not measure or refresh after unmount, even with a sync pending", async () => {
    const layer = addStageLayer();
    desktop.matches = true;
    const wrapper = mountBreakout(inline);
    await flushPromises();
    const stage = layer.querySelector(".fb-stage");
    stage.getBoundingClientRect = () => ({ top: 0, height: 480 });
    // Queue a sync (microtask) and unmount before it runs.
    window.dispatchEvent(new Event("resize"));
    wrapper.unmount();
    await flushPromises();
    expect(refreshSpy).not.toHaveBeenCalled();
    expect(layer.children).toHaveLength(0);
  });

  it("never teleports a breakout card", async () => {
    addStageLayer();
    desktop.matches = true;
    const wrapper = mountBreakout(breakout);
    await flushPromises();
    expect(document.querySelector(`#${STAGE_LAYER_ID}`).children).toHaveLength(
      0
    );
    expect(wrapper.find(".wb-slot").exists()).toBe(false);
    wrapper.unmount();
  });
});

describe("WidgetBreakout — unknown widget", () => {
  it("degrades to a message and hides the open button", async () => {
    const wrapper = mountBreakout({
      placementId: "x",
      widgetId: "not-ported",
      kind: "inline",
      title: "Someday",
      route: "",
    });
    await flushPromises();
    expect(wrapper.find(".wb--unavailable").exists()).toBe(true);
    expect(wrapper.text()).toContain("not available in the reader yet");
    expect(wrapper.find("button.wb-btn--primary").exists()).toBe(false);
    expect(wrapper.find("a.router-link-stub").exists()).toBe(false);
    wrapper.unmount();
  });
});

// A marker for a widget still to be built (OPENBRAIN-110).
describe("WidgetBreakout for an uploaded widget", () => {
  const card = (widgetId) => ({
    placementId: "attn-x",
    widgetId,
    kind: "breakout",
    title: "Helmholtz's black room",
  });

  it("says coming soon, with nothing to open, until it is published", async () => {
    const w = mountBreakout(card("upload:attn-helmholtz"));
    await flushPromises();
    expect(w.find(".wb-kicker").text()).toContain("Coming soon");
    expect(w.find(".wb-btn--primary").exists()).toBe(false);
    w.unmount();
  });

  it("opens like any widget once it is published", async () => {
    const w = mountBreakout(card("upload:built"));
    await flushPromises();
    // Nothing over the title: not "Coming soon", and not "Breakout box".
    expect(w.find(".wb-kicker").exists()).toBe(false);
    expect(w.find(".wb-btn--primary").text()).toBe("Open interactive");
    expect(w.find(".wb-title").text()).toBe("Helmholtz's black room");
    expect(w.find(".wb-title").element.closest(".wb-sr")).toBeNull();
    await w.find(".wb-btn--primary").trigger("click");
    await flushPromises();
    expect(
      document.querySelector(".demo-title").classList.contains("sr-only")
    ).toBe(true);
    w.unmount();
  });

  // RetINaBox's Vue port stands in for Stuart's v3 until its migration is
  // pushed (OPENBRAIN-141).
  it("shows the fallback view while the upload isn't published", async () => {
    const w = mountBreakout({
      ...card("upload:retina-retinabox"),
      launchCard: blocks.find((b) => b.placementId === "retina-retinabox")
        .launchCard,
      fallbackWidgetId: "retinabox",
    });
    await w.find(".wb-launch button").trigger("click");
    await flushPromises();
    expect(w.find(".wb-kicker").exists()).toBe(false);
    expect(
      w.find("[data-widget-breakout]").attributes("data-widget-breakout")
    ).toBe("retinabox");
    expect(w.find(".wb-btn--primary").text()).toBe("Open interactive");
    w.unmount();
  });

  // OPENBRAIN-190: Loewi's band on a phone said "Breakout box"; Stuart
  // asked for "Otto's dream experiment". The figure record names it
  // (config.kicker), and IllustrationInline hands it on as the placement's.
  it("says the kicker its placement names, over an upload's own title", async () => {
    const w = mountBreakout({
      placementId: "animationFoundationsLoewiWidget",
      widgetId: "upload:built",
      kind: "inline",
      title: "Loewi's Vagusstoff, 1921",
      kicker: "Otto’s dream experiment",
    });
    await flushPromises();
    expect(w.find(".wb-head").classes()).toContain("wb-head--owned");
    expect(w.find(".wb-kicker").text()).toBe("Otto’s dream experiment");
    expect(w.find(".wb-dot").exists()).toBe(false);
    w.unmount();
  });

  // Stuart, 14 Nov: "I'm not sure we need to label them as 'Breakout box B'
  // etc. … can get removed from penfield widget as well, and other places
  // if there too" (OPENBRAIN-193). The Penfield binder's band sits inside a
  // breakout box and said "Breakout box" over its title; so did every card.
  it("never says 'Breakout box': over a band, in a box or out, or over a card", async () => {
    const band = {
      placementId: "box-penfield",
      widgetId: "upload:built",
      kind: "inline",
      title: "Penfield's case files",
    };
    const loose = mountBreakout(band);
    await flushPromises();
    expect(loose.find(".wb-kicker").exists()).toBe(false);
    loose.unmount();
    const boxed = mount(WidgetBreakout, {
      props: { placement: band },
      attachTo: document.body,
      global: {
        stubs: { RouterLink: RouterLinkStub, Transition: true },
        provide: { breakoutBox: true },
      },
    });
    await flushPromises();
    expect(boxed.find(".wb-kicker").exists()).toBe(false);
    expect(boxed.text()).not.toMatch(/breakout box/i);
    boxed.unmount();
    const plain = mountBreakout(card("upload:built"));
    await flushPromises();
    expect(plain.find(".wb-kicker").exists()).toBe(false);
    expect(plain.text()).not.toMatch(/breakout box/i);
    plain.unmount();
    // A placement can still name its own line.
    const named = mountBreakout({ ...card("upload:built"), kicker: "Try it" });
    await flushPromises();
    expect(named.find(".wb-kicker").text()).toBe("Try it");
    named.unmount();
  });

  it("prefers the upload over its fallback once it is published", async () => {
    const w = mountBreakout({
      ...card("upload:built"),
      fallbackWidgetId: "retinabox",
    });
    await flushPromises();
    expect(
      w.find("[data-widget-breakout]").attributes("data-widget-breakout")
    ).toBe("upload:built");
    w.unmount();
  });
});

describe("Retina widget review notes (OPENBRAIN-52)", () => {
  const retina = (id) =>
    transformParagraph({
      content: { blocks: [blocks.find((b) => b.placementId === id)] },
    }).widget;

  it.each(["retina-color-vision", "retina-direction-selectivity"])(
    "%s is a full-screen band with the breakout pause",
    async (id) => {
      const wrapper = mountBreakout(retina(id));
      await flushPromises();
      expect(wrapper.find(".wb--inline").exists()).toBe(true);
      expect(wrapper.find(".fb-screen-hold .wb-body--full").exists()).toBe(
        true
      );
      expect(wrapper.find(".fb-screen-room").exists()).toBe(true);
      wrapper.unmount();
    }
  );

  it("neither fetches nor mounts RetINaBox when it reaches the viewport; the button loads it and keeps keyboard focus", async () => {
    const wrapper = mountBreakout(retina("retina-retinabox"));
    await flushPromises();
    expect(wrapper.find(".wb-launch img").attributes("src")).toContain(
      "retinabox-logo.svg"
    );
    expect(wrapper.find(".wb-launch").text()).toContain("feature detectors");
    expect(fetchUploadedWidget).not.toHaveBeenCalled();
    expect(wrapper.find(".fake-widget").exists()).toBe(false);
    expect(wrapper.find('[aria-label="Full screen"]').exists()).toBe(false);

    await wrapper.find(".wb-launch button").trigger("click");
    await flushPromises();
    expect(fetchUploadedWidget).toHaveBeenCalledWith("retina-retinabox");
    // The unpublished-upload path still honours the original Vue fallback.
    await vi.waitFor(() =>
      expect(wrapper.find(".fake-widget").text()).toBe("RetINaBox")
    );
    expect(document.activeElement).toBe(wrapper.find(".wb-stage").element);
    expect(wrapper.find(".wb-launch").exists()).toBe(false);
    wrapper.unmount();
  });

  it("keeps the launch gate on a phone card and mounts the upload only after pressing Load", async () => {
    desktop.matches = true; // useMediaQuery's narrow query
    const wrapper = mountBreakout({
      ...retina("retina-retinabox"),
      widgetId: "upload:built",
    });
    await flushPromises();
    expect(wrapper.find(".wb--breakout").exists()).toBe(true);
    expect(fetchUploadedWidget).not.toHaveBeenCalled();
    await wrapper.find(".wb-launch button").trigger("click");
    await flushPromises();
    expect(fetchUploadedWidget).toHaveBeenCalledWith("built");
    await vi.waitFor(() =>
      expect(
        document.querySelector('[role="dialog"] .fake-widget')?.textContent
      ).toBe("Uploaded")
    );
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await flushPromises();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    wrapper.unmount();
  });
});
