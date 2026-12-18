import { describe, it, expect } from "vitest";
import { mountSection } from "@/test/mountSection";
import MediaSection from "@/components/dashboard/sections/MediaSection.vue";

const emptyByType = {
  lottie: [],
  video: [],
  image: [],
  youtube: [],
  gsap: [],
  css: [],
};

describe("MediaSection (render smoke)", () => {
  const base = {
    mediaFilter: "all",
    mediaFilterOptions: [{ value: "all", label: "All" }],
    mediaLoading: false,
    mediaError: null,
    filteredMedia: [],
    mediaByType: emptyByType,
    formatFileSize: (b) => `${b} B`,
    mediaSearch: "",
    selectedMedia: null,
  };

  it("renders empty state with no media", () => {
    const w = mountSection(MediaSection, base);
    expect(w.exists()).toBe(true);
    expect(w.text()).toContain("No media found");
  });

  it("renders a lottie group with a card", () => {
    const w = mountSection(MediaSection, {
      ...base,
      filteredMedia: [{ id: "a1" }],
      mediaByType: {
        ...emptyByType,
        lottie: [{ id: "a1", title: "Spin", file_size_bytes: 1024 }],
      },
    });
    expect(w.text()).toContain("Lottie animations (1)");
    expect(w.text()).toContain("Spin");
  });

  it("opens an asset once from the keyboard, including unrecognised types", async () => {
    const asset = {
      id: "a2",
      media_type: "custom",
      title: "Interactive figure",
    };
    const w = mountSection(MediaSection, {
      ...base,
      filteredMedia: [asset],
      mediaByType: { ...emptyByType, other: [asset] },
    });
    await w
      .get('.media-card[role="button"]')
      .trigger("keydown", { key: "Enter" });
    expect(w.emitted("select")).toEqual([[asset]]);
  });

  it("asks before deleting an unused asset, then emits delete", async () => {
    const w = mountSection(MediaSection, {
      ...base,
      selectedMedia: { id: "a1", media_type: "image", animation_key: "k" },
      mediaUsage: { places: [], states: 0, variants: 0, inUse: false },
    });
    const delBtn = w.findAll("button").find((b) => b.text() === "Delete asset");
    await delBtn.trigger("click");
    // The dashboard's own dialog, not a browser confirm (OPENBRAIN-67).
    expect(w.emitted("delete")).toBeUndefined();
    expect(w.text()).toContain("Delete this asset?");
    await w
      .findAll("button")
      .find((b) => b.text() === "Delete")
      .trigger("click");
    expect(w.emitted("delete")[0]).toEqual(["a1"]);
  });

  it("shows a failed delete in plain words", () => {
    const w = mountSection(MediaSection, {
      ...base,
      selectedMedia: { id: "a1", media_type: "image", animation_key: "k" },
      mediaUsage: { places: [], states: 0, variants: 0, inUse: false },
      notice: "The asset wasn't deleted. Try again.",
    });
    expect(w.get('[role="alert"]').text()).toBe(
      "The asset wasn't deleted. Try again."
    );
  });

  it("disables delete and lists where an asset is used (OPENBRAIN-55)", () => {
    const w = mountSection(MediaSection, {
      ...base,
      selectedMedia: { id: "a1", media_type: "image", animation_key: "k" },
      mediaUsage: {
        places: [{ chapter: "The Retina", where: "Anatomy · paragraph 3" }],
        states: 2,
        variants: 0,
        inUse: true,
      },
    });
    const delBtn = w.findAll("button").find((b) => b.text() === "Delete asset");
    expect(delBtn.attributes("disabled")).toBeDefined();
    expect(w.text()).toContain("The Retina · Anatomy · paragraph 3");
    expect(w.text()).toContain("Carries 2 figure states");
  });
});
