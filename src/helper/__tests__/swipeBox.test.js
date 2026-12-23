/*
 * swipeBox (OPENBRAIN-210): what the bar over a phone's breakout box says
 * about where the reader is, and how the figure on a page is read off the
 * track. The track is helper/exploreRail.js's.
 */
import { afterEach, describe, expect, it } from "vitest";
import { markBoxLanded, clearBoxLanded, boxesLanded } from "../boxLanded";
import { plateAtStop, segmentState, swipeBarState } from "../swipeBox";

describe("swipeBarState", () => {
  it("counts the pages after a cover, and says nothing over the cover", () => {
    expect(swipeBarState({ stop: 0, stopCount: 7, cover: true })).toEqual({
      onCover: true,
      segments: 6,
      current: -1,
      page: 0,
      atFirst: true,
      atLast: false,
    });
    expect(swipeBarState({ stop: 1, stopCount: 7, cover: true })).toMatchObject(
      { onCover: false, current: 0, page: 1, atFirst: true, atLast: false }
    );
    expect(swipeBarState({ stop: 3, stopCount: 7, cover: true })).toMatchObject(
      { current: 2, atFirst: false, atLast: false }
    );
    expect(swipeBarState({ stop: 6, stopCount: 7, cover: true })).toMatchObject(
      { current: 5, page: 6, atLast: true }
    );
  });

  it("makes every stop a page when there is no cover", () => {
    expect(swipeBarState({ stop: 0, stopCount: 4 })).toMatchObject({
      onCover: false,
      segments: 4,
      current: 0,
      atFirst: true,
    });
    expect(swipeBarState({ stop: 3, stopCount: 4 })).toMatchObject({
      current: 3,
      atLast: true,
    });
  });

  it("stays in range for a track that has not been measured", () => {
    expect(swipeBarState({ stop: 9, stopCount: 3, cover: true })).toMatchObject(
      { current: 1, atLast: true }
    );
    expect(swipeBarState({})).toMatchObject({ segments: 1, current: 0 });
  });

  it("names a segment done, current or to come", () => {
    expect([0, 1, 2].map((i) => segmentState(i, 1))).toEqual([
      "done",
      "current",
      "todo",
    ]);
    expect(segmentState(0, -1)).toBe("todo");
  });
});

describe("plateAtStop", () => {
  const track = (plates) => {
    const el = document.createElement("div");
    Object.defineProperty(el, "clientWidth", { value: 390 });
    Object.defineProperty(el, "scrollWidth", { value: 390 * 5 });
    el.getBoundingClientRect = () => ({ left: 0 });
    for (const { left, width = 390, label, name, legend, tone } of plates) {
      const plate = document.createElement("div");
      plate.setAttribute("data-rail-plate", "");
      Object.assign(plate.dataset, {
        plateLabel: label || "",
        plateName: name || "",
        plateLegend: legend || "",
        plateTone: tone || "",
      });
      plate.getBoundingClientRect = () => ({ left, width });
      el.appendChild(plate);
    }
    return el;
  };

  it("finds the figure whose page the stop is, not one that is out of sight", () => {
    const el = track([
      { left: 0, width: 0, label: "FIG X", name: "hidden" },
      {
        left: 1170,
        label: "FIG D",
        name: "Skull",
        legend: "A skull.",
        tone: "art",
      },
      { left: 1560, label: "FIG E", name: "Piece", tone: "photo" },
    ]);
    expect(plateAtStop(el, 3)).toEqual({
      label: "FIG D",
      name: "Skull",
      legend: "A skull.",
      tone: "art",
    });
    expect(plateAtStop(el, 4)).toMatchObject({ label: "FIG E", legend: "" });
    // A page of text has no figure.
    expect(plateAtStop(el, 1)).toBeNull();
    // And a hidden plate is never taken for the first page.
    expect(plateAtStop(el, 0)).toBeNull();
  });

  it("is null for an unmeasured track", () => {
    expect(plateAtStop(null, 0)).toBeNull();
    expect(plateAtStop(document.createElement("div"), 0)).toBeNull();
  });
});

describe("boxLanded", () => {
  afterEach(() => {
    clearBoxLanded("a");
    clearBoxLanded("b");
  });
  it("keeps one attribute on <html> while any box is landed", () => {
    const html = document.documentElement;
    markBoxLanded("a", true);
    markBoxLanded("b", true);
    expect(html.hasAttribute("data-box-landed")).toBe(true);
    expect(boxesLanded()).toBe(2);
    markBoxLanded("a", false);
    expect(html.hasAttribute("data-box-landed")).toBe(true);
    clearBoxLanded("b");
    expect(html.hasAttribute("data-box-landed")).toBe(false);
    // Clearing a box that never landed is harmless.
    clearBoxLanded("never");
    expect(boxesLanded()).toBe(0);
  });
});
