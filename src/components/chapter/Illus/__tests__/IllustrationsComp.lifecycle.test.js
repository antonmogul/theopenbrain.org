import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { shallowMount, flushPromises } from "@vue/test-utils";

const fixtures = vi.hoisted(() => ({
  triggers: [],
  store: null,
  fetch: vi.fn(),
}));
vi.mock("@/stores", async () => {
  const { reactive } = await import("vue");
  fixtures.store = reactive({ isScrolling: false, animationActive: false });
  return { useGeneral: () => fixtures.store };
});
vi.mock("@/composables/useAnimations", async () => {
  const { ref } = await import("vue");
  return {
    useAnimations: () => ({
      animations: ref([
        { id: "animationFoundationsFig1", mediaType: "image" },
        { id: "animationFoundationsFig2", mediaType: "image" },
        // A key the chapter editor made: no "animation" prefix.
        { id: "image-ab12", mediaType: "image", imageUrl: "/up/ab12.jpg" },
        { id: "animationRetinalCircuitsTransition" },
        {
          id: "widget-upload:retina-center-surround",
          widgetId: "upload:retina-center-surround",
        },
      ]),
      fetchAnimations: fixtures.fetch,
    }),
  };
});
vi.mock("gsap/ScrollTrigger", () => ({
  default: {
    create: vi.fn((vars) => {
      const trigger = {
        vars,
        trigger: vars.trigger,
        kill: vi.fn(),
        isActive: false,
      };
      fixtures.triggers.push(trigger);
      return trigger;
    }),
    refresh: vi.fn(),
    update: vi.fn(),
    getAll: () => fixtures.triggers,
  },
}));
vi.mock("@/helper/chapterDebug", () => ({
  clog: vi.fn(),
  cgroup: vi.fn(),
  announce: vi.fn(),
}));
import IllustrationsComp from "../IllustrationsComp.vue";
import ScrollTrigger from "gsap/ScrollTrigger";
import { lockReaderScroll } from "@/helper/readerScrollLock";

const wrappers = [];
const mountPane = (options = {}) => {
  const wrapper = shallowMount(IllustrationsComp, options);
  wrappers.push(wrapper);
  return wrapper;
};
const toggle = (trigger, isActive) => {
  trigger.isActive = isActive;
  trigger.vars.onToggle({ trigger: trigger.trigger, isActive });
};
async function settle() {
  await flushPromises();
  await vi.advanceTimersByTimeAsync(500);
}
beforeEach(() => {
  vi.restoreAllMocks();
  fixtures.triggers.length = 0;
  ScrollTrigger.refresh.mockClear();
  fixtures.fetch.mockReset().mockResolvedValue([]);
  fixtures.store.animationActive = false;
  vi.useFakeTimers();
  document.body.innerHTML = `<div id="container">
    <span id="triggerAnimationFoundationsFig1" class="animationTrigger"></span>
    <span id="triggerAnimationFoundationsFig2" class="animationTrigger"></span>
    <div data-breakout-box="humours"><span id="triggerAnimationHumours" class="animationTrigger animationScrollAnchor"></span></div>
    <div data-breakout-box="comparative"><span id="triggerAnimationComparative" class="animationTrigger"></span></div>
    <div data-breakout-box="descartes"><span id="triggerAnimationDescartes" class="animationTrigger"></span></div>
  </div>`;
});
afterEach(() => {
  wrappers.splice(0).forEach((wrapper) => wrapper.unmount());
  vi.useRealTimers();
  delete document.fullscreenElement;
  document.body.innerHTML = "";
});

