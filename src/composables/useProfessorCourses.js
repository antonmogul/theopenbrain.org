import { ref } from "vue";
import { authedRequest as supabaseRest } from "@/services/api/client";
import { couldntLoad } from "@/composables/withAsyncState";

/** Is this API error "the function isn't there yet" (before a db push)? */
const isMissingFunction = (err) =>
  err?.status === 404 || /PGRST202/.test(String(err?.response || ""));

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * What a course's delete dialog says goes with it (OPENBRAIN-73). The
 * database removes all of this with the course: its enrolments, its chapter
 * list, and its quizzes with every student's results.
 * @param {{ studentCount?: number }} course
 */
export function courseDeleteWarning(course) {
  const students = Number(course?.studentCount) || 0;
  const who =
    students > 0
      ? `Its ${plural(students, "student")} will be removed from it`
      : "No students are enrolled in it";
  return `${who}. The course's quizzes are deleted too, with every student's results on them. The chapters themselves stay in the book. This can't be undone.`;
}

/** The line shown once a course is deleted, from delete_course()'s counts. */
export function courseDeletedMessage(title, counts) {
  const name = title ? `“${title}”` : "The course";
  const parts = [];
  if (counts?.students > 0)
    parts.push(`${plural(counts.students, "student")} removed`);
  if (counts?.quizzes > 0)
    parts.push(`${plural(counts.quizzes, "quiz", "quizzes")} deleted`);
  return parts.length
    ? `${name} was deleted: ${parts.join(", ")}.`
    : `${name} was deleted.`;
}

/** A plain sentence for a course request that failed. */
export function courseErrorMessage(err, fallback) {
  const body = String(err?.response || err?.message || "");
  if (/course_not_found/.test(body))
    return "That course is already gone, or it belongs to another professor.";
  if (err?.status === 401 || err?.status === 403 || /42501/.test(body))
    return "You can't change this course. Check you are still signed in as its professor.";
  if (err instanceof TypeError || /Failed to fetch|NetworkError/i.test(body))
    return "We couldn't reach the database. Check your connection and try again.";
  return fallback;
}

/**
 * Professor-dashboard "Courses" section: the professor's courses (with per-course
 * student/module counts), the inline course editor, and course CRUD (save,
 * delete, duplicate).
 *
 * Extracted verbatim from ProfessorDashboardView.vue (#12 — professor dashboard
 * section composables). Behavior unchanged; only relocated. Self-contained apart
 * from `profile` (passed in) for professor_id on new/duplicated courses.
 *
 * `duplicateCourse` is also reused by the Collaboration section's "Clone" action,
 * so it lives here with the rest of course CRUD.
 *
 * Nothing here opens a browser box (OPENBRAIN-73): a failure is one plain
 * line in `courseNotice`, a finished delete or copy one line in `courseDone`,
 * and the view asks before a delete with its ConfirmDialog.
 *
 * @param {import('vue').Ref} profile - the authenticated user's profile ref
 */
