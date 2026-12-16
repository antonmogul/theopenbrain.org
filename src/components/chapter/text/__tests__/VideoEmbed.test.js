import { publicAsset } from "@/helper/publicAsset.mjs";
import { describe, expect, it, vi } from "vitest";
import { mount } from "@vue/test-utils";
import VideoEmbed from "../VideoEmbed.vue";
import { breakVideos } from "@/stories/breakVideoFixtures";
import BreakImages from "../BreakImages.vue";

describe("shared chapter video presentation", () => {
  it("keeps a chapter-colour local poster until play, then opens an inline native player", async () => {
    const w = mount(VideoEmbed, {
      props: {
        video: {
          src: "/baden.mp4",
          poster: "/baden.webp",
          title: "Tom Baden",
          posterPlay: "chapter",
        },
      },
    });
    expect(w.find("video").exists()).toBe(false);
    expect(w.get("button").classes()).toContain("ve-poster--chapter");
    expect(w.get("figcaption").text()).toBe("VideoTom Baden");
    await w.get("button").trigger("click");
    expect(w.get("video").attributes()).toHaveProperty("playsinline");
    expect(w.get("source").attributes("src")).toBe("/baden.mp4");
    w.unmount();
  });
  it("loads a newly mounted local source before play without restarting on redraw", async () => {
    const calls = [];
    const load = vi
      .spyOn(HTMLMediaElement.prototype, "load")
      .mockImplementation(() => calls.push("load"));
    const play = vi
      .spyOn(HTMLMediaElement.prototype, "play")
      .mockImplementation(() => {
        calls.push("play");
        return Promise.resolve();
      });
    const video = { src: "/neitz.mp4", posterPlay: "chapter", title: "Neitz" };
    const w = mount(VideoEmbed, { props: { video } });
    try {
      expect(calls).toEqual([]);
      await w.get("button").trigger("click");
      const player = w.get("video").element;
      expect(calls).toEqual(["load", "play"]);
      await w.setProps({ video: { ...video, title: "Maureen and Jay Neitz" } });
      expect(w.get("video").element).toBe(player);
      expect(calls).toEqual(["load", "play"]);
    } finally {
      w.unmount();
      load.mockRestore();
      play.mockRestore();
    }
  });
  it("shows one corner play control on a clean poster and keeps keyboard playback", async () => {
    const w = mount(VideoEmbed, {
      props: {
        video: {
          youtubeId: "WgkAR-vrJpM",
          title: "Rita",
          poster: "/rita.webp",
          posterPlay: "corner",
          start: 2,
        },
      },
    });
    expect(w.find("button").classes()).toContain("ve-poster--corner");
    expect(w.find("button").attributes("aria-label")).toBe("Play video: Rita");
    expect(w.findAll(".ve-play")).toHaveLength(1);
    expect(w.find("iframe").exists()).toBe(false);
    await w.find("button").trigger("click");
    expect(w.find("iframe").attributes("src")).toContain(
      "WgkAR-vrJpM?autoplay=1&rel=0&start=2"
    );
    w.unmount();
  });
  it("fills the frame with the poster, around its focal point, under the one play mark", async () => {
    const video = {
      youtubeId: "g4-6A8u8QBc",
      title: "Brenda",
      poster: "/b.webp",
    };
    const w = mount(VideoEmbed, { props: { video } });
    const poster = w.get(".ve-poster-image");
    expect(poster.element.style.objectPosition).toBe("50% 50%");
    expect(w.get(".ve-play").classes()).toContain("play-mark");
    expect(w.text()).not.toContain("▶");
    await w.setProps({ video: { ...video, focus: "50% 30%" } });
    expect(poster.element.style.objectPosition).toBe("50% 30%");
    await w.setProps({ video: { ...video, focus: "top" } });
    expect(poster.element.style.objectPosition).toBe("50% 50%");
    await w.setProps({ video: { ...video, posterPlay: "corner" } });
    expect(w.get(".ve-play").classes()).toContain("play-mark");
    w.unmount();
  });
  it("keeps the active player when a gallery redraw supplies the same source", async () => {
    const video = { youtubeId: "KbA3RLz3xUQ", title: "Huxley", start: 2 };
    const w = mount(VideoEmbed, { props: { video } });
    await w.get("button").trigger("click");
    const iframe = w.get("iframe").element;
    await w.setProps({ video: { ...video, title: "Andrew Huxley" } });
    expect(w.get("iframe").element).toBe(iframe);
    expect(w.get("iframe").attributes("title")).toBe("Andrew Huxley");
    w.unmount();
  });
  it("preserves the authored label on legacy placeholder cards", () => {
    const w = mount(BreakImages, {
      props: {
        slug: "placeholder",
        title: "Tom Baden",
        text: "Is our retina really upside down?",
      },
    });
    expect(w.find("figcaption").text()).toBe(
      "Tom Baden — Is our retina really upside down?"
    );
    expect(w.find("source").attributes("src")).toBe(
      publicAsset("/publicAssets/video/breakSections/placeholder.mp4")
    );
    w.unmount();
  });
  it("loads a privacy-enhanced YouTube player only after play and resets for a new source", async () => {
    const w = mount(VideoEmbed, {
      props: {
        video: {
          youtubeId: "KbA3RLz3xUQ",
          start: 2,
          title: "Huxley",
          caption: "Alan Macfarlane",
          poster: "/huxley.jpg",
        },
      },
    });
    expect(w.find("iframe").exists()).toBe(false);
    expect(w.find("img").attributes("src")).toBe("/huxley.jpg");
    await w.find("button").trigger("click");
    expect(w.find("iframe").attributes("src")).toBe(
      "https://www.youtube-nocookie.com/embed/KbA3RLz3xUQ?autoplay=1&rel=0&start=2"
    );
    expect(w.find("figcaption").text()).toBe("Alan Macfarlane");
    await w.setProps({ video: { youtubeId: "ZSCUbYyrHug", title: "Squid" } });
    expect(w.find("iframe").exists()).toBe(false);
    w.unmount();
  });
  it.each(["neitz-myopia", "dowling-and-werblin"])(
    "retains %s's original source, poster and caption with deliberate native playback",
    async (slug) => {
      const w = mount(BreakImages, { props: { video: breakVideos[slug] } });
      if (slug === "dowling-and-werblin") {
        expect(w.find("video").exists()).toBe(false);
        await w.get("button").trigger("click");
      }
      const v = w.find("video");
      expect(w.find("source").attributes("src")).toBe(
        publicAsset(`/publicAssets/video/breakSections/${slug}.mp4`)
      );
      expect(v.attributes("poster")).toBe(
        publicAsset(`/publicAssets/images/breakVideos/${slug}.png`)
      );
      expect(v.attributes("controls")).toBeDefined();
      if (slug === "neitz-myopia")
        expect(v.attributes("autoplay")).toBeUndefined();
      expect(v.attributes("muted")).toBeUndefined();
      expect(v.attributes("loop")).toBeUndefined();
      expect(w.find("figcaption").text()).toMatch(/Neitz|Dowling/);
      w.unmount();
    }
  );
});
