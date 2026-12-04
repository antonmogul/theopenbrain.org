<script setup>
// Professor dashboard — reskinned to the unified token design (sub-project C).
// Adopts DashboardShell (accent=amber), shared SectionHeader/StatGrid/BaseCard/
// ListRow/StatusBadge/FormField/Button/BaseModal/EmptyState/LoadingState/ErrorState.
// All CRUD + fetch logic preserved. Not built yet, so not shown (OPENBRAIN-67):
// course type, welcome message, access codes, email invitations, and copying
// another professor's course. Uses shared API client.
import {
  ref,
  computed,
  watch,
  nextTick,
  onMounted,
  defineAsyncComponent,
} from "vue";
import { useAuth } from "@/composables/useAuth";
import { useRouter } from "vue-router";
import { useDashboardSection } from "@/composables/useDashboardSection";
import { useProfessorDashboardStats } from "@/composables/useProfessorDashboardStats";
import {
  courseDeleteWarning,
  useProfessorCourses,
} from "@/composables/useProfessorCourses";
import { useProfessorLibrary } from "@/composables/useProfessorLibrary";
import { useProfessorStudents } from "@/composables/useProfessorStudents";
import { useProfessorAssessments } from "@/composables/useProfessorAssessments";
import { useProfessorAnalytics } from "@/composables/useProfessorAnalytics";
import { useProfessorCollaboration } from "@/composables/useProfessorCollaboration";
import { countOf } from "@/utils/format";

// Shared library
import {
  DashboardShell,
  SectionHeader,
  BaseCard,
  StatCard,
  StatGrid,
  StatusBadge,
  EmptyState,
  LoadingState,
  ErrorState,
  BaseModal,
  ConfirmDialog,
  Button,
  SearchInput,
  SegmentedControl,
  FormField,
  ListRow,
  PreviewTag,
} from "@/components/dashboard/shared";

const router = useRouter();
const { user, profile, loading, profileLoading, isAuthenticated, signOut } =
  useAuth();

// Lectures (OPENBRAIN-65): the decks section the creator dashboard uses,
// showing a professor the decks they made. Async, so the slide layouts
// behind its thumbnails stay out of this page's chunk.
const DecksSection = defineAsyncComponent(
  () => import("@/components/dashboard/sections/DecksSection.vue")
);

// Navigation items for Professor role
const professorNavItems = [
  { id: "dashboard", label: "Dashboard", icon: "grid" },
  { id: "courses", label: "Courses", icon: "graduation" },
  { id: "library", label: "Chapters", icon: "folder" },
  { id: "lectures", label: "Lectures", icon: "slides" },
  { id: "students", label: "Students", icon: "users" },
  { id: "assessments", label: "Quizzes", icon: "clipboard" },
  { id: "analytics", label: "Analytics", icon: "chart" },
  { id: "collaboration", label: "Collaboration", icon: "share", soon: true },
];

// The current section, kept in the address bar as ?section= (OPENBRAIN-73):
// Back, Forward and a reload land where you were, as on the creator
// dashboard. The deck editor's "← Lectures" link comes back with
// ?section=lectures.
const activeSection = useDashboardSection(professorNavItems.map((i) => i.id));

// Course type options
// ============ DASHBOARD SECTION STATE ============
// State + fetch extracted to useProfessorDashboardStats (#12).
const { dashboardStats, dashboardStatsError, fetchDashboardStats } =
  useProfessorDashboardStats(profile);

// ============ COURSES SECTION STATE ============
// State + CRUD (incl. duplicateCourse, reused by Collaboration) extracted to
// useProfessorCourses (#12).
const {
  courses,
  coursesLoading,
  coursesError,
  courseNotice,
  courseDone,
  courseBusy,
  showCourseEditor,
  editingCourse,
  courseForm,
  fetchCourses,
  openCourseEditor,
  closeCourseEditor,
  saveCourse,
  deleteCourse,
  duplicateCourse,
} = useProfessorCourses(profile);

// The course waiting for a yes in the delete dialog (OPENBRAIN-73). The
// dialog says what goes with the course; deleteCourse() does it in one step.
const deletingCourse = ref(null);
async function confirmDeleteCourse() {
  const course = deletingCourse.value;
  if (!course || courseBusy.value) return;
  await deleteCourse(course);
  deletingCourse.value = null;
}

// ============ CONTENT LIBRARY STATE ============
// State + module fetch/selection extracted to useProfessorLibrary (#12).
// addModulesToCourse refreshes the courses list via the passed-in fetchCourses.
const {
  modules,
  modulesLoading,
  modulesError,
  selectedModules,
  libraryNotice,
  libraryDone,
  libraryBusy,
  expandedModuleId,
  moduleSections,
  fetchModules,
  toggleModuleExpand,
  toggleModuleSelection,
  addModulesToCourse,
} = useProfessorLibrary(fetchCourses);