export function useProfessorCourses(profile) {
  // ---- state ----
  const courses = ref([]);
  const coursesLoading = ref(false);
  const coursesError = ref(null);
  // A save, delete or copy that failed, in plain words (role="alert").
  const courseNotice = ref("");
  // What just happened: "… was deleted" (role="status").
  const courseDone = ref("");
  // A write is on its way: the dialog's and the form's buttons wait.
  const courseBusy = ref(false);
  const showCourseEditor = ref(false);
  const editingCourse = ref(null);
  const courseForm = ref({
    title: "",
    description: "",
    course_code: "",
    semester: "",
    course_type: "course",
    welcome_message: "",
    is_published: false,
  });

  // ---- fetch ----
  async function fetchCourses() {
    coursesLoading.value = true;
    coursesError.value = null;

    try {
      const data = await supabaseRest(
        `courses?professor_id=eq.${profile.value?.id}&select=*&order=created_at.desc`
      );

      // Get enrollment counts for each course
      const coursesWithStats = await Promise.all(
        data.map(async (course) => {
          const enrollments = await supabaseRest(
            `course_enrollments?course_id=eq.${course.id}&select=id`
          );
          const moduleCount = await supabaseRest(
            `course_modules?course_id=eq.${course.id}&select=id`
          );
          return {
            ...course,
            studentCount: enrollments.length,
            moduleCount: moduleCount.length,
          };
        })
      );

      courses.value = coursesWithStats;
    } catch (err) {
      console.error("Error fetching courses:", err);
      coursesError.value = couldntLoad("your courses");
    } finally {
      coursesLoading.value = false;
    }
  }

  // ---- CRUD ----
  function openCourseEditor(course = null) {
    courseNotice.value = "";
    courseDone.value = "";
    if (course) {
      editingCourse.value = course;
      courseForm.value = {
        title: course.title,
        description: course.description || "",
        course_code: course.course_code || "",
        semester: course.semester || "",
        course_type: course.course_type || "course",
        welcome_message: course.welcome_message || "",
        is_published: course.is_published || false,
      };
    } else {
      editingCourse.value = null;
      courseForm.value = {
        title: "",
        description: "",
        course_code: "",
        semester: "",
        course_type: "course",
        welcome_message: "",
        is_published: false,
      };
    }
    showCourseEditor.value = true;
  }

  function closeCourseEditor() {
    showCourseEditor.value = false;
    editingCourse.value = null;
  }

  async function saveCourse() {
    courseNotice.value = "";
    courseDone.value = "";
    if (!courseForm.value.title.trim()) {
      courseNotice.value = "Give the course a title.";
      return false;
    }
    courseBusy.value = true;
    try {
      const courseData = {
        title: courseForm.value.title.trim(),
        description: courseForm.value.description,
        course_code: courseForm.value.course_code,
        semester: courseForm.value.semester,
        is_published: courseForm.value.is_published,
      };

      if (editingCourse.value) {
        await supabaseRest(`courses?id=eq.${editingCourse.value.id}`, {
          method: "PATCH",
          body: JSON.stringify(courseData),
        });
      } else {
        courseData.professor_id = profile.value?.id;
        await supabaseRest("courses", {
          method: "POST",
          headers: { Prefer: "return=representation" },
          body: JSON.stringify(courseData),
        });
      }

      closeCourseEditor();
      await fetchCourses();
      return true;
    } catch (err) {
      // The form stays open with what was typed.
      console.error("Error saving course:", err);
      courseNotice.value = courseErrorMessage(
        err,
        "The course didn't save. Try again."
      );
      return false;
    } finally {
      courseBusy.value = false;
    }
  }

  /**
   * Delete a course and everything that hangs on it, in one step. The view
   * asks first (ConfirmDialog, courseDeleteWarning); this only deletes.
   *
   * delete_course() (20261204220000_delete_course.sql) does it in one
   * transaction and returns what went with the course. Until that migration
   * is pushed the function answers 404, and the course row is deleted
   * directly: the enrolments, the chapter list and the quizzes go with it
   * through the tables' ON DELETE CASCADE, so that is one step too.
   * @param {{ id: string, title?: string }|string} course
   * @returns {Promise<boolean>} whether the course is gone
   */
  async function deleteCourse(course) {
    const id = typeof course === "string" ? course : course?.id;
    const title =
      typeof course === "string"
        ? courses.value.find((c) => c.id === id)?.title
        : course?.title;
    if (!id) return false;
    courseNotice.value = "";
    courseDone.value = "";
    courseBusy.value = true;
    try {
      let counts = null;
      try {
        counts = await supabaseRest("rpc/delete_course", {
          method: "POST",
          body: JSON.stringify({ p_course_id: id }),
        });
      } catch (err) {
        if (!isMissingFunction(err)) throw err;
        const rows = await supabaseRest(`courses?id=eq.${id}`, {
          method: "DELETE",
          headers: { Prefer: "return=representation" },
        });
        // No row back: the database let nothing be deleted.
        if (Array.isArray(rows) && rows.length === 0)
          throw Object.assign(new Error("course_not_found"), { status: 404 });
      }
      courses.value = courses.value.filter((c) => c.id !== id);
      courseDone.value = courseDeletedMessage(title, counts);
      await fetchCourses();
      return true;
    } catch (err) {
      console.error("Error deleting course:", err);
      courseNotice.value = courseErrorMessage(
        err,
        "The course wasn't deleted. Nothing was removed. Try again."
      );
      return false;
    } finally {
      courseBusy.value = false;
    }
  }

  async function duplicateCourse(course) {
    courseNotice.value = "";
    courseDone.value = "";
    courseBusy.value = true;
    let copyId = null;
    try {
      const newCourse = {
        professor_id: profile.value?.id,
        title: `Copy of ${course.title}`,
        description: course.description,
        course_code: "",
        semester: "",
        is_published: false,
      };

      const result = await supabaseRest("courses", {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify(newCourse),
      });
      copyId = result[0].id;

      // Copy course modules
      const courseModules = await supabaseRest(
        `course_modules?course_id=eq.${course.id}&select=*`
      );

      for (const mod of courseModules) {
        await supabaseRest("course_modules", {
          method: "POST",
          body: JSON.stringify({
            course_id: copyId,
            module_id: mod.module_id,
            order_index: mod.order_index,
            custom_title: mod.custom_title,
            is_required: mod.is_required,
          }),
        });
      }

      courseDone.value = `“${newCourse.title}” was made as a draft, with the same chapters and no students.`;
      await fetchCourses();
      return true;
    } catch (err) {
      console.error("Error duplicating course:", err);
      // The copy exists but its chapters did not all arrive: say so, since
      // the list will show it.
      courseNotice.value = copyId
        ? "The copy was made, but not all of its chapters were added. Open the library to add the rest."
        : courseErrorMessage(err, "The course wasn't copied. Try again.");
      if (copyId) await fetchCourses();
      return false;
    } finally {
      courseBusy.value = false;
    }
  }

  return {
    // state
    courses,
    coursesLoading,
    coursesError,
    courseNotice,
    courseDone,
    courseBusy,
    showCourseEditor,
    editingCourse,
    courseForm,
    // fetch
    fetchCourses,
    // CRUD
    openCourseEditor,
    closeCourseEditor,
    saveCourse,
    deleteCourse,
    duplicateCourse,
  };
}