describe("reader figure lifecycle", () => {
  it("prepares chapter handoffs before activation and seeks retained entrances on every pass", async () => {
    vi.spyOn(window, "matchMedia").mockReturnValue({
      matches: true,
      addEventListener() {},
      removeEventListener() {},
    });
    document
      .querySelector("#container")
      .insertAdjacentHTML(
        "beforeend",
        '<span id="triggerAnimationRetinalCircuitsTransition" class="animationTrigger"></span><span id="triggerwidget-upload:retina-center-surround" class="animationTrigger"></span>'
      );
    const pane = mountPane();
    await settle();
    const sequence = pane.findComponent({ name: "TransitionWidgetSequence" });
    expect(sequence.exists()).toBe(true);
    expect(sequence.props("showing")).toBe(false);
    expect(sequence.attributes("style") || "").not.toContain("display: none");
    const trigger = fixtures.triggers.find(
      (t) => t.trigger.id === "triggerAnimationRetinalCircuitsTransition"
    );
    const instance = sequence.vm;
    for (let pass = 0; pass < 2; pass++) {
      toggle(trigger, true);
      trigger.vars.onUpdate({ progress: 0.35 });
      await flushPromises();
      expect(sequence.props("showing")).toBe(true);
      expect(sequence.props("progress")).toBe(0.35);
      toggle(trigger, false);
      await flushPromises();
      expect(sequence.vm).toBe(instance);
      expect(sequence.props("showing")).toBe(false);
    }
  });

  it("keeps the same shell mounted from a section card into its first figure and back", async () => {
    vi.spyOn(window, "matchMedia").mockReturnValue({
      matches: true,
      addEventListener() {},
      removeEventListener() {},
    });
    document
      .querySelector("#container")
      .insertAdjacentHTML(
        "beforeend",
        '<span id="triggerAnimationimage-ab12" class="animationTrigger"></span>'
      );
    const id = "image-ab12";
    const pane = mountPane({
      props: { sectionHandoff: { windows: [{ id, start: -100, end: 100 }] } },
    });
    await settle();
    const shell = () => pane.findComponent({ name: "IllustrationPlaceholder" });
    const instance = shell().vm;
    expect(shell().attributes("data-section-card")).toBe("");
    expect(shell().props("sectionWash")).toBe(true);
    toggle(
      fixtures.triggers.find(
        (t) => t.trigger.id === "triggerAnimationimage-ab12"
      ),
      true
    );
    await flushPromises();
    expect(shell().vm).toBe(instance);
    expect(shell().attributes("data-section-card")).toBeUndefined();
    toggle(
      fixtures.triggers.find(
        (t) => t.trigger.id === "triggerAnimationimage-ab12"
      ),
      false
    );
    await flushPromises();
    expect(shell().vm).toBe(instance);
    expect(shell().attributes("data-section-card")).toBe("");
  });

  // OPENBRAIN-86: the card's window is read live, the trigger's start is
  // ScrollTrigger's rounded one. Between them the still must stay mounted.
  it("holds the card through the pixels between its window's end and the figure's trigger", async () => {
    vi.spyOn(window, "matchMedia").mockReturnValue({
      matches: true,
      addEventListener() {},
      removeEventListener() {},
    });
    document
      .querySelector("#container")
      .insertAdjacentHTML(
        "beforeend",
        '<span id="triggerAnimationimage-ab12" class="animationTrigger"></span>'
      );
    const id = "image-ab12";
    const shell = (pane) =>
      pane.findComponent({ name: "IllustrationPlaceholder" });
    // The window ended 0.4px above the scroll position (0); the trigger
    // has not started.
    const gap = mountPane({
      props: { sectionHandoff: { windows: [{ id, start: -100, end: -0.4 }] } },
    });
    await settle();
    expect(shell(gap).exists()).toBe(true);
    expect(shell(gap).attributes("data-section-card")).toBe("");
    // Well past it, the card is off.
    const past = mountPane({
      props: { sectionHandoff: { windows: [{ id, start: -100, end: -20 }] } },
    });
    await settle();
    expect(shell(past).exists()).toBe(false);
  });

  it("never registers breakout artwork with the pinned figure pane", async () => {
    mountPane();
    await settle();
    expect(fixtures.triggers.map((t) => t.trigger.id)).toEqual([
      "triggerAnimationFoundationsFig1",
      "triggerAnimationFoundationsFig2",
      "container",
    ]);
  });

  it("keeps an overlapping figure active when another exits, in both scroll directions", async () => {
    mountPane();
    await settle();
    const [first, second] = fixtures.triggers;
    toggle(first, true);
    toggle(second, true);
    toggle(first, false);
    expect(fixtures.store.animationActive).toBe(true);
    expect(second.trigger.classList.contains("active")).toBe(true);
    toggle(first, true);
    toggle(second, false);
    expect(fixtures.store.animationActive).toBe(true);
    toggle(first, false);
    expect(fixtures.store.animationActive).toBe(false);
  });

  it("keeps the active pane mounted when fullscreen reflow changes trigger state", async () => {
    const frames = [];
    const raf = vi
      .spyOn(window, "requestAnimationFrame")
      .mockImplementation((fn) => {
        frames.push(fn);
        return frames.length;
      });
    const pane = mountPane();
    await settle();
    const [first] = fixtures.triggers;
    toggle(first, true);
    const video = document.createElement("div");
    video.className = "ve";
    Object.defineProperty(document, "fullscreenElement", {
      configurable: true,
      value: video,
    });
    document.dispatchEvent(new Event("fullscreenchange"));
    toggle(first, false);
    expect(fixtures.store.animationActive).toBe(true);
    // Restoring the viewport makes this paragraph active again.
    first.isActive = true;
    // The chapter's background trigger must never become a figure.
    fixtures.triggers.find((t) => t.trigger.id === "container").isActive = true;
    Object.defineProperty(document, "fullscreenElement", {
      configurable: true,
      value: null,
    });
    document.dispatchEvent(new Event("fullscreenchange"));
    await vi.advanceTimersByTimeAsync(250);
    // The pane exit and fullscreen restoration each schedule frames.
    for (let i = 0; frames.length && i < 10; i++) frames.shift()();
    raf.mockRestore();
    expect(ScrollTrigger.refresh).toHaveBeenCalled();
    expect(fixtures.store.animationActive).toBe(true);
    expect(pane.vm.activeAnimation).toBe("animationfoundationsfig1");
  });

  it("keeps the figure and its dialog mounted while overlay reflow changes triggers", async () => {
    const pane = mountPane();
    await settle();
    const [first] = fixtures.triggers;
    toggle(first, true);
    const release = lockReaderScroll();
    toggle(first, false);
    expect(pane.vm.activeAnimation).toBe("animationfoundationsfig1");
    release();
  });

  it("does not bind to the departing chapter during a route transition", async () => {
    const reader = document.createElement("div");
    reader.className = "chapter-reader";
    reader.innerHTML =
      '<div id="container"><span id="triggerAnimationNewChapter" class="animationTrigger"></span></div>';
    document.body.appendChild(reader);
    mountPane({ attachTo: reader });
    await settle();
    expect(fixtures.triggers.map((t) => t.trigger.id)).toEqual([
      "triggerAnimationNewChapter",
      "container",
    ]);
  });

  it("cancels pending setup when the reader is closed immediately", async () => {
    const pane = mountPane();
    await flushPromises();
    pane.unmount();
    await vi.advanceTimersByTimeAsync(1000);
    expect(fixtures.triggers).toHaveLength(0);
  });

  it("ignores a fetch that finishes after leaving the chapter", async () => {
    let resolve;
    fixtures.fetch.mockImplementationOnce(
      () =>
        new Promise((r) => {
          resolve = r;
        })
    );
    const pane = mountPane();
    pane.unmount();
    resolve([]);
    await settle();
    expect(fixtures.triggers).toHaveLength(0);
  });

  it("refreshes cached positions after reader reflow and late fonts, then detaches", async () => {
    const originalFonts = Object.getOwnPropertyDescriptor(document, "fonts");
    const fonts = new EventTarget();
    fonts.ready = Promise.resolve();
    Object.defineProperty(document, "fonts", {
      configurable: true,
      value: fonts,
    });
    const disconnect = vi.fn();
    let resized;
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback) {
          resized = callback;
        }
        observe() {}
        disconnect() {
          disconnect();
        }
      }
    );
    try {
      const pane = mountPane();
      await settle();
      await vi.advanceTimersByTimeAsync(1);
      ScrollTrigger.refresh.mockClear();
      resized([{ contentRect: { width: 600, height: 3000 } }]);
      fonts.dispatchEvent(new Event("loadingdone"));
      await vi.advanceTimersByTimeAsync(1);
      expect(ScrollTrigger.refresh).toHaveBeenCalledTimes(1);
      resized([{ contentRect: { width: 600, height: 3000 } }]);
      await vi.advanceTimersByTimeAsync(1);
      expect(ScrollTrigger.refresh).toHaveBeenCalledTimes(1);
      resized([{ contentRect: { width: 600, height: 3200 } }]);
      pane.unmount();
      fonts.dispatchEvent(new Event("loadingdone"));
      await vi.advanceTimersByTimeAsync(1);
      expect(ScrollTrigger.refresh).toHaveBeenCalledTimes(1);
      expect(disconnect).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
      if (originalFonts)
        Object.defineProperty(document, "fonts", originalFonts);
      else delete document.fonts;
    }
  });
  it("shows a figure the chapter editor made (`image-…` key) in the pane", async () => {
    // Sections build its trigger as triggerAnimation + the key, so it reads
    // `triggerAnimationimage-ab12`; the record's id is `image-ab12`.
    document.body.innerHTML = `<div id="container"><span id="triggerAnimationimage-ab12" class="animationTrigger"></span></div>`;
    const pane = mountPane();
    await settle();
    const shown = () =>
      pane
        .findAllComponents({ name: "IllustrationPlaceholder" })
        .map((c) => c.props("animation").id);
    expect(shown()).toEqual([]);
    toggle(fixtures.triggers[0], true);
    await flushPromises();
    expect(shown()).toEqual(["image-ab12"]);
    expect(fixtures.store.animationActive).toBe(true);
  });

  // The pane's ground (OPENBRAIN-152): the dark surface, unless a figure the
  // chapter triggers was drawn for the paper page.
  it("paints the dark pane for a chapter whose figures all sit on it", async () => {
    document.body.innerHTML = `<div id="container"><span id="triggerAnimationimage-ab12" class="animationTrigger"></span></div>`;
    // The template's leading comment survives in dev builds, so the wrapper's
    // own element is that comment: find the pane.
    const pane = mountPane().find(".figure-pane");
    await settle();
    expect(pane.attributes("data-ground")).toBe("dark");
    expect(pane.classes()).toContain("figure-pane--dark");
    expect(pane.classes()).not.toContain("figure-pane--paper");
  });

  it("keeps the paper pane while the chapter still triggers 2023 Lottie art", async () => {
    // The fixtures' Fig1 and Fig2 carry no artwork, so the legacy Lottie
    // renderer draws them: black line art that needs the paper ground.
    const pane = mountPane().find(".figure-pane");
    await settle();
    expect(pane.attributes("data-ground")).toBe("paper");
    expect(pane.classes()).toContain("figure-pane--paper");
  });

  it("kills only this pane's triggers during interrupted Back/Forward remounts", async () => {
    const oldPane = mountPane();
    await settle();
    const oldTriggers = [...fixtures.triggers];
    const newPane = mountPane();
    await settle();
    const newTriggers = fixtures.triggers.slice(oldTriggers.length);
    oldPane.unmount();
    expect(oldTriggers.every((t) => t.kill.mock.calls.length === 1)).toBe(true);
    expect(newTriggers.every((t) => t.kill.mock.calls.length === 0)).toBe(true);
    newPane.unmount();
    expect(newTriggers.every((t) => t.kill.mock.calls.length === 1)).toBe(true);
  });
});
