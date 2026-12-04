import { ref } from "vue";
import { authedRequest as supabaseRest } from "@/services/api/client";
import { couldntLoad } from "@/composables/withAsyncState";

// Every write asks for the rows it changed. The database's row rules filter
// a write they don't allow down to no rows and still answer 200, as does a
// write to a row that has been deleted, so "no error" is not "saved"
// (OPENBRAIN-74, the creator's quiz editor's D6 here).
const ROWS_BACK = { Prefer: "return=representation" };
const changedARow = (rows) => Array.isArray(rows) && rows.length > 0;

/**
 * Professor-dashboard "Assessments" section: quizzes attached to the professor's
 * courses (with per-quiz attempt/score/question stats), the inline assessment
 * editor, and assessment CRUD.
 *
 * Extracted verbatim from ProfessorDashboardView.vue (#12 — professor dashboard
 * section composables). Behavior unchanged; only relocated.
 *
 * Depends on two refs from sibling state:
 *   - `profile` for created_by on new assessments and for scoping the fetch to
 *     the professor's courses.
 *   - `courses` so a brand-new assessment defaults its course_id to the first
 *     course, exactly as the view did (`courses.value[0]?.id`).
 *
 * @param {import('vue').Ref} profile - the authenticated user's profile ref
 * @param {import('vue').Ref} courses - the professor's courses list ref
 */
