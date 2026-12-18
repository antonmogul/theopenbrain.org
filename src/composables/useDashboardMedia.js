import { readDashboardRows } from "./dashboardReadRows";
import { loadLottie } from "./useLottie.js";
import { ref, computed, nextTick } from "vue";
import { authedRequest as supabaseRest } from "@/services/api/client";
import { couldntLoad } from "@/composables/withAsyncState";

export function useDashboardMedia() {
  // ---- state ----
  const mediaItems = ref([]);
  const mediaTotal = ref(null);
  const mediaLoading = ref(false);
  const mediaError = ref(null);
  const mediaNotice = ref(""); // a delete that failed
  const mediaFilter = ref("all");
  const mediaSearch = ref("");
  const selectedMedia = ref(null);

  // ---- fetch ----
  let requestId = 0;
  async function fetchMedia({ totalsOnly = false } = {}) {
    const current = ++requestId;
    const filter = mediaFilter.value;
    mediaLoading.value = true;
    mediaError.value = null;
    try {
      const query = totalsOnly
        ? "animations?select=id&order=id.asc"
        : "animations?select=*&order=media_type,title,id" +
          (filter === "all" ? "" : "&media_type=eq." + filter);
      const data = await readDashboardRows(query, () => current === requestId);
      if (current !== requestId) return;
      if (!totalsOnly) mediaItems.value = data;
      if (totalsOnly || filter === "all") mediaTotal.value = data.length;
    } catch (err) {
      if (current !== requestId) return;
      console.error("Error fetching media:", err);
      mediaError.value = couldntLoad("the media library");
    } finally {
      if (current === requestId) mediaLoading.value = false;
    }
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
      widget: [],
      other: [],
    };

    filteredMedia.value.forEach((item) => {
      const type = item.media_type || "other";
      (Object.hasOwn(groups, type) ? groups[type] : groups.other).push(item);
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
        mediaUsage.value = {
          error: "Usage information is unavailable. Reopen the asset to retry.",
        };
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
          const lottie = await loadLottie();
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
    if (
      mediaUsage.value?.inUse !== false ||
      selectedMedia.value?.id !== mediaId
    )
      return;
    mediaNotice.value = "";

    try {
      await supabaseRest(`animations?id=eq.${mediaId}`, {
        method: "DELETE",
      });
      selectedMedia.value = null;
      mediaTotal.value = null;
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
    mediaTotal,
    mediaLoading,
    mediaError,
    mediaNotice,
    mediaFilter,
    mediaSearch,
    selectedMedia,
    mediaUsage,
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