// The course "Add to course" adds to: the first course until another is
// chosen, and again if the chosen one is deleted. (The button used to read
// the select out of `document`, which a template cannot reach, so it threw
// and added nothing: OPENBRAIN-73.)
const targetCourseId = ref(null);
watch(
  courses,
  (list) => {
    if (!list.some((c) => c.id === targetCourseId.value))
      targetCourseId.value = list[0]?.id ?? null;
  },
  { immediate: true }
);
function addSelectedToCourse() {
  const course = courses.value.find((c) => c.id === targetCourseId.value);
  return addModulesToCourse(course?.id, course?.title);
}

// ============ STUDENTS SECTION STATE ============
// State + fetch + filteredStudents extracted to useProfessorStudents (#12).
const {
  studentsLoading,
  studentsError,
  studentSearch,
  selectedCourseFilter,
  filteredStudents,
  fetchStudents,
} = useProfessorStudents(profile);
const showInviteModal = ref(false);
const inviteCourseId = ref(null);
const inviteCopied = ref(false);
// The enrolment link is the one way to invite today.
const inviteUrl = computed(() =>
  inviteCourseId.value
    ? `${window.location.origin}/enroll/${inviteCourseId.value}`
    : ""
);

// ============ ASSESSMENTS SECTION STATE ============
// State + CRUD extracted to useProfessorAssessments (#12). Takes `courses` so a
// new assessment defaults its course to the professor's first course.
const {
  assessments,
  assessmentsLoading,
  assessmentsError,
  assessmentNotice,
  assessmentDone,
  assessmentBusy,
  showAssessmentEditor,
  editingAssessment,
  assessmentForm,
  fetchAssessments,
  openAssessmentEditor,
  closeAssessmentEditor,
  saveAssessment,
  deleteAssessment,
} = useProfessorAssessments(profile, courses);

// A notice must be seen: it sits above the quiz form, which is a screen away
// from the Save button on a phone, so bring it into view (OPENBRAIN-74).
const assessmentNoticeEl = ref(null);
watch(assessmentNotice, async (text) => {
  if (!text) return;
  await nextTick();
  assessmentNoticeEl.value?.scrollIntoView?.({ block: "nearest" });
});

// The quiz waiting for a yes in the delete dialog (OPENBRAIN-73).
const deletingAssessment = ref(null);
// What goes with a quiz: its questions and every student's attempts.
function assessmentDeleteWarning(quiz) {
  const questions = Number(quiz?.questionCount) || 0;
  const attempts = Number(quiz?.attemptCount) || 0;
  const first = questions
    ? `Its ${countOf(questions, "question")} will be deleted`
    : "It has no questions yet";
  const second = attempts
    ? `Students have taken it ${countOf(attempts, "time")}: those attempts and their scores are deleted too.`
    : "No student has taken it.";
  return `${first}. ${second} This can't be undone.`;
}
async function confirmDeleteAssessment() {
  const quiz = deletingAssessment.value;
  if (!quiz || assessmentBusy.value) return;
  await deleteAssessment(quiz);
  deletingAssessment.value = null;
}

// ============ ANALYTICS SECTION STATE ============
// State + fetch extracted to useProfessorAnalytics (#12). Owns analyticsDateRange
// (watched below to refetch on range change).
const {
  analyticsLoading,
  analyticsError,
  analyticsDateRange,
  courseAnalytics,
  fetchAnalytics,
} = useProfessorAnalytics(profile);

// ============ COLLABORATION SECTION STATE ============
// State + fetch extracted to useProfessorCollaboration (#12). A preview: the
// list is read-only until sharing between professors is designed.
const {
  sharedCourses,
  sharedCoursesLoading,
  mySharedCourses,
  fetchSharedCourses,
} = useProfessorCollaboration(profile);

// ============ STUDENT INVITATIONS ============

function openInviteModal(courseId = null) {
  inviteCourseId.value = courseId || courses.value[0]?.id || null;
  inviteCopied.value = false;
  showInviteModal.value = true;
}

function closeInviteModal() {
  showInviteModal.value = false;
}

async function copyInviteUrl() {
  try {
    await navigator.clipboard.writeText(inviteUrl.value);
    inviteCopied.value = true;
  } catch {
    // No clipboard access (an insecure origin, a refused permission): the
    // link is in the field to select and copy by hand.
    inviteCopied.value = false;
  }
}

// ============ UTILITIES ============

// QW-3: render "—" instead of NaN/NaN% for non-finite percentages
// (e.g. avgScore when total_points is 0, or completionRate with no data).
function displayPct(v) {
  return Number.isFinite(v) ? `${v}%` : "—";
}

const displayName = computed(() => {
  return (
    profile.value?.full_name || user.value?.email?.split("@")[0] || "Professor"
  );
});

const dateRangeOptions = [
  { value: "7days", label: "7 days" },
  { value: "30days", label: "30 days" },
  { value: "90days", label: "90 days" },
];

const handleLogout = async () => {
  await signOut();
  router.push("/");
};

// SegmentedControl emits update:modelValue, not @change — refetch on range change.
watch(analyticsDateRange, () => {
  if (activeSection.value === "analytics") fetchAnalytics();
});

