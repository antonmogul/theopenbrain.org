import { relativeShort } from "@/utils/format";
import { apiRequest as supabaseRest } from "@/services/api/client";
import { jumpToId } from "@/helper/readerJump";
import { useCrudResource } from "./useCrudResource";

/**
 * Where a trending passage is read: its chapter, at its paragraph. The
 * reader lands a chapter URL's #hash on the element with that id
 * (ChapterView's landOnHash, through readerJump), and a paragraph's id is
 * its row id. Null when the row came without its chapter, so the caller
 * shows the passage as text and not as a link that goes nowhere.
 *
 * Built from the module row, never a hard-coded number: the chapter number
 * is display-only and the reader resolves by slug.
 */
export function trendingPassageRoute(item) {
  const module = item?.paragraph?.section?.module;
  if (!item?.paragraph_id || !module?.slug || module.order_index == null)
    return null;
  return {
    path: `/chapter/${module.order_index}/${module.slug}`,
    hash: `#${item.paragraph_id}`,
  };
}

/** The chapter a trending passage is in, by name ("" when unknown). */
export const trendingPassageChapter = (item) =>
  item?.paragraph?.section?.module?.title || "";

export function useTrendingHighlights(options = {}) {
  const { limit = 10 } = options;

  // Shared list/loading/error + fetch scaffold. `trending` aliases the
  // resource's `list`. This resource is read-only (no create/update/delete),
  // so only runFetch is used.
  const {
    list: trending,
    loading,
    error,
    runFetch,
  } = useCrudResource({
    request: supabaseRest,
    logLabel: "useTrendingHighlights",
  });

  // Fetch trending highlights
  async function fetchTrending() {
    await runFetch(
      `trending_highlights?select=*&order=highlight_count.desc&limit=${limit}`
    );
  }

  // The same list with each passage's chapter, for a page outside the
  // reader (the student dashboard), where a passage is a link to its place
  // in the book (OPENBRAIN-74). `sections!section_id` names the
  // relationship, as in fetchTrendingForModule below.
  async function fetchTrendingWithChapters() {
    await runFetch(
      "trending_highlights?select=*," +
        "paragraph:paragraphs(section:sections!section_id(module:modules(slug,order_index,title)))" +
        `&order=highlight_count.desc&limit=${limit}`
    );
  }

  // Fetch trending highlights for a section. trending_highlights has no
  // section_id, so filter through its paragraph (inner embed) — the old
  // `section_id=eq.` filter was a 400 (OPENBRAIN-56).
  async function fetchTrendingForSection(sectionId) {
    await runFetch(
      `trending_highlights?select=*,paragraph:paragraphs!inner(section_id)&paragraph.section_id=eq.${sectionId}&order=highlight_count.desc&limit=${limit}`
    );
  }

  // Fetch a whole chapter's trending passages for the reader's timeline
  // (OPENBRAIN-128): through the paragraph's section to its module, at most
  // 200 rows. `sections!section_id` names the relationship: since
  // sections.anchor_paragraph_id (20260924030000) there are two between
  // paragraphs and sections, and a bare `sections` embed is PostgREST's
  // PGRST201 (HTTP 300, "more than one relationship"). Not runFetch: that
  // logs a failure with console.error, and the timeline asks for this on
  // every chapter, signed in or not, where the CI smoke fails on console
  // errors. A failure here is a quiet empty list.
  let moduleFetchVersion = 0;
  async function fetchTrendingForModule(moduleId) {
    const version = ++moduleFetchVersion;
    if (!moduleId) {
      trending.value = [];
      loading.value = false;
      return;
    }
    loading.value = true;
    error.value = null;
    try {
      const data = await supabaseRest(
        "trending_highlights?select=paragraph_id,selected_text,highlight_count," +
          "paragraph:paragraphs!inner(section:sections!section_id!inner(module_id))" +
          `&paragraph.section.module_id=eq.${encodeURIComponent(moduleId)}` +
          "&order=highlight_count.desc&limit=200"
      );
      if (version === moduleFetchVersion) trending.value = data || [];
    } catch (e) {
      if (version === moduleFetchVersion) {
        console.warn("useTrendingHighlights: trending unavailable:", e);
        error.value = e?.message || String(e);
        trending.value = [];
      }
    } finally {
      // A superseded request must not end the newer one's loading.
      if (version === moduleFetchVersion) loading.value = false;
    }
  }

  // Scroll a trending passage's paragraph to the middle of the screen and
  // flash it (readerJump: reduced motion, the reader's .ob-flash).
  function scrollToHighlight(item) {
    if (!item?.paragraph_id) return;
    jumpToId(item.paragraph_id, { align: "center", flash: true });
  }

  // Truncate text with ellipsis
  function truncateText(text, maxLength = 100) {
    if (!text || text.length <= maxLength) return text;
    return text.slice(0, maxLength) + "...";
  }

  return {
    trending,
    loading,
    error,
    fetchTrending,
    fetchTrendingWithChapters,
    fetchTrendingForSection,
    fetchTrendingForModule,
    scrollToHighlight,
    formatRelativeTime: relativeShort,
    truncateText,
  };
}
