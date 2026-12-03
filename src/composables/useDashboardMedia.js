import { ref, computed, nextTick } from "vue";
import { authedRequest as supabaseRest } from "@/services/api/client";
import { couldntLoad, withAsyncState } from "@/composables/withAsyncState";

/**
 * Creator-dashboard "Media" library section: animations/media data + CRUD.
 *
 * Extracted verbatim from DashboardView.vue (#10 — dashboard section
 * composables). Behavior unchanged; only relocated.
 *
 * Scope note: this owns only the media *library* (browse/filter/select/delete).
 * The media *picker* (attach/detach media to a content block) stays in the view
 * because it is glue between the chapters section (expandedChapterId,
 * fetchChapterContent) and this library — it will move with the chapters
 * section component in the #11 split. The view passes this composable's
 * `fetchMedia`/`mediaItems` to the picker.
 */
export function useDashboardMedia() {
  // ---- state ----
  const mediaItems = ref([]);
  const mediaLoading = ref(false);
  const mediaError = ref(null);
  const mediaNotice = ref(""); // a delete that failed
  const mediaFilter = ref("all"); // all, lottie, video, image, youtube
  const mediaSearch = ref("");
  const selectedMedia = ref(null);
  const showMediaUploadModal = ref(false);

  // ---- fetch ----
  async function fetchMedia() {
    await withAsyncState(
      { loading: mediaLoading, error: mediaError },
      "Error fetching media:",
      async () => {
        let endpoint = "animations?select=*&order=media_type,title";

        if (mediaFilter.value !== "all") {
          endpoint += `&media_type=eq.${mediaFilter.value}`;
        }

        const data = await supabaseRest(endpoint);
        mediaItems.value = data;
      },
      couldntLoad("the media library")
    );
  }

  // ---- derived ----
  const filteredMedia = computed(() => {
    if (!mediaSearch.value) return mediaItems.value;
    const search = mediaSearch.value.toLowerCase();
    return mediaItems.value.filter(
      (item) =>
        item.title?.toLowerCase().includes(search) ||
        item.animation_key?.toLowerCase().includes(search) ||
        item.description?.toLowerCase().includes(search)
    );
  });

  const mediaByType = computed(() => {
    const groups = {
      lottie: [],
      video: [],
      image: [],
      youtube: [],
      gsap: [],
      css: [],
    };

    filteredMedia.value.forEach((item) => {
      const type = item.media_type || "other";
      if (groups[type]) {
        groups[type].push(item);
      }
    });

    return groups;
  });

  // ---- actions ----
  // Where the selected asset is used (OPENBRAIN-55): paragraph and section
  // figures by animation_id, plus figure states/variants that cascade away
  // with it. null while loading; { error } if the lookup failed.
  const mediaUsage = ref(null);

  async function fetchMediaUsage(id) {
    mediaUsage.value = null;
    try {
      // `sections!section_id`: paragraphs and sections are joined both ways
      // (paragraphs.section_id, and a box's sections.anchor_paragraph_id since
      // 20260924030000), so an unqualified embed is ambiguous and PostgREST
      // refuses it with 300 / PGRST201.
      const [paragraphs, sections, states, variants] = await Promise.all([
        supabaseRest(
          `paragraphs?animation_id=eq.${id}&select=id,order_index,section:sections!section_id(title,module:modules(title))`
        ),
        supabaseRest(
          `sections?animation_id=eq.${id}&select=id,title,module:modules(title)`
        ),
        supabaseRest(`animation_states?animation_id=eq.${id}&select=id`),
        supabaseRest(`animation_variants?animation_id=eq.${id}&select=id`),
      ]);
      if (selectedMedia.value?.id !== id) return; // another asset was opened
      const places = [
        ...paragraphs.map((p) => ({
          chapter: p.section?.module?.title || "Unknown chapter",
          where: `${p.section?.title || "Section"} · paragraph ${
            (p.order_index ?? 0) + 1
          }`,
        })),
        ...sections.map((sec) => ({
          chapter: sec.module?.title || "Unknown chapter",
          where: `${sec.title} · section figure`,
        })),
      ];
      mediaUsage.value = {
        places,
        states: states.length,
        variants: variants.length,
        inUse: places.length + states.length + variants.length > 0,
      };
    } catch (err) {
      console.error("Error loading media usage:", err);
      if (selectedMedia.value?.id === id)
        mediaUsage.value = { error: err.message };
    }
  }

  async function selectMedia(item) {
    mediaNotice.value = "";
    selectedMedia.value = item;
    fetchMediaUsage(item.id);

    // Load Lottie preview for lottie items
    if (item.media_type === "lottie" && item.lottie_file_url) {
      await nextTick();
      const container = document.getElementById("lottie-preview-" + item.id);
      if (container) {
        container.innerHTML = "";
        try {
          const lottieModule = await import("lottie-web");
          const lottie = lottieModule.default;
          lottie.loadAnimation({
            container,
            renderer: "svg",
            loop: true,
            autoplay: true,
            path: item.lottie_file_url,
          });
        } catch (err) {
          console.error("Failed to load lottie preview:", err);
          container.innerHTML =
            '<p style="color: rgb(var(--color-mute)); text-align: center; padding: 1.25rem;">Failed to load animation</p>';
        }
      }
    }
  }

  async function deleteMedia(mediaId) {
    // Deleting a used asset breaks a figure or silently drops its states.
    // The section asks first (ConfirmDialog); this only deletes.
    if (mediaUsage.value?.inUse || !mediaUsage.value) return;
    mediaNotice.value = "";

    try {
      await supabaseRest(`animations?id=eq.${mediaId}`, {
        method: "DELETE",
      });
      selectedMedia.value = null;
      await fetchMedia();
    } catch (err) {
      console.error("Error deleting media:", err);
      mediaNotice.value = "The asset wasn't deleted. Try again.";
    }
  }

  function formatFileSize(bytes) {
    if (!bytes) return "Unknown";
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  }

  return {
    // state
    mediaItems,
    mediaLoading,
    mediaError,
    mediaNotice,
    mediaFilter,
    mediaSearch,
    selectedMedia,
    mediaUsage,
    showMediaUploadModal,
    // derived
    filteredMedia,
    mediaByType,
    // actions
    fetchMedia,
    selectMedia,
    deleteMedia,
    formatFileSize,
  };
}
