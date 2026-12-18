import { describe, it, expect, beforeEach, vi } from "vitest";

vi.mock("@/services/api/client", () => ({ authedRequest: vi.fn() }));
import { authedRequest } from "@/services/api/client";
import { useDashboardMedia } from "@/composables/useDashboardMedia";

describe("useDashboardMedia", () => {
  beforeEach(() => vi.clearAllMocks());

  it("fetchMedia loads items and appends media_type filter when set", async () => {
    authedRequest
      .mockResolvedValueOnce([{ id: "a1", media_type: "lottie", title: "X" }])
      .mockResolvedValue([]);
    const { mediaItems, mediaFilter, fetchMedia } = useDashboardMedia();
    mediaFilter.value = "lottie";
    await fetchMedia();
    expect(authedRequest).toHaveBeenCalledWith(
      "animations?select=*&order=media_type,title,id&media_type=eq.lottie&limit=500&offset=0"
    );
    expect(mediaItems.value).toHaveLength(1);
  });

  it("keeps the latest type filter when an earlier load finishes last", async () => {
    let finish;
    authedRequest
      .mockReturnValueOnce(
        new Promise((resolve) => {
          finish = resolve;
        })
      )
      .mockResolvedValueOnce([{ id: "css", media_type: "css" }])
      .mockResolvedValue([]);
    const { fetchMedia, mediaFilter, mediaItems, mediaLoading } =
      useDashboardMedia();
    const first = fetchMedia();
    mediaFilter.value = "css";
    await fetchMedia();
    finish([{ id: "img", media_type: "image" }]);
    await first;
    expect(mediaItems.value.map((item) => item.id)).toEqual(["css"]);
    expect(mediaLoading.value).toBe(false);
  });

  it("filteredMedia matches title/animation_key/description by search", () => {
    const { mediaItems, mediaSearch, filteredMedia } = useDashboardMedia();
    mediaItems.value = [
      { id: "1", title: "Retina", animation_key: "anim1" },
      { id: "2", title: "Cortex", animation_key: "anim2" },
    ];
    mediaSearch.value = "retina";
    expect(filteredMedia.value).toHaveLength(1);
    expect(filteredMedia.value[0].id).toBe("1");
  });

  it("mediaByType groups filtered items into known buckets", () => {
    const { mediaItems, mediaByType } = useDashboardMedia();
    mediaItems.value = [
      { id: "1", media_type: "lottie" },
      { id: "2", media_type: "video" },
      { id: "3", media_type: "lottie" },
    ];
    expect(mediaByType.value.lottie).toHaveLength(2);
    expect(mediaByType.value.video).toHaveLength(1);
  });

  it("formatFileSize renders B/KB/MB and Unknown", () => {
    const { formatFileSize } = useDashboardMedia();
    expect(formatFileSize(0)).toBe("Unknown");
    expect(formatFileSize(512)).toBe("512 B");
    expect(formatFileSize(2048)).toBe("2.0 KB");
    expect(formatFileSize(2 * 1024 * 1024)).toBe("2.0 MB");
  });

  it("deleteMedia DELETEs an unused asset, refetches and clears selection", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    authedRequest.mockResolvedValue([]);
    const { selectedMedia, mediaUsage, deleteMedia } = useDashboardMedia();
    selectedMedia.value = { id: "a1" };
    mediaUsage.value = { places: [], states: 0, variants: 0, inUse: false };
    await deleteMedia("a1");
    expect(authedRequest).toHaveBeenCalledWith("animations?id=eq.a1", {
      method: "DELETE",
    });
    expect(selectedMedia.value).toBe(null);
  });

  it("selectMedia looks up where the asset is used", async () => {
    authedRequest.mockImplementation((endpoint) => {
      if (endpoint.startsWith("paragraphs"))
        return Promise.resolve([
          {
            id: "p1",
            order_index: 2,
            section: { title: "Anatomy", module: { title: "The Retina" } },
          },
        ]);
      if (endpoint.startsWith("animation_states"))
        return Promise.resolve([{ id: "s1" }, { id: "s2" }]);
      return Promise.resolve([]);
    });
    const { selectMedia, mediaUsage } = useDashboardMedia();
    await selectMedia({ id: "a1", media_type: "image" });
    await vi.waitFor(() => expect(mediaUsage.value).not.toBeNull());
    expect(mediaUsage.value).toEqual({
      places: [{ chapter: "The Retina", where: "Anatomy · paragraph 3" }],
      states: 2,
      variants: 0,
      inUse: true,
    });
  });

  it("names the paragraph's own section in the usage embed", async () => {
    // paragraphs and sections are related twice (section_id and a box's
    // anchor_paragraph_id), so the embed must say which: PostgREST answers
    // an unqualified one with 300 / PGRST201.
    authedRequest.mockResolvedValue([]);
    const { selectMedia, mediaUsage } = useDashboardMedia();
    await selectMedia({ id: "a1", media_type: "image" });
    await vi.waitFor(() => expect(mediaUsage.value).not.toBeNull());
    expect(authedRequest).toHaveBeenCalledWith(
      "paragraphs?animation_id=eq.a1&select=id,order_index,section:sections!section_id(title,module:modules(title))"
    );
  });

  it("deleteMedia refuses an asset that is in use", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    const { deleteMedia, mediaUsage } = useDashboardMedia();
    mediaUsage.value = { places: [], states: 3, variants: 0, inUse: true };
    await deleteMedia("a1");
    expect(confirm).not.toHaveBeenCalled();
    expect(authedRequest).not.toHaveBeenCalled();
    confirm.mockRestore();
  });
});