// Each section fetches what it shows when it opens: on a nav click, on Back
// and Forward, and for the section the address names on arrival.
function loadSection(section) {
  switch (section) {
    case "dashboard":
      fetchDashboardStats();
      break;
    case "courses":
      if (courses.value.length === 0) fetchCourses();
      break;
    case "library":
      if (modules.value.length === 0) fetchModules();
      break;
    case "students":
      fetchStudents();
      break;
    case "assessments":
      fetchAssessments();
      break;
    case "analytics":
      fetchAnalytics();
      break;
    case "collaboration":
      fetchSharedCourses();
      break;
  }
}
watch(activeSection, loadSection);

onMounted(async () => {
  fetchDashboardStats();
  // Every section leans on the courses list (filters, counts, the quizzes'
  // course), so it comes first; then the section the page opened on.
  await fetchCourses();
  if (activeSection.value !== "dashboard" && activeSection.value !== "courses")
    loadSection(activeSection.value);
});
</script>

<template>
  <!-- Loading -->
  <div v-if="loading || profileLoading" class="screen">
    <LoadingState message="Loading…" size="lg" />
  </div>

  <!-- Not authenticated -->
  <div v-else-if="!isAuthenticated" class="screen">
    <ErrorState
      title="Access denied"
      message="Sign in to open your dashboard."
      retry-label="Go home"
      @retry="router.push('/')"
    />
  </div>

  <!-- Authenticated dashboard -->
  <DashboardShell
    v-else
    :nav-items="professorNavItems"
    :active-section="activeSection"
    :display-name="displayName"
    :email="user?.email"
    role="Professor"
    accent="amber"
    :back-to="'/chapters'"
    back-label="Back to book"
    @update:active-section="(id) => (activeSection = id)"
  >
    <template #footer>
      <hr class="rail-rule" />
      <router-link to="/chapters" class="rail-back">← Back to book</router-link>
      <button type="button" class="rail-back" @click="handleLogout">
        Sign out
      </button>
    </template>

    <!-- DASHBOARD -->
    <section v-if="activeSection === 'dashboard'" class="section">
      <SectionHeader
        eyebrow="01 · Overview"
        title="Your teaching at a glance"
      />

      <!-- A failed load says so: zeros would read as "no courses yet"
           (OPENBRAIN-73). -->
      <ErrorState
        v-if="dashboardStatsError"
        :message="dashboardStatsError"
        data-testid="stats-error"
        @retry="fetchDashboardStats"
      />
      <StatGrid v-else :columns="4">
        <StatCard :value="dashboardStats.totalCourses" label="Active courses" />
        <StatCard
          :value="dashboardStats.activeStudents"
          label="Enrolled students"
        />
        <StatCard :value="dashboardStats.totalQuizzes" label="Quizzes" />
        <StatCard
          :value="dashboardStats.avgCompletion"
          suffix="%"
          label="Avg completion"
        />
      </StatGrid>

      <div>
        <h3 class="card-title">Quick actions</h3>
        <div class="card-grid mt-3">
          <BaseCard
            interactive
            padding="md"
            @click="
              activeSection = 'courses';
              openCourseEditor();
            "
          >
            <span class="qa-label">Create course</span>
          </BaseCard>
          <BaseCard
            interactive
            padding="md"
            @click="
              activeSection = 'students';
              openInviteModal();
            "
          >
            <span class="qa-label">Invite students</span>
          </BaseCard>
          <BaseCard interactive padding="md" @click="activeSection = 'library'">
            <span class="qa-label">Browse chapters</span>
          </BaseCard>
          <BaseCard
            interactive
            padding="md"
            @click="activeSection = 'analytics'"
          >
            <span class="qa-label">View analytics</span>
          </BaseCard>
        </div>
      </div>

      <div>
        <div class="card-head">
          <h3 class="card-title">Recent courses</h3>
          <Button variant="ghost" size="sm" @click="activeSection = 'courses'"
            >View all</Button
          >
        </div>
        <EmptyState
          v-if="courses.length === 0"
          title="No courses yet"
          message="Create your first course to get started."
        />
        <BaseCard v-else>
          <ListRow
            v-for="course in courses.slice(0, 3)"
            :key="course.id"
            :label="course.title"
            :hint="`${countOf(course.studentCount, 'student')} · ${countOf(course.moduleCount, 'chapter')}`"
          >
            <StatusBadge
              :status="course.is_published ? 'published' : 'draft'"
            />
          </ListRow>
        </BaseCard>
      </div>
    </section>

    <!-- COURSES -->
    <section v-else-if="activeSection === 'courses'" class="section">
      <SectionHeader eyebrow="02 · Courses" title="Courses you teach">
        <template #actions>
          <Button
            v-if="!showCourseEditor"
            variant="solid"
            size="sm"
            @click="openCourseEditor()"
            >New course</Button
          >
        </template>
      </SectionHeader>

      <!-- One plain line where a browser box used to be (OPENBRAIN-73). -->
      <p
        v-if="courseNotice"
        class="section-notice"
        role="alert"
        data-testid="course-notice"
      >
        {{ courseNotice }}
      </p>
      <p
        v-else-if="courseDone"
        class="section-notice is-done"
        role="status"
        data-testid="course-done"
      >
        {{ courseDone }}
      </p>

      <LoadingState v-if="coursesLoading" message="Loading courses…" />
      <ErrorState
        v-else-if="coursesError"
        :message="coursesError"
        @retry="fetchCourses"
      />

      <!-- Course Editor (inline panel) -->
      <BaseCard v-else-if="showCourseEditor" padding="lg">
        <div class="card-head">
          <h3 class="card-title">
            {{ editingCourse ? "Edit course" : "New course" }}
          </h3>
          <Button variant="ghost" size="sm" @click="closeCourseEditor"
            >← Back</Button
          >
        </div>
        <div class="form-stack">
          <FormField label="Course title">
            <input
              v-model="courseForm.title"
              type="text"
              placeholder="e.g., Introduction to Neuroscience"
            />
          </FormField>
          <div class="grid-2">
            <FormField label="Course code">
              <input
                v-model="courseForm.course_code"
                type="text"
                placeholder="e.g., NEURO101"
              />
            </FormField>
            <FormField label="Semester">
              <input
                v-model="courseForm.semester"
                type="text"
                placeholder="e.g., Spring 2025"
              />
            </FormField>
          </div>
          <FormField label="Description">
            <textarea
              v-model="courseForm.description"
              placeholder="Course description…"
              rows="3"
            ></textarea>
          </FormField>
          <label class="check-row">
            <input type="checkbox" v-model="courseForm.is_published" />
            <span>Publish the course (students can see and join it)</span>
          </label>
          <div class="form-actions">
            <Button variant="ghost" size="sm" @click="closeCourseEditor"
              >Cancel</Button
            >
            <Button
              variant="solid"
              size="sm"
              :loading="courseBusy"
              @click="saveCourse"
              >{{ editingCourse ? "Save changes" : "Create course" }}</Button
            >
          </div>
        </div>
      </BaseCard>

      <EmptyState
        v-else-if="courses.length === 0"
        title="No courses yet"
        message="Create your first course, then add chapters to it for your students."
        action-label="Create course"
        @action="openCourseEditor()"
      />

      <div v-else class="card-grid">
        <BaseCard v-for="course in courses" :key="course.id" padding="md">
          <div class="card-head">
            <div>
              <h3 class="card-title sm">{{ course.title }}</h3>
              <span class="muted-mono"
                >{{ course.course_code }} · {{ course.semester }}</span
              >
            </div>
            <StatusBadge
              :status="course.is_published ? 'published' : 'draft'"
            />
          </div>
          <p v-if="course.description" class="muted">
            {{ course.description }}
          </p>
          <div class="meta-row">
            <span>{{ countOf(course.studentCount, "student") }}</span>
            <span>{{ countOf(course.moduleCount, "chapter") }}</span>
          </div>
          <div class="btn-row">
            <Button
              variant="outline"
              size="sm"
              @click="openCourseEditor(course)"
              >Edit</Button
            >
            <Button
              variant="outline"
              size="sm"
              :disabled="courseBusy"
              @click="duplicateCourse(course)"
              >Duplicate</Button
            >
            <Button
              variant="outline"
              size="sm"
              @click="openInviteModal(course.id)"
              >Invite</Button
            >
            <Button
              variant="danger"
              size="sm"
              :aria-label="`Delete ${course.title}`"
              @click="deletingCourse = course"
              >Delete</Button
            >
          </div>
        </BaseCard>
      </div>

      <ConfirmDialog
        :model-value="!!deletingCourse"
        :title="`Delete “${deletingCourse?.title || 'this course'}”?`"
        confirm-label="Delete course"
        variant="danger"
        :loading="courseBusy"
        @confirm="confirmDeleteCourse"
        @cancel="deletingCourse = null"
      >
        {{ courseDeleteWarning(deletingCourse) }}
      </ConfirmDialog>
    </section>

    <!-- CONTENT LIBRARY -->
    <section v-else-if="activeSection === 'library'" class="section">
      <SectionHeader eyebrow="03 · Chapters" title="Chapters for your courses">
        <template #actions>
          <span class="muted-mono">{{
            countOf(modules.length, "chapter")
          }}</span>
        </template>
      </SectionHeader>

      <!-- Module selection bar -->
      <BaseCard v-if="courses.length > 0" padding="md">
        <div class="add-bar">
          <span class="muted-mono">{{ selectedModules.length }} selected</span>
          <select
            id="target-course"
            v-model="targetCourseId"
            class="bare-select"
            aria-label="Course to add the chapters to"
          >
            <option
              v-for="course in courses"
              :key="course.id"
              :value="course.id"
            >
              {{ course.title }}
            </option>
          </select>
          <Button
            variant="solid"
            size="sm"
            :disabled="selectedModules.length === 0"
            :loading="libraryBusy"
            @click="addSelectedToCourse"
          >
            Add to course
          </Button>
        </div>
      </BaseCard>

      <p
        v-if="libraryNotice"
        class="section-notice"
        role="alert"
        data-testid="library-notice"
      >
        {{ libraryNotice }}
      </p>
      <p
        v-else-if="libraryDone"
        class="section-notice is-done"
        role="status"
        data-testid="library-done"
      >
        {{ libraryDone }}
      </p>

      <LoadingState v-if="modulesLoading" message="Loading chapters…" />
      <ErrorState
        v-else-if="modulesError"
        :message="modulesError"
        @retry="fetchModules"
      />
      <EmptyState v-else-if="modules.length === 0" title="No chapters yet" />

      <div v-else class="stack">
        <BaseCard
          v-for="mod in modules"
          :key="mod.id"
          padding="none"
          :class="{ 'mod-expanded': expandedModuleId === mod.id }"
        >
          <div class="module-head" @click="toggleModuleExpand(mod.id)">
            <label class="mod-check" @click.stop>
              <input
                type="checkbox"
                :aria-label="`Select ${mod.title}`"
                :checked="selectedModules.includes(mod.id)"
                @change="toggleModuleSelection(mod.id)"
              />
            </label>
            <div class="module-info">
              <span class="eyebrow-mono">Chapter {{ mod.order_index }}</span>
              <h3 class="card-title sm">{{ mod.title }}</h3>
              <p v-if="mod.description" class="muted">{{ mod.description }}</p>
            </div>
            <svg
              class="chevron"
              :class="{ open: expandedModuleId === mod.id }"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
            >
              <polyline points="6 9 12 15 18 9"></polyline>
            </svg>
          </div>
          <div v-if="expandedModuleId === mod.id" class="module-sections">
            <ListRow
              v-for="section in moduleSections"
              :key="section.id"
              :label="section.title"
              :divider="false"
            />
          </div>
        </BaseCard>
      </div>
    </section>

    <!-- STUDENTS -->
    <section v-else-if="activeSection === 'students'" class="section">
      <SectionHeader eyebrow="04 · Students" title="Enrolled students">
        <template #actions>
          <Button variant="solid" size="sm" @click="openInviteModal()"
            >Invite students</Button
          >
        </template>
      </SectionHeader>

      <div class="filters-bar">
        <SearchInput
          v-model="studentSearch"
          placeholder="Search students…"
          class="search-grow"
        />
        <select
          v-model="selectedCourseFilter"
          class="bare-select"
          aria-label="Show students in"
          @change="fetchStudents"
        >
          <option value="all">All courses</option>
          <option v-for="course in courses" :key="course.id" :value="course.id">
            {{ course.title }}
          </option>
        </select>
      </div>

      <LoadingState v-if="studentsLoading" message="Loading students…" />
      <ErrorState
        v-else-if="studentsError"
        :message="studentsError"
        @retry="fetchStudents"
      />
      <EmptyState
        v-else-if="filteredStudents.length === 0"
        title="No students yet"
        message="Send students a course's enrolment link and they appear here."
        action-label="Invite students"
        @action="openInviteModal()"
      />

      <div v-else class="stack">
        <BaseCard
          v-for="student in filteredStudents"
          :key="student.id"
          padding="md"
        >
          <div class="student-row">
            <div class="student-avatar" aria-hidden="true">
              {{ (student.full_name || student.email || "?")[0].toUpperCase() }}
            </div>
            <div class="student-info">
              <h4 class="card-title sm">
                {{ student.full_name || "Unnamed student" }}
              </h4>
              <span class="muted-mono">{{ student.email }}</span>
              <div class="badge-wrap">
                <StatusBadge
                  v-for="enrollment in student.enrollments"
                  :key="enrollment.course_id"
                  variant="accent"
                >
                  {{ enrollment.course_title }}
                </StatusBadge>
              </div>
            </div>
            <div class="student-meta">
              <span v-if="student.student_year"
                >Year {{ student.student_year }}</span
              >
              <span v-if="student.student_major">{{
                student.student_major
              }}</span>
            </div>
          </div>
        </BaseCard>
      </div>

      <!-- Invite Modal -->
      <BaseModal v-model="showInviteModal" title="Invite students" size="lg">
        <div class="form-stack">
          <EmptyState
            v-if="courses.length === 0"
            title="No courses yet"
            message="Create a course first, then share its link with your students."
          />
          <template v-else>
            <FormField label="Course">
              <select v-model="inviteCourseId" @change="inviteCopied = false">
                <option
                  v-for="course in courses"
                  :key="course.id"
                  :value="course.id"
                >
                  {{ course.title }}
                </option>
              </select>
            </FormField>
            <FormField
              label="Enrolment link"
              hint="Send this link to your students. They sign in, then join the course."
            >
              <div class="generated-row">
                <input
                  type="text"
                  :value="inviteUrl"
                  readonly
                  class="boxed-input"
                  data-testid="invite-url"
                  @focus="$event.target.select()"
                />
                <Button variant="outline" size="sm" @click="copyInviteUrl">{{
                  inviteCopied ? "Copied" : "Copy"
                }}</Button>
              </div>
            </FormField>
            <p class="sr-only" role="status">
              {{ inviteCopied ? "Link copied" : "" }}
            </p>
          </template>
        </div>
        <template #footer>
          <Button variant="ghost" size="sm" @click="closeInviteModal"
            >Close</Button
          >
        </template>
      </BaseModal>
    </section>

    <!-- ASSESSMENTS -->
    <section v-else-if="activeSection === 'assessments'" class="section">
      <SectionHeader eyebrow="05 · Quizzes" title="Quizzes you set">
        <template #actions>
          <Button
            v-if="!showAssessmentEditor"
            variant="solid"
            size="sm"
            @click="openAssessmentEditor()"
            >New quiz</Button
          >
        </template>
      </SectionHeader>

      <p
        v-if="assessmentNotice"
        ref="assessmentNoticeEl"
        class="section-notice"
        role="alert"
        data-testid="assessment-notice"
      >
        {{ assessmentNotice }}
      </p>
      <p
        v-else-if="assessmentDone"
        class="section-notice is-done"
        role="status"
        data-testid="assessment-done"
      >
        {{ assessmentDone }}
      </p>

      <LoadingState v-if="assessmentsLoading" message="Loading quizzes…" />
      <ErrorState
        v-else-if="assessmentsError"
        :message="assessmentsError"
        @retry="fetchAssessments"
      />

      <!-- Assessment editor (inline panel) -->
      <BaseCard v-else-if="showAssessmentEditor" padding="lg">
        <div class="card-head">
          <h3 class="card-title">
            {{ editingAssessment ? "Edit quiz" : "New quiz" }}
          </h3>
          <Button variant="ghost" size="sm" @click="closeAssessmentEditor"
            >← Back</Button
          >
        </div>
        <div class="form-stack">
          <div class="grid-2">
            <FormField label="Quiz title">
              <input
                v-model="assessmentForm.title"
                type="text"
                placeholder="e.g., Chapter 1 Quiz"
              />
            </FormField>
            <FormField label="Course">
              <select v-model="assessmentForm.course_id">
                <option
                  v-for="course in courses"
                  :key="course.id"
                  :value="course.id"
                >
                  {{ course.title }}
                </option>
              </select>
            </FormField>
          </div>
          <FormField label="Description">
            <textarea
              v-model="assessmentForm.description"
              placeholder="What the quiz covers…"
              rows="2"
            ></textarea>
          </FormField>
          <div class="grid-2">
            <FormField label="Time limit (min)">
              <input
                v-model.number="assessmentForm.time_limit_minutes"
                type="number"
                min="1"
              />
            </FormField>
            <FormField label="Passing score (%)">
              <input
                v-model.number="assessmentForm.passing_score"
                type="number"
                min="0"
                max="100"
              />
            </FormField>
          </div>
          <!-- The database stores yes or no, not a number: the old "Max
               attempts" box saved 1 as "once" and anything else as "any
               number", without saying so (OPENBRAIN-73). -->
          <label class="check-row">
            <input
              v-model="assessmentForm.allow_multiple_attempts"
              type="checkbox"
              data-testid="quiz-allow-retakes"
            />
            <span
              >Students can take it more than once (otherwise their first score
              stands)</span
            >
          </label>
          <div class="form-actions">
            <Button variant="ghost" size="sm" @click="closeAssessmentEditor"
              >Cancel</Button
            >
            <Button
              variant="solid"
              size="sm"
              :loading="assessmentBusy"
              @click="saveAssessment"
              >{{ editingAssessment ? "Save changes" : "Create quiz" }}</Button
            >
          </div>
        </div>
      </BaseCard>

      <EmptyState
        v-else-if="assessments.length === 0"
        title="No quizzes yet"
        message="Write a quiz to check what your students have learnt."
        action-label="Create quiz"
        @action="openAssessmentEditor()"
      />

      <div v-else class="card-grid">
        <BaseCard
          v-for="assessment in assessments"
          :key="assessment.id"
          padding="md"
        >
          <div class="card-head">
            <div>
              <h3 class="card-title sm">{{ assessment.title }}</h3>
              <span class="muted-mono">{{ assessment.courses?.title }}</span>
            </div>
            <div class="btn-row">
              <Button
                variant="outline"
                size="sm"
                @click="openAssessmentEditor(assessment)"
                >Edit</Button
              >
              <Button
                variant="danger"
                size="sm"
                :aria-label="`Delete ${assessment.title}`"
                @click="deletingAssessment = assessment"
                >Delete</Button
              >
            </div>
          </div>
          <div class="meta-row">
            <span>{{ countOf(assessment.questionCount, "question") }}</span>
            <span>{{ assessment.time_limit_minutes }} min</span>
            <span>Pass: {{ displayPct(assessment.passing_score) }}</span>
          </div>
          <div class="mini-stats">
            <div class="mini-stat">
              <span class="mini-value">{{ assessment.attemptCount }}</span>
              <span class="mini-label">Attempts</span>
            </div>
            <div class="mini-stat">
              <span class="mini-value">{{
                displayPct(assessment.avgScore)
              }}</span>
              <span class="mini-label">Avg score</span>
            </div>
          </div>
        </BaseCard>
      </div>

      <ConfirmDialog
        :model-value="!!deletingAssessment"
        :title="`Delete “${deletingAssessment?.title || 'this quiz'}”?`"
        confirm-label="Delete quiz"
        variant="danger"
        :loading="assessmentBusy"
        @confirm="confirmDeleteAssessment"
        @cancel="deletingAssessment = null"
      >
        {{ assessmentDeleteWarning(deletingAssessment) }}
      </ConfirmDialog>
    </section>

    <!-- ANALYTICS -->
    <section v-else-if="activeSection === 'analytics'" class="section">
      <SectionHeader eyebrow="06 · Analytics" title="Course performance">
        <template #actions>
          <SegmentedControl
            v-model="analyticsDateRange"
            :options="dateRangeOptions"
            aria-label="Analytics date range"
          />
        </template>
      </SectionHeader>

      <LoadingState v-if="analyticsLoading" message="Loading analytics…" />
      <ErrorState
        v-else-if="analyticsError"
        :message="analyticsError"
        @retry="fetchAnalytics"
      />
      <EmptyState
        v-else-if="courseAnalytics.length === 0"
        title="Nothing to show yet"
        message="Figures appear here once students start reading."
      />

      <div v-else class="card-grid">
        <BaseCard
          v-for="analytics in courseAnalytics"
          :key="analytics.course_id"
          padding="md"
        >
          <h4 class="card-title sm">{{ analytics.title }}</h4>
          <div class="mini-stats">
            <div class="mini-stat">
              <span class="mini-value">{{ analytics.studentCount }}</span>
              <span class="mini-label">Students</span>
            </div>
            <div class="mini-stat">
              <span class="mini-value">{{
                displayPct(analytics.completionRate)
              }}</span>
              <span class="mini-label">Completion</span>
            </div>
            <div class="mini-stat">
              <span class="mini-value">{{ analytics.avgTimeSpent }}m</span>
              <span class="mini-label">Avg time</span>
            </div>
          </div>
        </BaseCard>
      </div>
    </section>

    <!-- COLLABORATION -->
    <DecksSection
      v-else-if="activeSection === 'lectures'"
      audience="professor"
    />

    <section v-else-if="activeSection === 'collaboration'" class="section">
      <SectionHeader
        eyebrow="07 · Collaboration"
        title="Shared courses"
        :preview="true"
      />

      <div>
        <h3 class="card-title">My shared courses</h3>
        <EmptyState
          v-if="mySharedCourses.length === 0"
          title="Nothing shared yet"
          message="Publish a course to make it visible to other professors."
        />
        <BaseCard v-else class="mt-3">
          <ListRow
            v-for="course in mySharedCourses"
            :key="course.id"
            :label="course.title"
          >
            <StatusBadge status="published">Shared</StatusBadge>
          </ListRow>
        </BaseCard>
      </div>

      <div>
        <h3 class="card-title">Available from other professors</h3>
        <LoadingState
          v-if="sharedCoursesLoading"
          message="Loading…"
          size="sm"
        />
        <EmptyState
          v-else-if="sharedCourses.length === 0"
          title="No shared courses yet"
          message="No shared courses available from other professors yet."
        />
        <BaseCard v-else class="mt-3">
          <ListRow
            v-for="course in sharedCourses"
            :key="course.id"
            :label="course.title"
            :hint="`by ${course.profiles?.full_name || 'Unknown'}${course.profiles?.institution ? ' · ' + course.profiles.institution : ''}`"
          >
            <PreviewTag variant="soon" />
          </ListRow>
        </BaseCard>
        <p v-if="sharedCourses.length" class="method-help mt-3">
          Copying another professor's course isn't available yet.
        </p>
      </div>
    </section>
  </DashboardShell>
