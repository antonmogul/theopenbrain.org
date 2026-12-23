/*
 * SwipeBar (OPENBRAIN-210): the bar over a phone's breakout box. What it
 * says and asks is checked here; how it looks (heights, colours, the circles)
 * is checked in a browser against Figma 3889:29894.
 */
import { describe, expect, it } from "vitest";
import { mount } from "@vue/test-utils";
import SwipeBar from "../SwipeBar.vue";

const bar = (props = {}) =>
  mount(SwipeBar, {
    props: { segments: 6, current: 2, ...props },
    attachTo: document.body,
  });

describe("SwipeBar", () => {
  it("draws a segment per page: done and current in the chapter colour, the rest to come", () => {
    const w = bar();
    expect(
      w.findAll(".sb-seg").map((seg) => seg.attributes("data-state"))
    ).toEqual(["done", "done", "current", "todo", "todo", "todo"]);
    expect(w.get("[aria-live]").text()).toBe("Page 3 of 6");
  });

  it("turns pages with two real buttons, 44px press areas round the circles", async () => {
    const w = bar();
    const prev = w.get("[data-swipe-prev]");
    const next = w.get("[data-swipe-next]");
    expect(prev.element.tagName).toBe("BUTTON");
    expect(prev.attributes("aria-label")).toBe("Previous page");
    expect(next.attributes("aria-label")).toBe("Next page");
    await prev.trigger("click");
    await next.trigger("click");
    expect(w.emitted("prev")).toHaveLength(1);
    expect(w.emitted("next")).toHaveLength(1);
  });

  it("goes back to the cover from the first page, and is stuck only with no cover", async () => {
    const w = bar({ current: 0, atFirst: true });
    expect(w.get("[data-swipe-prev]").attributes("aria-label")).toBe(
      "Back to the cover"
    );
    expect(w.get("[data-swipe-prev]").attributes("disabled")).toBeUndefined();
    await w.setProps({ firstBack: "" });
    expect(w.get("[data-swipe-prev]").attributes("aria-label")).toBe(
      "Previous page"
    );
    expect(w.get("[data-swipe-prev]").attributes("disabled")).toBe("");
  });

  it("makes Next a down arrow, Continue reading, on the last page", async () => {
    const w = bar({ current: 5, atLast: true });
    expect(w.find("[data-swipe-next]").exists()).toBe(false);
    const on = w.get("[data-swipe-continue]");
    expect(on.attributes("aria-label")).toBe("Continue reading");
    await on.trigger("click");
    expect(w.emitted("continue")).toHaveLength(1);
  });

  it("shows a figure's real label and name, and opens its legend over the picture", async () => {
    const w = bar({
      caption: { label: "FIG A", name: "The four humors", legend: "The link." },
    });
    const caption = w.get("[data-swipe-caption]");
    expect(caption.element.tagName).toBe("BUTTON");
    expect(caption.get(".sb-label").text()).toBe("FIG A");
    expect(caption.get(".sb-name").text()).toBe("The four humors");
    expect(caption.attributes("aria-expanded")).toBe("false");
    expect(w.get("[data-swipe-legend]").isVisible()).toBe(false);

    await caption.trigger("click");
    expect(caption.attributes("aria-expanded")).toBe("true");
    expect(w.get("[data-swipe-legend]").isVisible()).toBe(true);
    expect(w.get("[data-swipe-legend]").text()).toBe("The link.");
    // The arrows give way to the legend.
    expect(w.find("[data-swipe-prev]").exists()).toBe(false);
    expect(w.classes()).toContain("sb--open");
    expect(caption.attributes("aria-controls")).toBe(
      w.get("[data-swipe-legend]").attributes("id")
    );

    await w.trigger("keydown.esc");
    expect(caption.attributes("aria-expanded")).toBe("false");
    expect(w.find("[data-swipe-prev]").exists()).toBe(true);
  });

  it("closes the legend when the page changes", async () => {
    const w = bar({ caption: { name: "Skull", legend: "A skull." } });
    await w.get("[data-swipe-caption]").trigger("click");
    expect(w.classes()).toContain("sb--open");
    await w.setProps({ current: 3, caption: null });
    expect(w.classes()).not.toContain("sb--open");
    expect(w.find("[data-swipe-caption]").exists()).toBe(false);
  });

  it("has no chevron and no button for a figure without a legend, and never invents a number", () => {
    const w = bar({ caption: { label: "", name: "Bust of Hippocrates" } });
    const caption = w.get("[data-swipe-caption]");
    expect(caption.element.tagName).toBe("P");
    expect(caption.find(".sb-chevron").exists()).toBe(false);
    expect(caption.find(".sb-label").exists()).toBe(false);
    expect(caption.attributes("aria-expanded")).toBeUndefined();
    expect(w.find("[data-swipe-legend]").exists()).toBe(false);
  });

  it("has no caption on a page of text", () => {
    expect(bar().find("[data-swipe-caption]").exists()).toBe(false);
  });
});
