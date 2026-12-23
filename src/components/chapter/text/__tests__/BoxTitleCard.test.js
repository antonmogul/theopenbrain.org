/*
 * BoxTitleCard (OPENBRAIN-77): what each variant renders, what its two
 * buttons ask for, and that a pinned card follows the progress it is
 * given. How it looks and moves is checked in a browser.
 */
import { describe, expect, it } from "vitest";
import { mount } from "@vue/test-utils";
import BoxTitleCard from "../BoxTitleCard.vue";

const base = {
  title: "Hippocrates: the sacred disease and the four humours",
  excerpt: "It is thus with regard to the disease called Sacred.",
  picture: { src: "/img/bust.jpg", alt: "A bust" },
};
const card = (props = {}) =>
  mount(BoxTitleCard, {
    props: { ...base, ...props },
    attachTo: document.body,
  });

describe("BoxTitleCard", () => {
  it("offers sideways exploration, skip and a pausable inline loop on a landing", async () => {
    const w = card({
      variant: "landing",
      picture: { ...base.picture, video: "/pupil.mp4" },
      phoneHint: "Hold at arm’s length.",
    });
    expect(w.get("video").attributes()).toMatchObject({
      loop: "",
      playsinline: "",
      "webkit-playsinline": "",
    });
    expect(w.get("[data-card-more]").text()).toContain("Explore");
    expect(w.get(".tc-excerpt").text()).toBe(base.excerpt);
    expect(w.get(".tc-actions").findAll("button")).toHaveLength(2);
    expect(w.get(".tc-hint").text()).toBe("Hold at arm’s length.");
    await w.get("[data-card-more]").trigger("click");
    await w.get("[data-card-skip]").trigger("click");
    expect(w.emitted("more")).toHaveLength(1);
    expect(w.emitted("skip")).toHaveLength(1);
    await w.get(".tc-copy-in > button").trigger("click");
    expect(w.find("video").exists()).toBe(false);
    w.unmount();
  });
  it("is a cover with no picture too, on the box's own ground", () => {
    const w = card({ variant: "landing", picture: null });
    expect(w.classes()).toContain("tc--bare");
    expect(w.find("img").exists()).toBe(false);
    // Still the flat card: the marker the browser lanes count on.
    expect(w.findAll("[data-card-flat]")).toHaveLength(1);
    expect(w.get(".tc-title").text()).toBe(base.title);
    expect(w.find("[data-card-more]").exists()).toBe(true);
    w.unmount();
  });
  it("leaves clear covers undarkened and suppresses the loop under reduced motion", async () => {
    document.documentElement.setAttribute("data-reduce-motion", "1");
    const w = card({
      variant: "landing",
      darken: false,
      picture: { ...base.picture, video: "/pupil.mp4" },
    });
    expect(w.find(".tc-scrim").exists()).toBe(false);
    expect(w.classes()).toContain("tc--clear");
    expect(w.find("video").exists()).toBe(false);
    expect(w.find("[data-card-more]").exists()).toBe(true);
    await w.setProps({ variant: "pinned" });
    expect(w.find(".tc-scrim").exists()).toBe(false);
    w.unmount();
    document.documentElement.removeAttribute("data-reduce-motion");
  });
  it("uses layers only when pinned and a flat original on phones or reduced motion", async () => {
    const w = card({
      variant: "pinned",
      layers: [
        { src: "/back.webp", depth: 0 },
        { src: "/front.webp", depth: 1 },
      ],
    });
    expect(w.findAll("[data-card-layer]")).toHaveLength(2);
    w.vm.drive({ progress: 0.5 });
    expect(w.findAll("[data-card-layer]")[1].element.style.transform).toContain(
      "-28.00px"
    );
    for (const variant of ["static", "simple"]) {
      await w.setProps({ variant });
      expect(w.findAll("[data-card-layer]")).toHaveLength(0);
      expect(w.get("[data-card-flat]").attributes("src")).toBe(
        base.picture.src
      );
    }
    await w.setProps({ picture: { src: "", alt: "Composite" } });
    expect(w.findAll("[data-card-composite]")).toHaveLength(2);
    expect(w.findAll("[data-card-composite]")[1].element.style.transform).toBe(
      ""
    );
    w.unmount();
  });
  it("shows the picture, the title, the quotation, more and Skip", async () => {
    const wrapper = card({ variant: "static" });
    expect(wrapper.attributes("data-card-variant")).toBe("static");
    expect(wrapper.attributes("data-card-state")).toBeUndefined();
    // Authored title-card artwork can differ from the track figure.
    expect(wrapper.get("img").attributes("alt")).toBe("A bust");
    expect(wrapper.get(".tc-title").attributes("aria-hidden")).toBe("true");
    expect(wrapper.get(".tc-excerpt").text()).toBe(base.excerpt);
    await wrapper.get("[data-card-more]").trigger("click");
    await wrapper.get("[data-card-skip]").trigger("click");
    expect(wrapper.emitted("more")).toHaveLength(1);
    expect(wrapper.emitted("skip")).toHaveLength(1);
    expect(wrapper.get("[data-card-skip]").text()).toContain("Skip");
    wrapper.unmount();
  });

  it("has Skip then More as a pair of pills under the words on the desktop card (OPENBRAIN-211)", () => {
    for (const variant of ["pinned", "static"]) {
      const wrapper = card({ variant });
      const pills = wrapper.findAll(".tc-actions > button.tc-pill");
      expect(pills.map((b) => b.text())).toEqual([
        expect.stringContaining("Skip"),
        expect.stringContaining("More"),
      ]);
      expect(pills[0].attributes("data-card-skip")).toBeDefined();
      expect(pills[1].attributes("data-card-more")).toBeDefined();
      // The underlined link and the square Skip at the foot are gone.
      expect(wrapper.find(".tc-more").exists()).toBe(false);
      expect(wrapper.find(".tc-skip").exists()).toBe(false);
      // The More button says which box it opens.
      expect(pills[1].text()).toContain(base.title);
      wrapper.unmount();
    }
    // The phone's cards keep theirs.
    const simple = card({ variant: "simple" });
    expect(simple.find(".tc-actions").exists()).toBe(false);
    expect(simple.find(".tc-skip").exists()).toBe(true);
    simple.unmount();
  });

  it("offers the picture full screen when it is the only place it shows", async () => {
    const wrapper = card({ variant: "simple", expandable: true });
    await wrapper.get("[data-card-expand]").trigger("click");
    expect(wrapper.emitted("expand")).toHaveLength(1);
    wrapper.unmount();
    // Over the pinned box the track's own picture has the button.
    const pinned = card({ variant: "pinned", expandable: true });
    expect(pinned.find("[data-card-expand]").exists()).toBe(false);
    pinned.unmount();
  });

  it("is the picture, the title and Skip on a phone", () => {
    const wrapper = card({ variant: "simple" });
    expect(wrapper.find(".tc-excerpt").exists()).toBe(false);
    expect(wrapper.find("[data-card-more]").exists()).toBe(false);
    expect(wrapper.find("[data-card-skip]").exists()).toBe(true);
    expect(wrapper.find("[data-card-expand]").exists()).toBe(false);
    wrapper.unmount();
  });

  it("follows its progress when pinned, and is out of the way at the end", async () => {
    const wrapper = card({ variant: "pinned", progress: 0 });
    await wrapper.vm.$nextTick();
    expect(wrapper.attributes("data-card-state")).toBe("open");
    expect(wrapper.element.style.getPropertyValue("--tc-copy")).toBe("0.000");
    await wrapper.setProps({ progress: 0.6 });
    expect(wrapper.element.style.getPropertyValue("--tc-copy")).toBe("0.000");
    expect(wrapper.attributes("data-card-state")).toBe("open");
    await wrapper.setProps({ progress: 1 });
    expect(wrapper.attributes("data-card-state")).toBe("done");
    wrapper.unmount();
  });

  it("slides and fades with the same progress, and reverses cleanly", async () => {
    const wrapper = card({ variant: "pinned" });
    wrapper.vm.drive({ progress: -0.5, near: false });
    await wrapper.vm.$nextTick();
    expect(wrapper.attributes("data-card-state")).toBe("arriving");
    expect(wrapper.element.style.transform).toBe("translate3d(0%, 0, 0)");
    wrapper.vm.drive({ progress: 0.7 });
    const middle = wrapper.element.style.transform;
    expect(middle).toMatch(/translate3d\(-[\d.]+%, 0, 0\)/);
    const opacity = Number(wrapper.get(".tc-picture").element.style.opacity);
    expect(opacity).toBeGreaterThan(0);
    expect(opacity).toBeLessThan(1);
    wrapper.vm.drive({ progress: 1 });
    await wrapper.vm.$nextTick();
    expect(wrapper.element.style.transform).toBe("translate3d(-100%, 0, 0)");
    expect(wrapper.attributes("data-card-state")).toBe("done");
    wrapper.vm.drive({ progress: 0.7 });
    expect(wrapper.element.style.transform).toBe(middle);
    wrapper.vm.drive({ progress: 0 });
    expect(wrapper.get(".tc-picture").element.style.opacity).toBe("1.000");
    await wrapper.setProps({ variant: "static" });
    expect(wrapper.element.style.transform).toBe("");
    expect(wrapper.get(".tc-picture").element.style.opacity).toBe("");
    wrapper.unmount();
  });
});
