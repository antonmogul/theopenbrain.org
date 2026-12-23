import { describe, expect, it } from "vitest";
import { mount } from "@vue/test-utils";
// eslint-disable-next-line import/no-unresolved
import source from "../OpenerHero.vue?raw";
import OpenerHero from "../OpenerHero.vue";

/*
 * OpenerHero on a phone (OPENBRAIN-213, Figma 3860:16628): the cover is
 * 600px (71svh on a short screen) and carries the chapter's name and
 * subtitle on a scrim at its foot. The h1 is in the contents below, so the
 * block is hidden from assistive technology.
 */

describe("OpenerHero phone title block", () => {
  it("prints the title and subtitle, hidden from screen readers", () => {
    const wrapper = mount(OpenerHero, {
      props: {
        cover: "/c.jpg",
        title: "Foundations of Neuroscience",
        subtitle: "Debates that framed our understanding of the brain",
      },
    });
    const foot = wrapper.get(".opener-hero__foot");
    expect(foot.attributes("aria-hidden")).toBe("true");
    expect(foot.get(".opener-hero__name").text()).toBe(
      "Foundations of Neuroscience"
    );
    expect(foot.get(".opener-hero__tagline").text()).toMatch(/^Debates/);
  });

  it("omits the subtitle line when there is none", () => {
    const wrapper = mount(OpenerHero, {
      props: { cover: "/c.jpg", title: "The Retina" },
    });
    expect(wrapper.find(".opener-hero__tagline").exists()).toBe(false);
  });

  it("sizes a phone's cover at min(600px, 71svh), never in dvh", () => {
    expect(source).toMatch(/height:\s*min\(600px,\s*71svh\)/);
    expect(source).not.toMatch(/\d\s*dvh/);
  });
});
