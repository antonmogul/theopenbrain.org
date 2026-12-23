import { afterEach, describe, expect, it } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import IllustrationPlaceholder from "../IllustrationPlaceholder.vue";
let wrapper;
const animation = {
  id: "animationFoundationsFig6",
  figureNumber: 6,
  title: "Ventricular theory",
  images: [
    { src: "/one.jpg", caption: "First" },
    { src: "/two.jpg", caption: "A longer caption ".repeat(50) },
  ],
};
async function mountShell() {
  wrapper = mount(IllustrationPlaceholder, {
    props: { animation },
    attachTo: document.body,
    global: { stubs: { Transition: true } },
  });
  document.documentElement.setAttribute("data-reduce-motion", "1");
  await flushPromises();
  return picture();
}
// The picture is the way in (OPENBRAIN-82): one button for the picture on show.
const picture = () => wrapper.get(".fig-shell .figimg-zoom");
async function openShell() {
  const opener = await mountShell();
  opener.element.focus();
  await opener.trigger("click");
  await flushPromises();
  return opener;
}
const paneImg = () =>
  document.querySelector(".fig-shell .figimg-gallery-img")?.getAttribute("src");
const dialogImg = () =>
  document.querySelector(".demo-body .figimg-gallery-img")?.getAttribute("src");
afterEach(() => {
  wrapper?.unmount();
  document.body.innerHTML = "";
  document.documentElement.removeAttribute("data-reduce-motion");
});

describe("figure shell dialog", () => {
  it("opens full screen on the image the pane is showing, and the pane follows the dialog", async () => {
    const opener = await mountShell();
    expect(opener.attributes("aria-label")).toBe(
      "Open Figure 6, image 1 of 2, full screen"
    );
    expect(wrapper.find(".fig-fs-btn").exists()).toBe(false);
    document.querySelector(".fig-shell [aria-label='Next image']").click();
    await flushPromises();
    // The gallery's own controls step; they never open the dialog.
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(paneImg()).toBe("/two.jpg");
    expect(picture().attributes("aria-label")).toBe(
      "Open Figure 6, image 2 of 2, full screen"
    );
    await picture().trigger("click");
    await flushPromises();
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
    // In the dialog the picture is already full screen: nothing to press.
    expect(document.querySelector(".demo-body .figimg-zoom")).toBeNull();
    expect(dialogImg()).toBe("/two.jpg");
    // The dialog's arrows sit inside its stage box, like the pane's.
    const stage = document.querySelector(".demo-body .figimg-stage");
    expect(stage.querySelector(".figimg-nav--prev")).not.toBeNull();
    expect(stage.querySelector(".figimg-nav--next")).not.toBeNull();
    stage.querySelector(".figimg-nav--next").click();
    await flushPromises();
    expect(dialogImg()).toBe("/one.jpg");
    expect(paneImg()).toBe("/one.jpg");
  });

  it("closes on Esc, then restores focus and scroll", async () => {
    const opener = await openShell();
    expect(document.body.getAttribute("style")).toContain("overflow: hidden");
    document.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        cancelable: true,
      })
    );
    await flushPromises();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.body.style.overflow).toBe("");
    expect(document.activeElement).toBe(opener.element);
  });

  it("keeps one button while the gallery turns, so focus comes back to it", async () => {
    const opener = await openShell();
    document.querySelector(".demo-body .figimg-nav--next").click();
    await flushPromises();
    expect(opener.element.isConnected).toBe(true);
    document.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        cancelable: true,
      })
    );
    await flushPromises();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(picture().element);
    expect(picture().attributes("aria-label")).toBe(
      "Open Figure 6, image 2 of 2, full screen"
    );
  });

  it("gives focus to the current tile when the dialog left the pane on its grid (the pane's grid has no controls row, OPENBRAIN-212)", async () => {
    await openShell();
    document.querySelector(".demo-body .figimg-all").click();
    await flushPromises();
    expect(wrapper.find(".fig-shell .figimg-zoom").exists()).toBe(false);
    document.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        cancelable: true,
      })
    );
    await flushPromises();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(wrapper.find(".fig-shell .figimg-all").exists()).toBe(false);
    expect(document.activeElement).toBe(
      wrapper.get(".fig-shell .figimg-tile.is-current").element
    );
  });

  it("gives focus to the new picture when the dialog went to the grid and back", async () => {
    const opener = await openShell();
    document.querySelector(".demo-body .figimg-all").click();
    await flushPromises();
    document.querySelectorAll(".demo-body .figimg-tile")[1].click();
    await flushPromises();
    // The pane followed: its stage, and the picture's button, are new.
    expect(opener.element.isConnected).toBe(false);
    // Focus is still in the dialog when it closes (it fades out).
    document.querySelector(".demo-body .figimg-nav--next").focus();
    document.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        cancelable: true,
      })
    );
    await flushPromises();
    expect(document.activeElement).toBe(picture().element);
    expect(picture().attributes("aria-label")).toBe(
      "Open Figure 6, image 2 of 2, full screen"
    );
  });

  it("does not open when the press was the end of a drag", async () => {
    const opener = await mountShell();
    await opener.trigger("pointerdown", { clientX: 200, clientY: 100 });
    await opener.trigger("click", { clientX: 140, clientY: 100, detail: 1 });
    await flushPromises();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    await opener.trigger("pointerdown", { clientX: 200, clientY: 100 });
    await opener.trigger("click", { clientX: 203, clientY: 101, detail: 1 });
    await flushPromises();
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
  });

  it("cleans the overlay when navigation unmounts the reader", async () => {
    await openShell();
    wrapper.unmount();
    await flushPromises();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.body.style.overflow).toBe("");
    expect(document.documentElement.style.overflow).toBe("");
  });
});