</template>

<style scoped>
/* Full-screen states (loading / access denied) */
.screen {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgb(var(--color-bg));
}

/* Section layout helpers (mirror StudentDashboardView vocabulary) */
.section {
  display: flex;
  flex-direction: column;
  gap: 24px;
}
.card-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
  gap: 16px;
}
.stack {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.grid-2 {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}
.grid-3 {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 16px;
}
@media (max-width: 1100px) {
  .grid-2,
  .grid-3 {
    grid-template-columns: 1fr;
  }
}
.mt-3 {
  margin-top: 12px;
}

.card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}
.card-title {
  font-family: var(--font-body);
  font-size: 1.125rem;
  font-weight: 500;
  color: rgb(var(--color-ink));
  margin: 0;
}
.card-title.sm {
  font-size: 1rem;
  margin: 0 0 4px;
}

.muted {
  font-family: var(--font-body);
  font-size: 0.875rem;
  color: rgb(var(--color-mute));
  margin: 0 0 12px;
  line-height: 1.5;
}
.muted-mono {
  font-family: var(--font-mono);
  font-size: 0.75rem;
  color: rgb(var(--color-mute));
}
.eyebrow-mono {
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  text-transform: uppercase;
  letter-spacing: 0.1em;
  /* As in styles/dashboard-sections.css: the professor's amber alone is
     2:1 on white at this size (OPENBRAIN-74). */
  color: color-mix(
    in srgb,
    rgb(var(--color-accent)) 55%,
    rgb(var(--color-ink))
  );
}

