import { ref } from "vue";
import { authedRequest as supabaseRest } from "@/services/api/client";
import { couldntLoad } from "./withAsyncState";

/**
 * Professor-dashboard "Dashboard" (home) section: the top-of-page aggregate
 * stats — total courses, active students, quizzes, avg completion.
 *
 * Extracted verbatim from ProfessorDashboardView.vue (#12 — professor dashboard
 * section composables). Behavior unchanged; only relocated. The `profile` ref is
 * passed in so the composable stays self-contained and the single source of
 * auth truth (useAuth) is not re-derived here.
 *
 * @param {import('vue').Ref} profile - the authenticated user's profile ref
 */
export function useProfessorDashboardStats(profile) {
  // ---- state ----
  const dashboardStats = ref({
    totalCourses: 0,
    activeStudents: 0,
    // Quizzes set on the professor's courses (OPENBRAIN-73): counted here,
    // so the overview is right before the Quizzes section has been opened.
    totalQuizzes: 0,
    pendingAssessments: 0,
    avgCompletion: 0,
  });
  // Set when the numbers didn't load: a row of zeros would read as "you have
  // no courses" (OPENBRAIN-73).
  const dashboardStatsError = ref(null);

  // ---- fetch ----
  async function fetchDashboardStats() {
    dashboardStatsError.value = null;
    try {
      // Fetch courses count
      const coursesData = await supabaseRest(
        `courses?professor_id=eq.${profile.value?.id}&select=id`
      );
      dashboardStats.value.totalCourses = coursesData.length;

      if (coursesData.length === 0) {
        dashboardStats.value.activeStudents = 0;
        dashboardStats.value.totalQuizzes = 0;
        dashboardStats.value.avgCompletion = 0;
      }

      // Fetch active students (enrolled in professor's courses)
      if (coursesData.length > 0) {
        const courseIds = coursesData.map((c) => c.id).join(",");
        const enrollments = await supabaseRest(
          `course_enrollments?course_id=in.(${courseIds})&select=student_id`
        );
        const uniqueStudents = new Set(enrollments.map((e) => e.student_id));
        dashboardStats.value.activeStudents = uniqueStudents.size;

        // The quizzes on those courses, guarded like the completion below.
        try {
          const quizzes = await supabaseRest(
            `quizzes?course_id=in.(${courseIds})&select=id`
          );
          dashboardStats.value.totalQuizzes = quizzes.length;
        } catch (quizErr) {
          console.error("Error fetching quiz count:", quizErr);
        }

        // QW-2: average completion across all of the professor's courses.
        // One query over reading_progress, guarded so a failure here doesn't
        // wipe out the other stats.
        try {
          const progress = await supabaseRest(
            `reading_progress?course_id=in.(${courseIds})&select=is_completed`
          );
          const total = progress.length;
          const completed = progress.filter((p) => p.is_completed).length;
          dashboardStats.value.avgCompletion = total
            ? Math.round((completed / total) * 100)
            : 0;
        } catch (progressErr) {
          console.error("Error fetching avg completion:", progressErr);
        }
      }
    } catch (err) {
      console.error("Error fetching dashboard stats:", err);
      dashboardStatsError.value = couldntLoad("these numbers");
    }
  }

  return {
    // state
    dashboardStats,
    dashboardStatsError,
    // actions
    fetchDashboardStats,
  };
}
