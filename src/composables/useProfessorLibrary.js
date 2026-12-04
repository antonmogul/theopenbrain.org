import { ref } from "vue";
import { authedRequest as supabaseRest } from "@/services/api/client";
import { couldntLoad } from "@/composables/withAsyncState";

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const quoted = (titles) => titles.map((t) => `“${t}”`);
const listed = (items) =>
  items.length < 2
    ? items.join("")
    : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;

/** The database refused a row because that chapter is already in the course. */
const isAlreadyInCourse = (err) =>
  err?.status === 409 ||
  /23505|course_modules_course_id_module_id_key/.test(
    String(err?.response || err?.message || "")
  );

/**
 * What the library says after "Add to course" (OPENBRAIN-73, P4). A chapter
 * that was already in the course used to be a raw "409" in a browser box.
 * @param {string[]} added - titles of the chapters added
 * @param {string[]} already - titles of the chapters that were already there
 * @param {string} course - the course's title
 */
export function addedToCourseMessage(added, already, course) {
  const to = course ? `“${course}”` : "the course";
  const parts = [];
  if (added.length)
    parts.push(
      added.length <= 2
        ? `Added ${listed(quoted(added))} to ${to}.`
        : `Added ${plural(added.length, "chapter")} to ${to}.`
    );
  if (already.length) {
    const where = added.length ? "it" : to;
    parts.push(
      already.length <= 2
        ? `${listed(quoted(already))} ${already.length === 1 ? "was" : "were"} already in ${where}.`
        : `${plural(already.length, "chapter")} were already in ${where}.`
    );
  }
  return parts.join(" ");
}

/**
 * Professor-dashboard "Content Library" section: the published module catalog,
 * lazy per-module section expansion, module multi-selection, and adding selected
 * modules to a course.
 *
 * Extracted verbatim from ProfessorDashboardView.vue (#12 — professor dashboard
 * section composables). Behavior unchanged; only relocated.
 *
 * `addModulesToCourse` refreshes the courses list after attaching modules (so the
 * per-course module counts update). That list lives in useProfessorCourses, so a
 * `refetchCourses` callback is passed in rather than reaching across composables.
 *
 * @param {() => Promise<void>} refetchCourses - re-fetches the professor's
 *   courses after modules are added (defaults to a no-op for standalone use)
 */
export function useProfessorLibrary(refetchCourses = () => Promise.resolve()) {
  // ---- state ----
  const modules = ref([]);
  const modulesLoading = ref(false);
  const modulesError = ref(null);
  const selectedModules = ref([]);
  // "Add to course" that failed, in plain words (role="alert"), and what it
  // did when it worked (role="status"). No browser boxes (OPENBRAIN-73).
  const libraryNotice = ref("");
  const libraryDone = ref("");
  const libraryBusy = ref(false);
  const expandedModuleId = ref(null);
  const moduleSections = ref([]);

  // ---- fetch ----
  async function fetchModules() {
    modulesLoading.value = true;
    modulesError.value = null;

    try {
      const data = await supabaseRest(
        "modules?status=eq.published&select=id,title,slug,description,order_index&order=order_index.asc"
      );
      modules.value = data;
    } catch (err) {
      console.error("Error fetching modules:", err);
      modulesError.value = couldntLoad("the chapters");
    } finally {
      modulesLoading.value = false;
    }
  }

  async function fetchModuleSections(moduleId) {
    try {
      const sections = await supabaseRest(
        `sections?module_id=eq.${moduleId}&select=id,title,slug,order_index&order=order_index.asc`
      );
      moduleSections.value = sections;
    } catch (err) {
      console.error("Error fetching sections:", err);
    }
  }

  // ---- selection ----
  function toggleModuleExpand(moduleId) {
    if (expandedModuleId.value === moduleId) {
      expandedModuleId.value = null;
      moduleSections.value = [];
    } else {
      expandedModuleId.value = moduleId;
      fetchModuleSections(moduleId);
    }
  }

  function toggleModuleSelection(moduleId) {
    const index = selectedModules.value.indexOf(moduleId);
    if (index === -1) {
      selectedModules.value.push(moduleId);
    } else {
      selectedModules.value.splice(index, 1);
    }
  }

  /**
   * Add the ticked chapters to a course. A chapter that is already in the
   * course is skipped and named, not an error; the rest are still added.
   * @param {string} courseId
   * @param {string} [courseTitle] - for the line that says what happened
   * @returns {Promise<boolean>} whether it finished
   */
  async function addModulesToCourse(courseId, courseTitle = "") {
    libraryNotice.value = "";
    libraryDone.value = "";
    if (selectedModules.value.length === 0) {
      libraryNotice.value = "Tick at least one chapter to add.";
      return false;
    }
    if (!courseId) {
      libraryNotice.value = "Choose the course to add them to.";
      return false;
    }

    const titleOf = (id) =>
      modules.value.find((m) => m.id === id)?.title || "A chapter";
    const added = [];
    const already = [];
    libraryBusy.value = true;
    try {
      // What the course already has: to skip those, and to number the rest.
      const existing = await supabaseRest(
        `course_modules?course_id=eq.${courseId}&select=module_id,order_index&order=order_index.desc`
      );
      const inCourse = new Set(existing.map((row) => row.module_id));
      let nextOrder = existing.length > 0 ? existing[0].order_index + 1 : 0;

      for (const moduleId of [...selectedModules.value]) {
        if (inCourse.has(moduleId)) {
          already.push(moduleId);
          continue;
        }
        try {
          await supabaseRest("course_modules", {
            method: "POST",
            body: JSON.stringify({
              course_id: courseId,
              module_id: moduleId,
              order_index: nextOrder,
              is_required: true,
            }),
          });
          nextOrder++;
          added.push(moduleId);
        } catch (err) {
          // Added from another tab since the list was read.
          if (!isAlreadyInCourse(err)) throw err;
          already.push(moduleId);
        }
      }

      selectedModules.value = [];
      if (added.length) await refetchCourses();
      libraryDone.value = addedToCourseMessage(
        added.map(titleOf),
        already.map(titleOf),
        courseTitle
      );
      return true;
    } catch (err) {
      console.error("Error adding modules:", err);
      // What was not added stays ticked, so it can be tried again.
      const done = new Set([...added, ...already]);
      selectedModules.value = selectedModules.value.filter(
        (id) => !done.has(id)
      );
      const refused =
        err?.status === 401 ||
        err?.status === 403 ||
        /42501/.test(String(err?.response || ""));
      const why = refused
        ? "The database didn't allow it. Check you are still signed in as this course's professor."
        : "Try again.";
      libraryNotice.value = added.length
        ? `${plural(added.length, "chapter")} added, then it stopped. The rest are still ticked. ${why}`
        : `The chapters weren't added. ${why}`;
      if (added.length) await refetchCourses();
      return false;
    } finally {
      libraryBusy.value = false;
    }
  }

  return {
    // state
    modules,
    modulesLoading,
    modulesError,
    selectedModules,
    libraryNotice,
    libraryDone,
    libraryBusy,
    expandedModuleId,
    moduleSections,
    // fetch
    fetchModules,
    fetchModuleSections,
    // selection
    toggleModuleExpand,
    toggleModuleSelection,
    addModulesToCourse,
  };
}
