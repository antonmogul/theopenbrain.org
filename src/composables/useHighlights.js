import { computed } from "vue";
import { useAuth } from "./useAuth";
import { authedRequest as supabaseRest } from "@/services/api/client";
import { useCrudResource } from "./useCrudResource";

// The highlight palette, the board's five (Study panel v3, Figma 3688:6138),
// in the board's order. `value` is what a highlight row stores
// (`highlights.color`); those keys never change, so no saved highlight needs a
// migration. Only the looks moved: the old "purple" is now Violet #9386d6
// (first), and every other key keeps its hue (yellow, blue, pink, green).
// `hex` is the single source for every swatch: the panel's dots, the
// timeline's highlight lane, the toolbar and the marks in the text (whose
// fills `HIGHLIGHT_FILL` derives from it). `class`/`bgClass` are legacy
// Tailwind names, not used to paint anything.
export const HIGHLIGHT_COLORS = [
  {
    value: "purple",
    name: "Violet",
    class: "bg-purple-200",
    bgClass: "bg-purple-300",
    hex: "#9386d6",
  },
  {
    value: "yellow",
    name: "Yellow",
    class: "bg-yellow-200",
    bgClass: "bg-yellow-300",
    hex: "#e4d460",
  },
  {
    value: "blue",
    name: "Blue",
    class: "bg-blue-200",
    bgClass: "bg-blue-300",
    hex: "#6e9ad9",
  },
  {
    value: "pink",
    name: "Pink",
    class: "bg-pink-200",
    bgClass: "bg-pink-300",
    hex: "#e590c6",
  },
  {
    value: "green",
    name: "Green",
    class: "bg-green-200",
    bgClass: "bg-green-300",
    hex: "#85ba7a",
  },
];

// A new highlight starts yellow, as it did when yellow led the list.
export const DEFAULT_HIGHLIGHT_COLOR = "yellow";

// Map of highlight color value -> swatch hex.
export const HIGHLIGHT_HEX = Object.fromEntries(
  HIGHLIGHT_COLORS.map((c) => [c.value, c.hex])
);

