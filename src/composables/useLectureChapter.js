import { ref, shallowRef } from "vue";
import { apiRequest } from "@/services/api/client";
import { useChapterCatalog } from "@/composables/useChapterCatalog";
import { chapterOutline } from "@/data/decks/lecture.js";
import { WIDGET_THUMBS } from "@/widgets/thumbnails.js";

/**
 * The chapters a lecture can be built from, and one chapter's content as
 * the picker shows it (OPENBRAIN-58).
 *
 * Only published chapters are offered: a slide links back to its paragraph,
 * and students can't open a draft. The rows are the reader's own (module,
 * sections, paragraphs, the figure records the paragraphs name), fetched
 * the way useChapter does and turned into an outline by
 * data/decks/lecture.js. Outlines are kept per slug while the editor is
 * open, so coming back to a chapter doesn't ask again.
 */
const quoted = (ids) => ids.map((id) => `"${id}"`).join(",");

/** A published chapter's rows: { module, sections, paragraphs, animations }. */
export async function fetchChapterRows(slug) {
  const modules = await apiRequest(
    `modules?slug=eq.${encodeURIComponent(slug)}&status=eq.published&select=id,title,slug,order_index`
  );
  const module = Array.isArray(modules) ? modules[0] : null;
  if (!module) throw new Error("That chapter isn't published.");
  const sections = await apiRequest(
    `sections?module_id=eq.${module.id}&select=id,title,slug,order_index,parent_section_id&order=order_index.asc`
  );
  const sectionIds = (sections || []).map((s) => s.id);
  const paragraphs = sectionIds.length
    ? await apiRequest(
        `paragraphs?section_id=in.(${quoted(sectionIds)})&select=id,section_id,order_index,content,content_text,animation_id,is_subsection_header,subsection_level&order=order_index.asc`
      )
    : [];
  const figureIds = [
    ...new Set((paragraphs || []).map((p) => p.animation_id).filter(Boolean)),
  ];
  const animations = figureIds.length
    ? await apiRequest(
        `animations?id=in.(${quoted(figureIds)})&select=id,animation_key,title,media_type,image_file_url,description,lottie_file_url,video_file_url,config`
      )
    : [];
  const states = figureIds.length
    ? await apiRequest(
        `animation_states?animation_id=in.(${quoted(figureIds)})&is_highlight_state=eq.false&select=animation_id,state_label,state_description,order_index&order=order_index.asc`
      )
    : [];
  for (const row of animations || []) {
    const labels = (states || [])
      .filter((s) => s.animation_id === row.id)
      .map((s) => s.state_description || s.state_label);
    if (labels.length) row.states = labels;
  }
  return {
    module,
    sections: sections || [],
    paragraphs: paragraphs || [],
    animations: animations || [],
  };
}

export function useLectureChapter({ fetchRows = fetchChapterRows } = {}) {
  const catalog = useChapterCatalog();
  const chapters = catalog.modules;
  const status = ref("idle"); // idle | loading | ready | error
  const error = ref("");
  const outline = shallowRef(null);
  const cache = new Map();
  let run = 0;

  /** The published chapters, for the chapter select. */
  const loadChapters = () => catalog.fetchCatalog();

  /** Load `slug`'s outline (from memory when it was loaded before). */
  async function load(slug) {
    const mine = ++run;
    error.value = "";
    if (!slug) {
      outline.value = null;
      status.value = "idle";
      return null;
    }
    if (cache.has(slug)) {
      outline.value = cache.get(slug);
      status.value = "ready";
      return outline.value;
    }
    status.value = "loading";
    outline.value = null;
    try {
      const built = chapterOutline(await fetchRows(slug), {
        widgetThumbs: WIDGET_THUMBS,
      });
      cache.set(slug, built);
      if (mine !== run) return null;
      outline.value = built;
      status.value = "ready";
      return built;
    } catch (err) {
      if (mine !== run) return null;
      error.value =
        err instanceof TypeError
          ? "Couldn't reach the book. Check your connection and try again."
          : err?.message?.startsWith("That chapter")
            ? err.message
            : "The chapter couldn't load. Try again.";
      status.value = "error";
      return null;
    }
  }

  return { chapters, loadChapters, status, error, outline, load };
}