.meta-row {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  font-family: var(--font-mono);
  font-size: 0.8125rem;
  color: rgb(var(--color-mute));
  margin-bottom: 16px;
}
.btn-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

/* A failed save or delete, or what was just done: one plain line where a
   browser box used to be (OPENBRAIN-73). The same rule as .section-notice in
   styles/dashboard-sections.css, which this page does not import whole
   because its layout classes share names with this page's own. */
.section-notice {
  margin: 0;
  padding: 10px 12px;
  border: 1px solid rgb(var(--color-warn) / 0.5);
  border-radius: var(--radius-control);
  background: rgb(var(--color-warn) / 0.08);
  color: rgb(var(--color-ink));
  font-family: var(--font-ui);
  font-size: var(--ui-size-13);
  line-height: 1.4;
}
.section-notice.is-done {
  border-color: rgb(var(--color-complete) / 0.5);
  background: rgb(var(--color-complete) / 0.08);
}

/* Rail footer (overrides default back-link to add Sign out) */
.rail-rule {
  border: 0;
  border-top: 1px solid rgb(var(--color-line));
  margin: 20px 0 12px;
  width: 100%;
}
.rail-back {
  display: block;
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: rgb(var(--color-ink));
  text-decoration: none;
  background: transparent;
  border: 0;
  cursor: pointer;
  text-align: left;
  padding: 4px 0;
}
.rail-back:hover {
  color: rgb(var(--color-accent));
}