// `hex` mixed toward white by `amount` (0 = white, 1 = the colour), as #rrggbb.
export function mixWithWhite(hex, amount) {
  const channel = (i) => {
    const c = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
    return Math.round(255 + (c - 255) * amount)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${channel(0)}${channel(1)}${channel(2)}`;
}

// What the marks in the chapter text paint: the swatch softened so the ink on
// it stays far above AA (highlightPalette.test.js holds it), and the full
// swatch under the pointer.
export const HIGHLIGHT_FILL = Object.fromEntries(
  HIGHLIGHT_COLORS.map((c) => [c.value, mixWithWhite(c.hex, 0.6)])
);
export const HIGHLIGHT_FILL_HOVER = HIGHLIGHT_HEX;

export function useHighlights(options = {}) {
  const { paragraphId = null } = options;

  const { user } = useAuth();

  // Shared list/loading/error + fetch/delete scaffold. `highlights` is an alias
  // for the resource's `list` so the public API is unchanged.
  const {
    list: highlights,
    loading,
    error,
    runFetch,
    removeById,
  } = useCrudResource({
    request: supabaseRest,
    table: "highlights",
    logLabel: "useHighlights",
  });

  // Fetch highlights for current user
  async function fetchHighlights(filterParagraphId = null) {
    if (!user.value) {
      highlights.value = [];
      return;
    }

    const userId = user.value.id;
    let query = `highlights?user_id=eq.${userId}&select=*&order=created_at.desc`;

    // Filter by paragraph if specified
    const targetParagraphId = filterParagraphId || paragraphId;
    if (targetParagraphId) {
      query += `&paragraph_id=eq.${targetParagraphId}`;
    }

    await runFetch(query, {
      shouldCommit: () => user.value?.id === userId,
    });
  }

  // Fetch highlights for multiple paragraphs (batch)
  async function fetchHighlightsForParagraphs(paragraphIds) {
    if (!user.value || !paragraphIds?.length) {
      highlights.value = [];
      return;
    }

    const userId = user.value.id;
    const idsParam = paragraphIds.map((id) => `"${id}"`).join(",");
    const query = `highlights?user_id=eq.${userId}&paragraph_id=in.(${idsParam})&select=*&order=start_offset.asc`;

    await runFetch(query, {
      shouldCommit: () => user.value?.id === userId,
    });
  }

  // Get highlights grouped by paragraph
  const highlightsByParagraph = computed(() => {
    const grouped = {};
    for (const h of highlights.value) {
      if (!grouped[h.paragraph_id]) {
        grouped[h.paragraph_id] = [];
      }
      grouped[h.paragraph_id].push(h);
    }
    // Sort highlights within each paragraph by start_offset
    for (const pId of Object.keys(grouped)) {
      grouped[pId].sort((a, b) => a.start_offset - b.start_offset);
    }
    return grouped;
  });

  // Create a new highlight
  async function createHighlight({
    paragraphId: pId,
    startOffset,
    endOffset,
    selectedText,
    color = "yellow",
    note = null,
    isPublic = false,
    tags = [],
  }) {
    if (!user.value) {
      throw new Error("User not authenticated");
    }

    try {
      const data = await supabaseRest("highlights", {
        method: "POST",
        headers: {
          Prefer: "return=representation",
        },
        body: JSON.stringify({
          user_id: user.value.id,
          paragraph_id: pId,
          start_offset: startOffset,
          end_offset: endOffset,
          selected_text: selectedText,
          color: color,
          note: note,
          is_public: isPublic,
          tags: tags,
        }),
      });

      const newHighlight = Array.isArray(data) ? data[0] : data;

      // Add to local state
      highlights.value = [...highlights.value, newHighlight];

      return newHighlight;
    } catch (e) {
      console.error("useHighlights: Error creating highlight:", e);
      throw e;
    }
  }

  // Update a highlight
  async function updateHighlight(highlightId, updates) {
    try {
      await supabaseRest(`highlights?id=eq.${highlightId}`, {
        method: "PATCH",
        body: JSON.stringify(updates),
      });

      // Update local state
      const index = highlights.value.findIndex((h) => h.id === highlightId);
      if (index !== -1) {
        highlights.value[index] = { ...highlights.value[index], ...updates };
        highlights.value = [...highlights.value]; // Trigger reactivity
      }
    } catch (e) {
      console.error("useHighlights: Error updating highlight:", e);
      throw e;
    }
  }

  // Delete a highlight
  async function deleteHighlight(highlightId) {
    await removeById(highlightId);
  }

  // Toggle public status
  async function togglePublic(highlightId) {
    const highlight = highlights.value.find((h) => h.id === highlightId);
    if (highlight) {
      await updateHighlight(highlightId, { is_public: !highlight.is_public });
    }
  }

  // Get color class for a highlight
  function getColorClass(color) {
    const colorConfig = HIGHLIGHT_COLORS.find((c) => c.value === color);
    return colorConfig?.class || "bg-yellow-200";
  }

  // Get recent highlights (for dashboard)
  async function fetchRecentHighlights(limit = 5) {
    if (!user.value) return [];

    try {
      const query = `highlights?user_id=eq.${user.value.id}&select=*&order=created_at.desc&limit=${limit}`;
      const data = await supabaseRest(query);
      return data || [];
    } catch (e) {
      console.error("useHighlights: Error fetching recent highlights:", e);
      return [];
    }
  }

  return {
    highlights,
    loading,
    error,
    highlightsByParagraph,
    fetchHighlights,
    fetchHighlightsForParagraphs,
    createHighlight,
    updateHighlight,
    deleteHighlight,
    togglePublic,
    getColorClass,
    fetchRecentHighlights,
  };
}
