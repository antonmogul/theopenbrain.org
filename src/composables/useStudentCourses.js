import { ref, computed } from "vue";
import { useAuth } from "./useAuth";
import { readStudentProgress } from "./useMyChapters";
import { authedRequest as supabaseRest } from "@/services/api/client";
import { couldntLoad } from "./withAsyncState";

export function useStudentCourses() {
  const courses = ref([]);
  const loading = ref(false);
  const error = ref(null);
  const { user } = useAuth();

  // Fetch enrolled courses with modules and progress
  let requestId = 0;
  async function fetchEnrolledCourses(progressRows) {
    const owner = user.value?.id;
    const request = ++requestId;
    const current = () => request === requestId && owner === user.value?.id;
    courses.value = [];
    error.value = null;
    loading.value = !!owner;
    if (!owner) return;
    try {
      const [enrollments, progressData] = await Promise.all([
        supabaseRest(
          `course_enrollments?student_id=eq.${owner}&select=id,enrolled_at,last_accessed_at,course:courses(id,title,description,course_code,semester,is_published,professor:profiles(full_name),modules:course_modules(order_index,module:modules(id,title,slug,order_index,status)))`
        ),
        progressRows ?? readStudentProgress(owner),
      ]);
      if (!current()) return;
      // The same chapter can be assigned in two courses. Match the
      // reader's (course_id, module_id) key instead of sharing completion.
      const progressMap = new Map();
      for (const row of progressData) {
        const key = `${row.course_id || ""}/${row.module_id}`;
        if (!progressMap.has(key)) progressMap.set(key, row);
      }

      // Merge progress data with courses
      // Unavailable embeds can be null under the reader's access policy.
      const enrichedCourses = enrollments
        .filter((row) => row.course)
        .map((enrollment) => {
          const course = enrollment.course;

          // Sort modules by order_index
          const modules = (course.modules || [])
            .filter((cm) => cm.module?.id && cm.module.slug)
            .map((cm) => {
              const progress = progressMap.get(
                `${course.id || ""}/${cm.module.id}`
              );
              return {
                ...cm.module,
                courseModuleOrder: cm.order_index,
                progress: progress ?? null,
                is_completed: !!progress?.is_completed,
              };
            })
            .sort((a, b) => a.courseModuleOrder - b.courseModuleOrder);

          // Calculate overall course progress
          const completedModules = modules.filter((m) => m.is_completed).length;
          const progressPercent =
            modules.length > 0
              ? Math.round((completedModules / modules.length) * 100)
              : 0;

          return {
            ...enrollment,
            course: {
              ...course,
              modules,
              progressPercent,
              completedModules,
              totalModules: modules.length,
            },
          };
        });

      courses.value = enrichedCourses;
    } catch (e) {
      if (!current()) return;
      console.error("useStudentCourses: Error fetching courses:", e);
      error.value = couldntLoad("your courses");
    } finally {
      if (request === requestId) loading.value = false;
    }
  }

  // Get the most recently accessed course/module for "Continue Reading"
  const continueReading = computed(() => {
    if (!courses.value.length) return null;

    let mostRecent = null;
    let mostRecentDate = null;
    let firstUnread = null;

    for (const enrollment of courses.value) {
      const course = enrollment.course;
      if (!course?.modules) continue;

      for (const module of course.modules) {
        if (module.is_completed) continue;
        firstUnread ??= {
          course,
          module,
          lastAccessedAt: null,
          scrollPosition: 0,
        };
        if (module.progress?.last_accessed_at) {
          const accessDate = new Date(module.progress.last_accessed_at);
          if (!mostRecentDate || accessDate > mostRecentDate) {
            mostRecentDate = accessDate;
            mostRecent = {
              course,
              module,
              lastAccessedAt: accessDate,
              scrollPosition: module.progress.scroll_position || 0,
            };
          }
        }
      }
    }

    return mostRecent || firstUnread;
  });

  // Update last accessed timestamp for enrollment
  async function updateLastAccessed(enrollmentId) {
    if (!enrollmentId) return;

    try {
      await supabaseRest(`course_enrollments?id=eq.${enrollmentId}`, {
        method: "PATCH",
        body: JSON.stringify({
          last_accessed_at: new Date().toISOString(),
        }),
      });
    } catch (e) {
      console.error("useStudentCourses: Error updating last accessed:", e);
    }
  }

  return {
    courses,
    loading,
    error,
    fetchEnrolledCourses,
    continueReading,
    updateLastAccessed,
  };
}