export function useProfessorAssessments(profile, courses) {
  // ---- state ----
  const assessments = ref([]);
  const assessmentsLoading = ref(false);
  const assessmentsError = ref(null);
  // A save or delete that failed, in plain words (role="alert"), and what
  // was just done (role="status"). No browser boxes (OPENBRAIN-73).
  const assessmentNotice = ref("");
  const assessmentDone = ref("");
  const assessmentBusy = ref(false);
  const showAssessmentEditor = ref(false);
  const editingAssessment = ref(null);
  const assessmentForm = ref({
    title: "",
    description: "",
    course_id: null,
    time_limit_minutes: 30,
    passing_score: 70,
    // One attempt unless the professor ticks the box (OPENBRAIN-73).
    allow_multiple_attempts: false,
    available_from: "",
    available_until: "",
    questions: [],
  });

  // ---- fetch ----
  async function fetchAssessments() {
    assessmentsLoading.value = true;
    assessmentsError.value = null;

    try {
      // Fetch quizzes created by this professor or attached to their courses
      const coursesData = await supabaseRest(
        `courses?professor_id=eq.${profile.value?.id}&select=id`
      );

      if (coursesData.length === 0) {
        assessments.value = [];
        return;
      }

      const courseIds = coursesData.map((c) => c.id).join(",");
      const data = await supabaseRest(
        `quizzes?course_id=in.(${courseIds})&select=*,courses(title)&order=created_at.desc`
      );

      // Get attempt stats for each quiz
      const assessmentsWithStats = await Promise.all(
        data.map(async (quiz) => {
          const attempts = await supabaseRest(
            `quiz_attempts?quiz_id=eq.${quiz.id}&select=status,score,total_points`
          );
          const completedAttempts = attempts.filter(
            (a) => a.status === "completed"
          );
          const avgScore = completedAttempts.length
            ? Math.round(
                completedAttempts.reduce(
                  (sum, a) => sum + (a.score / a.total_points) * 100,
                  0
                ) / completedAttempts.length
              )
            : 0;

          const questions = await supabaseRest(
            `quiz_questions?quiz_id=eq.${quiz.id}&select=id`
          );

          return {
            ...quiz,
            attemptCount: attempts.length,
            avgScore,
            questionCount: questions.length,
          };
        })
      );

      assessments.value = assessmentsWithStats;
    } catch (err) {
      console.error("Error fetching assessments:", err);
      assessmentsError.value = couldntLoad("the quizzes");
    } finally {
      assessmentsLoading.value = false;
    }
  }

  // ---- CRUD ----
  function openAssessmentEditor(assessment = null) {
    assessmentNotice.value = "";
    assessmentDone.value = "";
    if (assessment) {
      editingAssessment.value = assessment;
      assessmentForm.value = {
        title: assessment.title,
        description: assessment.description || "",
        course_id: assessment.course_id,
        time_limit_minutes: assessment.time_limit_minutes || 30,
        passing_score: assessment.passing_score || 70,
        // What is stored (null means "any number", as in the database), so
        // opening and saving a quiz changes nothing.
        allow_multiple_attempts: assessment.allow_multiple_attempts !== false,
        available_from: assessment.available_from || "",
        available_until: assessment.available_until || "",
        questions: [],
      };
    } else {
      editingAssessment.value = null;
      assessmentForm.value = {
        title: "",
        description: "",
        course_id: courses.value[0]?.id || null,
        time_limit_minutes: 30,
        passing_score: 70,
        allow_multiple_attempts: false,
        available_from: "",
        available_until: "",
        questions: [],
      };
    }
    showAssessmentEditor.value = true;
  }

  function closeAssessmentEditor() {
    showAssessmentEditor.value = false;
    editingAssessment.value = null;
  }

  async function saveAssessment() {
    assessmentNotice.value = "";
    assessmentDone.value = "";
    if (!String(assessmentForm.value.title || "").trim()) {
      assessmentNotice.value = "Give the quiz a title.";
      return false;
    }
    if (!assessmentForm.value.course_id) {
      assessmentNotice.value = "Choose the course this quiz belongs to.";
      return false;
    }
    assessmentBusy.value = true;
    try {
      const assessmentData = {
        title: assessmentForm.value.title.trim(),
        description: assessmentForm.value.description,
        course_id: assessmentForm.value.course_id,
        time_limit_minutes: assessmentForm.value.time_limit_minutes,
        passing_score: assessmentForm.value.passing_score,
        allow_multiple_attempts:
          assessmentForm.value.allow_multiple_attempts === true,
      };

      let rows;
      if (editingAssessment.value) {
        rows = await supabaseRest(
          `quizzes?id=eq.${editingAssessment.value.id}`,
          {
            method: "PATCH",
            headers: ROWS_BACK,
            body: JSON.stringify(assessmentData),
          }
        );
      } else {
        assessmentData.created_by = profile.value?.id;
        rows = await supabaseRest("quizzes", {
          method: "POST",
          headers: ROWS_BACK,
          body: JSON.stringify(assessmentData),
        });
      }
      // No row back: nothing was written. The form stays open with what was
      // typed, and the list is left alone so the quiz can be saved again.
      if (!changedARow(rows)) {
        assessmentNotice.value = editingAssessment.value
          ? "Nothing was saved: this quiz no longer exists, or it isn't yours to change. Reload the page to see what is there."
          : "The quiz wasn't created. Try again.";
        return false;
      }

      closeAssessmentEditor();
      await fetchAssessments();
      return true;
    } catch (err) {
      // The form stays open with what was typed.
      console.error("Error saving assessment:", err);
      assessmentNotice.value = "The quiz didn't save. Try again.";
      return false;
    } finally {
      assessmentBusy.value = false;
    }
  }

  /**
   * Delete a quiz. The view asks first (ConfirmDialog); this only deletes.
   *
   * One request: the quiz row. Its questions and every student's attempts
   * and answers go with it through the tables' ON DELETE CASCADE, so there
   * is no half-deleted quiz. (It used to delete the questions and attempts
   * by hand first; since OPENBRAIN-70 nobody may delete attempts directly,
   * so that step deleted nothing and said nothing.)
   * @param {{ id: string, title?: string }|string} assessment
   * @returns {Promise<boolean>} whether the quiz is gone
   */
  async function deleteAssessment(assessment) {
    const id = typeof assessment === "string" ? assessment : assessment?.id;
    const title =
      typeof assessment === "string"
        ? assessments.value.find((a) => a.id === id)?.title
        : assessment?.title;
    if (!id) return false;
    assessmentNotice.value = "";
    assessmentDone.value = "";
    assessmentBusy.value = true;
    try {
      const rows = await supabaseRest(`quizzes?id=eq.${id}`, {
        method: "DELETE",
        headers: ROWS_BACK,
      });
      // No row back: the database let nothing be deleted.
      if (!changedARow(rows)) {
        assessmentNotice.value =
          "That quiz is already gone, or it isn't yours to delete.";
        await fetchAssessments();
        return false;
      }
      assessmentDone.value = `${title ? `“${title}”` : "The quiz"} was deleted.`;
      await fetchAssessments();
      return true;
    } catch (err) {
      console.error("Error deleting assessment:", err);
      assessmentNotice.value =
        "The quiz wasn't deleted. Nothing was removed. Try again.";
      return false;
    } finally {
      assessmentBusy.value = false;
    }
  }

  return {
    // state
    assessments,
    assessmentsLoading,
    assessmentsError,
    assessmentNotice,
    assessmentDone,
    assessmentBusy,
    showAssessmentEditor,
    editingAssessment,
    assessmentForm,
    // fetch
    fetchAssessments,
    // CRUD
    openAssessmentEditor,
    closeAssessmentEditor,
    saveAssessment,
    deleteAssessment,
  };
}
