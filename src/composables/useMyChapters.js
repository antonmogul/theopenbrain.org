/*
 * useMyChapters — the chapters a reader has opened (OPENBRAIN-101).
 *
 * Stuart, 24 Sep: "In Dashboard, instead of 'my courses', it should be 'my
 * chapters', and get populated from any chapter they've interacted with."
 * Opening a chapter writes a reading_progress row (useReadingProgress), so
 * those rows, joined to the catalog, are the reader's chapters, most recent
 * first. Course enrolment is not needed.
 */
import { computed, ref } from "vue";
import { useAuth } from "@/composables/useAuth";
import { useChapterCatalog } from "@/composables/useChapterCatalog";
import { readDashboardRows } from "./dashboardReadRows";

// Course and standalone reading positions are distinct in the reader.
// The dashboard shares this promise across the chapter, course and stats
// panels for one refresh, without caching another account's response.
export function readStudentProgress(userId) {
  if (!userId) return Promise.resolve([]);
  return readDashboardRows(
    `reading_progress?user_id=eq.${userId}&select=id,module_id,course_id,scroll_position,is_completed,last_accessed_at,time_spent_seconds&order=last_accessed_at.desc.nullslast,id.desc`
  );
}

export function resumeQuery(courseId) {
  return courseId ? { resume: "1", courseId } : { resume: "1" };
}

/**
 * The reader's chapters from catalog modules and reading_progress rows.
 * A chapter read in two courses has two rows; the most recent one counts.
 * @returns {Array<{module, percent, status, lastAccessedAt, timeSpentSeconds, route}>}
 *   status: "done" | "reading" | "opened"
 */
export function myChaptersFrom(modules, rows) {
  const byModule = new Map();
  for (const row of rows || []) {
    const prev = byModule.get(row.module_id);
    if (!prev || (row.last_accessed_at || "") > (prev.last_accessed_at || ""))
      byModule.set(row.module_id, row);
  }
  const out = [];
  for (const mod of modules || []) {
    const row = byModule.get(mod.id);
    if (!row) continue;
    const percent = row.is_completed
      ? 100
      : Math.max(0, Math.min(100, Math.round(row.scroll_position || 0)));
    out.push({
      module: mod,
      courseId: row.course_id || null,
      percent,
      status: row.is_completed ? "done" : percent > 0 ? "reading" : "opened",
      lastAccessedAt: row.last_accessed_at || null,
      timeSpentSeconds: row.time_spent_seconds || 0,
      route: `/chapter/${mod.order_index}/${mod.slug}`,
    });
  }
  return out.sort((a, b) =>
    (b.lastAccessedAt || "").localeCompare(a.lastAccessedAt || "")
  );
}

export function useMyChapters() {
  const { user } = useAuth();
  const { modules, loaded, fetchCatalog } = useChapterCatalog();
  const rows = ref([]);
  const loading = ref(false);
  const error = ref(null);

  let requestId = 0;
  async function fetchMyChapters(progressRows) {
    const owner = user.value?.id;
    const request = ++requestId;
    const current = () => request === requestId && owner === user.value?.id;
    rows.value = [];
    error.value = null;
    loading.value = !!owner;
    if (!owner) return;
    try {
      const [, progress] = await Promise.all([
        fetchCatalog(),
        progressRows ?? readStudentProgress(owner),
      ]);
      if (!current()) return;
      // fetchCatalog resolves with [] on a failed request so the reader
      // shell can still mount. A dashboard needs to distinguish that from
      // a successful, empty catalog and offer the reader a retry.
      if (!loaded.value) throw new Error("Chapter catalog unavailable");
      rows.value = Array.isArray(progress) ? progress : [];
    } catch (e) {
      if (!current()) return;
      console.warn("[useMyChapters] could not load reading progress", e);
      error.value = e;
    } finally {
      if (request === requestId) loading.value = false;
    }
  }

  const chapters = computed(() => myChaptersFrom(modules.value, rows.value));
  /** ProgressCard's shape: the most recent chapter not finished yet. */
  const continueReading = computed(() => {
    const next = chapters.value.find((c) => c.status !== "done");
    return next
      ? {
          module: next.module,
          courseId: next.courseId,
          lastAccessedAt: next.lastAccessedAt,
          scrollPosition: next.percent,
        }
      : null;
  });

  return { chapters, continueReading, loading, error, fetchMyChapters };
}