/* Quick-action cards */
.qa-label {
  font-family: var(--font-body);
  font-size: 0.9375rem;
  font-weight: 500;
  color: rgb(var(--color-ink));
}

/* Forms */
.form-stack {
  display: flex;
  flex-direction: column;
  gap: 18px;
}
.form-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding-top: 16px;
  border-top: 1px solid rgb(var(--color-line));
}
.check-row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-family: var(--font-body);
  font-size: 0.875rem;
  color: rgb(var(--color-ink));
  cursor: pointer;
}
.check-row input[type="checkbox"] {
  accent-color: rgb(var(--color-accent));
}

/* Bare select (used outside FormField, e.g. filter/target-course bars) */
.bare-select {
  /* A select is as wide as its longest option: a long course title pushed
     the page sideways on a phone (OPENBRAIN-73). */
  max-width: 100%;
  min-width: 0;
  border: 1px solid rgb(var(--color-line));
  border-radius: var(--radius-control);
  background: transparent;
  padding: 9px 12px;
  font-family: var(--font-body);
  font-size: 0.875rem;
  color: rgb(var(--color-ink));
  outline: none;
  transition: border-color 0.12s ease;
}
.bare-select:focus {
  border-color: rgb(var(--color-ink));
}

/* Boxed input (readonly invite URL) */
.boxed-input {
  flex: 1;
  border: 1px solid rgb(var(--color-line));
  border-radius: var(--radius-control);
  background: transparent;
  padding: 9px 12px;
  font-family: var(--font-body);
  font-size: 0.875rem;
  color: rgb(var(--color-ink));
  outline: none;
}

/* Filters bar */
.filters-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
}
.search-grow {
  flex: 1 1 240px;
  min-width: 0;
}

/* Library: module add bar + cards */
.add-bar {
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
}
.module-head {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 20px;
  cursor: pointer;
}
.mod-check {
  display: flex;
  align-items: center;
}
.mod-check input[type="checkbox"] {
  accent-color: rgb(var(--color-accent));
  width: 16px;
  height: 16px;
}
.module-info {
  flex: 1;
  min-width: 0;
}
.module-info .muted {
  margin: 4px 0 0;
}
.chevron {
  color: rgb(var(--color-mute));
  flex: none;
  transition: transform 0.2s ease;
}
.chevron.open {
  transform: rotate(180deg);
}
.mod-expanded {
  border-color: rgb(var(--color-accent) / 0.4);
}
.module-sections {
  border-top: 1px solid rgb(var(--color-line));
  padding: 8px 20px;
}

/* Students */
.student-row {
  display: flex;
  align-items: center;
  gap: 16px;
}
.student-avatar {
  width: 48px;
  height: 48px;
  border-radius: 999px;
  flex: none;
  background: rgb(var(--color-accent));
  color: rgb(var(--color-paper));
  display: grid;
  place-items: center;
  font-family: var(--font-mono);
  font-size: 1.125rem;
  font-weight: 600;
}
.student-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.badge-wrap {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 4px;
}
.student-meta {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
  font-family: var(--font-mono);
  font-size: 0.75rem;
  color: rgb(var(--color-mute));
}

/* Invite modal */
.method-help {
  font-family: var(--font-body);
  font-size: 0.8125rem;
  color: rgb(var(--color-mute));
  margin: 0;
  line-height: 1.5;
}
.generated-row {
  display: flex;
  align-items: center;
  gap: 10px;
}
/* Mini stat rows (assessment / analytics cards) */
.mini-stats {
  display: flex;
  gap: 28px;
  margin-top: 8px;
}
.mini-stat {
  display: flex;
  flex-direction: column;
}
.mini-value {
  font-family: var(--font-body);
  font-size: 1.25rem;
  font-weight: 500;
  color: rgb(var(--color-ink));
  line-height: 1;
}
.mini-label {
  font-family: var(--font-mono);
  font-size: 0.625rem;
  text-transform: uppercase;
  letter-spacing: 0.1em;
  color: rgb(var(--color-mute));
  margin-top: 6px;
}
</style>
