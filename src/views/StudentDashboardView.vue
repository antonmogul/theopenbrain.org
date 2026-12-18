<script setup>
import { scorePercentage } from "@/utils/quizLabels";
import { publicAsset } from "@/helper/publicAsset.mjs";
import { coverForModule } from "@/helper/chapterCover";
import SavedPassages from "@/components/student/SavedPassages.vue";
import { apiRequest } from "@/services/api/client";
import { ref, computed, onScopeDispose, watch } from "vue";
import { useRouter } from "vue-router";
import { useAuth } from "@/composables/useAuth";
import { useStudentCourses } from "@/composables/useStudentCourses";
import { notify } from "@/composables/useNotice";
import {
  useMyChapters,
  readStudentProgress,
  resumeQuery,
} from "@/composables/useMyChapters";
import { useQuizzes } from "@/composables/useQuizzes";
import { useFlashcards } from "@/composables/useFlashcards";
import { useStudentStore } from "@/stores/student";
import { useHomeRoute } from "@/composables/useHomeRoute";
import { useDashboardSection } from "@/composables/useDashboardSection";
import { countOf, relativeShort as formatRelativeDate } from "@/utils/format";

// Shared library
import {
  DashboardShell,
  SectionHeader,
  ErrorState,
  DashboardNavIcon,
  FilterChips,
  BaseCard,
  ListRow,
  EmptyState,
  LoadingState,
  StatusBadge,
  Button,
} from "@/components/dashboard/shared";

// Domain components (functional — kept, only wrapped/restyled)
import ReaderSetup from "@/components/settings/ReaderSetup.vue";
import SettingsPanels from "@/components/settings/SettingsPanels.vue";
import CourseCard from "@/components/student/CourseCard.vue";
import StudyStats from "@/components/student/StudyStats.vue";
import ProgressCard from "@/components/student/ProgressCard.vue";
import TrendingHighlights from "@/components/chapter/TrendingHighlights.vue";
import QuizCard from "@/components/quiz/QuizCard.vue";
import FlashcardDeck from "@/components/flashcard/FlashcardDeck.vue";

const router = useRouter();
const { user, profile } = useAuth();
const pendingProfessor = ref(false);
watch(
  () => user.value?.id,
  async (id, old, cleanup) => {
    pendingProfessor.value = false;
    if (!id) return;
    let current = true;
    cleanup(() => (current = false));
    try {
      const rows = await apiRequest(
        "professor_requests?select=status&status=eq.pending&user_id=eq." +
          encodeURIComponent(id),
        { cache: "no-store" }
      );
      if (current) pendingProfessor.value = rows.length > 0;
    } catch {
      /* Pending status is optional while the migration is staged. */
    }
  },
  { immediate: true }
);
const studentStore = useStudentStore();
const homeRoute = useHomeRoute();

const {
  courses,
  loading: coursesLoading,
  error: coursesError,
  fetchEnrolledCourses,
  continueReading: courseContinueReading,
} = useStudentCourses();

// The chapters this student has opened, course or not (Stuart, 24 Sep: "my
// chapters", not "my courses"; OPENBRAIN-101).
const {
  chapters: myChapters,
  continueReading: chapterContinueReading,
  loading: chaptersLoading,
  error: chaptersError,
  fetchMyChapters,
} = useMyChapters();
const continueReading = computed(
  () => chapterContinueReading.value || courseContinueReading.value
);
const STATUS_LABEL = { done: "Finished", reading: "Reading", opened: "Opened" };
function chapterHint(c) {
  const when = c.lastAccessedAt ? formatRelativeDate(c.lastAccessedAt) : "";
  return [`${c.percent}% read`, when].filter(Boolean).join(" · ");
}
function openChapter(c) {
  router.push({ path: c.route, query: resumeQuery(c.courseId) });
}

const {
  availableQuizzes,
  recentAttempts,
  attemptsError,
  loading: quizzesLoading,
  error: quizzesError,
  fetchAvailableQuizzes,
  fetchRecentAttempts,
} = useQuizzes();
const {
  flashcardDecks,
  dueCardsCount,
  loading: flashcardsLoading,
  error: flashcardsError,
  fetchAvailableDecks,
} = useFlashcards();

// The current section, kept in the address bar as ?section= (OPENBRAIN-73):
// Back, Forward and a reload land where you were, as on the creator
// dashboard.
const activeSection = useDashboardSection([
  "dashboard",
  "chapters",
  "courses",
  "quizzes",
  "flashcards",
  "highlights",
  "notes",
  "progress",
  "settings",
]);
const chaptersBusy = computed(
  () => chaptersLoading.value || coursesLoading.value
);
const practiceBusy = computed(
  () => chaptersBusy.value || quizzesLoading.value || flashcardsLoading.value
);
const chapterFilter = ref("all");
const chapterById = computed(
  () =>
    new Map(
      [
        ...courses.value.flatMap((e) => e.course?.modules || []),
        ...myChapters.value.map((c) => c.module),
      ].map((module) => [module.id, module])
    )
);
function practiceCover(moduleId) {
  const chapter = chapterById.value.get(moduleId);
  return chapter ? publicAsset(coverForModule(chapter)) : "";
}
const chapterOptions = [
  { value: "all", label: "All chapters" },
  { value: "reading", label: "In progress" },
  { value: "done", label: "Finished" },
];
const visibleChapters = computed(() =>
  myChapters.value.filter(
    (c) =>
      chapterFilter.value === "all" ||
      (chapterFilter.value === "done") === (c.status === "done")
  )
);
const chapterRows = computed(() => {
  if (activeSection.value === "dashboard") return myChapters.value.slice(0, 4);
  return activeSection.value === "chapters"
    ? visibleChapters.value
    : myChapters.value;
});
const statsBusy = ref(true);
const statsError = ref(false);
let statsRequest = 0;
async function loadStats(progressRows) {
  const request = ++statsRequest;
  statsBusy.value = true;
  const success = await studentStore.fetchStudyStats(progressRows);
  if (request !== statsRequest) return;
  statsError.value = success === false;
  statsBusy.value = false;
}

const navItems = computed(() => [
  { id: "dashboard", label: "Dashboard", icon: "grid" },
  { id: "chapters", group: "Study", label: "My chapters", icon: "book" },
  ...(courses.value.length
    ? [{ id: "courses", label: "My courses", icon: "graduation" }]
    : []),
  { id: "quizzes", label: "Quizzes", icon: "quiz" },
  { id: "flashcards", label: "Flashcards", icon: "flashcard" },
  { id: "progress", label: "Progress", icon: "progress" },
  {
    id: "highlights",
    group: "Notebook",
    label: "My highlights",
    icon: "highlight",
  },
  { id: "notes", label: "My notes", icon: "notes" },
  { id: "settings", group: "Account", label: "Settings", icon: "settings" },
]);

const displayName = computed(
  () =>
    profile.value?.full_name || user.value?.email?.split("@")[0] || "Student"
);

let dashboardRequest = 0;
onScopeDispose(() => dashboardRequest++);
async function loadDashboard() {
  const request = ++dashboardRequest;
  const owner = user.value?.id;
  const current = () =>
    request === dashboardRequest && owner === user.value?.id;
  const progress = readStudentProgress(owner);
  // The practice lists need the student's chapter ids. Activity and
  // recent scores can load while we wait for the catalog and enrolments.
  await Promise.all([
    Promise.all([
      fetchEnrolledCourses(progress),
      fetchMyChapters(progress),
    ]).then(() => current() && loadQuizzesAndFlashcards()),
    loadStats(progress),
    fetchRecentAttempts(5),
  ]);
  if (!current() || !owner) return;
  // A list that didn't load looks the same as an empty one ("You haven't
  // opened a chapter yet"), so say that it failed and offer another go
  // (OPENBRAIN-73). The reasons are in the console.
  if (
    coursesError.value ||
    chaptersError.value ||
    quizzesError.value ||
    flashcardsError.value
  )
    notify(
      "Part of your dashboard didn't load, so some lists may look empty. Check your connection and try again.",
      { error: true, action: { label: "Try again", run: loadDashboard } }
    );
}
watch(
  () => user.value?.id,
  () => {
    chapterFilter.value = "all";
    loadDashboard();
  },
  { immediate: true }
);

// Quizzes and flashcards for the chapters the student reads, and their
// courses' chapters: they used to need a course enrolment.
async function loadQuizzesAndFlashcards() {
  const moduleIds = [
    ...new Set([
      ...myChapters.value.map((c) => c.module.id),
      ...courses.value
        .flatMap((enrollment) => enrollment.course?.modules || [])
        .map((module) => module.id)
        .filter(Boolean),
    ]),
  ];
  await Promise.all([
    fetchAvailableQuizzes(moduleIds),
    fetchAvailableDecks(moduleIds),
  ]);
}

function startQuiz(quizId) {
  router.push({ name: "quiz", params: { quizId } });
}
function startFlashcards(moduleId) {
  router.push({ name: "flashcards", params: { moduleId } });
}
function formatScore(attempt) {
  const percent = scorePercentage(attempt);
  return percent == null ? "—" : Math.round(percent) + "%";
}
</script>

<template>
  <DashboardShell
    :nav-items="navItems"
    :active-section="activeSection"
    :display-name="displayName"
    :email="user?.email"
    role="Student"
    accent="teal"
    :back-to="homeRoute"
    back-label="Back to book"
    @update:active-section="activeSection = $event"
  >
    <!-- DASHBOARD -->
    <section v-if="activeSection === 'dashboard'" class="section">
      <SectionHeader
        eyebrow="Student dashboard"
        :title="`Welcome back, ${displayName}`"
      >
        <template v-if="continueReading" #actions
          ><Button as="router-link" to="/chapters" variant="outline"
            >Browse chapters →</Button
          ></template
        >
      </SectionHeader>
      <p v-if="pendingProfessor" role="status">
        Professor request · Waiting for approval
      </p>
      <ReaderSetup
        v-if="user?.id"
        :key="user.id"
        :start="router?.currentRoute?.value?.query?.setup === '1'"
      />
      <LoadingState v-if="chaptersBusy" message="Finding your place…" />
      <ErrorState
        v-else-if="!continueReading && (chaptersError || coursesError)"
        title="Reading progress unavailable"
        message="We couldn’t find your last chapter."
        @retry="loadDashboard"
      />
      <ProgressCard v-else :continue-reading="continueReading" />

      <div
        v-if="
          practiceBusy ||
          flashcardDecks.length ||
          availableQuizzes.length ||
          quizzesError ||
          flashcardsError
        "
        class="grid-2"
      >
        <BaseCard>
          <div class="card-head">
            <h3 class="card-title">
              <DashboardNavIcon name="flashcard" />Flashcards
            </h3>
            <Button
              variant="ghost"
              size="sm"
              aria-label="View all flashcards"
              @click="activeSection = 'flashcards'"
              >View all →</Button
            >
          </div>
          <LoadingState
            v-if="practiceBusy"
            message="Loading decks…"
            size="sm"
          />
          <ErrorState
            v-else-if="flashcardsError"
            title="Decks unavailable"
            :message="flashcardsError"
            @retry="loadDashboard"
          />
          <p v-else-if="!flashcardDecks.length" class="muted">
            No decks for your chapters yet.
          </p>
          <template v-else>
            <div v-if="dueCardsCount > 0" class="due-banner">
              <strong>{{ countOf(dueCardsCount, "card") }}</strong> due for
              review
            </div>
            <ListRow
              v-for="deck in flashcardDecks.slice(0, 3)"
              :key="deck.module_id"
              :label="deck.module_title"
              :hint="countOf(deck.stats.totalCards, 'card')"
              interactive
              @click="startFlashcards(deck.module_id)"
            >
              <span class="go">Study →</span>
            </ListRow>
          </template>
        </BaseCard>
        <BaseCard>
          <div class="card-head">
            <h3 class="card-title"><DashboardNavIcon name="quiz" />Quizzes</h3>
            <Button
              variant="ghost"
              size="sm"
              aria-label="View all quizzes"
              @click="activeSection = 'quizzes'"
              >View all →</Button
            >
          </div>
          <LoadingState
            v-if="practiceBusy"
            message="Loading quizzes…"
            size="sm"
          />
          <ErrorState
            v-else-if="quizzesError"
            title="Quizzes unavailable"
            :message="quizzesError"
            @retry="loadDashboard"
          />
          <p v-else-if="!availableQuizzes.length" class="muted">
            No quizzes for your chapters yet.
          </p>
          <ListRow
            v-for="quiz in availableQuizzes.slice(0, 3)"
            v-else
            :key="quiz.id"
            :label="quiz.title"
            :hint="countOf(quiz.question_count, 'question')"
            interactive
            @click="startQuiz(quiz.id)"
          >
            <span class="go">Open →</span>
          </ListRow>
        </BaseCard>
      </div>
    </section>

    <!-- The same chapter list supports recent, full and progress views. -->
    <section
      v-if="['dashboard', 'chapters', 'progress'].includes(activeSection)"
      class="section"
    >
      <SectionHeader
        v-if="activeSection === 'progress'"
        eyebrow="Progress"
        title="How far you've read"
      />
      <SectionHeader
        v-if="activeSection === 'chapters'"
        eyebrow="Reading library"
        title="My chapters"
        subtitle="Most recent first. Pick up where you left off."
      >
        <template #actions
          ><Button variant="outline" as="router-link" to="/chapters"
            >Browse chapters →</Button
          ></template
        >
      </SectionHeader>
      <template v-if="activeSection !== 'chapters'">
        <LoadingState v-if="statsBusy" message="Loading study stats…" />
        <ErrorState
          v-else-if="statsError"
          title="Study stats unavailable"
          message="We couldn’t load your recent activity."
          @retry="loadStats"
        />
        <StudyStats
          v-else-if="
            activeSection === 'progress' ||
            myChapters.length ||
            courses.length ||
            studentStore.studyStats.highlightsMade ||
            studentStore.studyStats.notesTaken
          "
          :stats="studentStore.studyStats"
        />
      </template>
      <div v-if="activeSection !== 'dashboard' || myChapters.length">
        <div v-if="activeSection === 'dashboard'" class="card-head">
          <h3 class="card-title">My chapters</h3>
          <Button
            variant="ghost"
            size="sm"
            aria-label="View all chapters"
            @click="
              chapterFilter = 'all';
              activeSection = 'chapters';
            "
            >View all →</Button
          >
        </div>
        <h3 v-if="activeSection === 'progress'" class="card-title">
          Reading progress by chapter
        </h3>
        <LoadingState v-if="chaptersLoading" message="Loading chapters…" />
        <ErrorState
          v-else-if="chaptersError"
          title="Chapters unavailable"
          message="We couldn’t load your reading progress."
          @retry="loadDashboard"
        />
        <EmptyState
          v-else-if="!myChapters.length"
          title="No chapters yet"
          message="Open a chapter from the library and it appears here."
          action-label="Browse chapters"
          @action="router.push('/chapters')"
        />
        <template v-else>
          <FilterChips
            v-if="activeSection === 'chapters'"
            v-model="chapterFilter"
            :options="chapterOptions"
            class="chapter-filters"
          />
          <EmptyState
            v-if="activeSection === 'chapters' && !visibleChapters.length"
            title="No chapters in this view"
            action-label="Show all chapters"
            @action="chapterFilter = 'all'"
          />
          <BaseCard v-else class="reading-list">
            <ListRow
              v-for="c in chapterRows"
              :key="c.module.id"
              :label="`${c.module.order_index} · ${c.module.title}`"
              interactive
              @click="openChapter(c)"
            >
              <template #media
                ><img
                  class="thumb"
                  loading="lazy"
                  :src="publicAsset(coverForModule(c.module))"
                  alt=""
              /></template>
              <template #hint>
                {{ chapterHint(c) }}
                <span class="progress-bar" aria-hidden="true"
                  ><span :style="{ width: c.percent + '%' }"
                /></span>
              </template>
              <StatusBadge
                :variant="c.status === 'done' ? 'complete' : 'neutral'"
                >{{ STATUS_LABEL[c.status] }}</StatusBadge
              >
            </ListRow>
          </BaseCard>
        </template>
      </div>
      <div v-if="activeSection === 'dashboard'" class="grid-2">
        <div>
          <div class="card-head">
            <h3 class="card-title">Recent highlights</h3>
            <Button
              variant="ghost"
              size="sm"
              aria-label="View all highlights"
              @click="activeSection = 'highlights'"
              >View all →</Button
            >
          </div>
          <SavedPassages preview />
        </div>
        <TrendingHighlights :limit="5" />
      </div>
    </section>

    <!-- COURSES -->
    <section v-else-if="activeSection === 'courses'" class="section">
      <SectionHeader eyebrow="My courses" title="Your enrolled courses" />
      <LoadingState v-if="coursesLoading" message="Loading courses…" />
      <ErrorState
        v-else-if="coursesError"
        title="Courses unavailable"
        :message="coursesError"
        @retry="loadDashboard"
      />
      <EmptyState
        v-else-if="courses.length === 0"
        title="No courses yet"
        message="Ask your professor for the course's enrolment link."
        action-label="Browse the book"
        @action="router.push(homeRoute)"
      />
      <div v-else class="card-grid">
        <CourseCard
          v-for="enrollment in courses"
          :key="enrollment.id"
          :enrollment="enrollment"
        />
      </div>
    </section>

    <!-- QUIZZES -->
    <section v-else-if="activeSection === 'quizzes'" class="section">
      <SectionHeader eyebrow="Quizzes" title="Test your recall" />
      <LoadingState v-if="practiceBusy" message="Loading quizzes…" />
      <ErrorState
        v-else-if="
          quizzesError ||
          (!availableQuizzes.length && (coursesError || chaptersError))
        "
        title="Quizzes unavailable"
        message="We couldn’t load quizzes for your chapters."
        @retry="loadDashboard"
      />
      <EmptyState
        v-else-if="availableQuizzes.length === 0"
        title="No quizzes available"
        message="Open a chapter with a quiz to find it here."
      />
      <div v-else class="card-grid">
        <QuizCard
          v-for="quiz in availableQuizzes"
          :key="quiz.id"
          :quiz="quiz"
          :cover="practiceCover(quiz.module_id)"
          @start="startQuiz(quiz.id)"
        />
      </div>
    </section>

    <!-- FLASHCARDS -->
    <section v-else-if="activeSection === 'flashcards'" class="section">
      <SectionHeader eyebrow="Flashcards" title="Practise with flashcards" />
      <div
        v-if="!practiceBusy && flashcardDecks.length && dueCardsCount > 0"
        class="due-banner big"
      >
        You have <strong>{{ countOf(dueCardsCount, "card") }}</strong> due for
        review.
      </div>
      <LoadingState v-if="practiceBusy" message="Loading decks…" />
      <ErrorState
        v-else-if="
          flashcardsError ||
          (!flashcardDecks.length && (coursesError || chaptersError))
        "
        title="Decks unavailable"
        message="We couldn’t load decks for your chapters."
        @retry="loadDashboard"
      />
      <EmptyState
        v-else-if="flashcardDecks.length === 0"
        title="No flashcard decks available"
        message="Open a chapter with flashcards to find its deck here."
      />
      <div v-else class="card-grid">
        <FlashcardDeck
          v-for="deck in flashcardDecks"
          :key="deck.module_id"
          :module-id="deck.module_id"
          :module-title="deck.module_title"
          :stats="deck.stats"
          :cover="practiceCover(deck.module_id)"
          @start="startFlashcards(deck.module_id)"
        />
      </div>
    </section>

    <section
      v-else-if="activeSection === 'highlights' || activeSection === 'notes'"
      class="section"
    >
      <SectionHeader
        eyebrow="Notebook"
        :title="activeSection === 'notes' ? 'My notes' : 'My highlights'"
      />
      <SavedPassages :notes="activeSection === 'notes'" />
    </section>

    <!-- SETTINGS -->
    <section v-else-if="activeSection === 'settings'" class="section">
      <SectionHeader eyebrow="Settings" title="Your account & preferences" />
      <SettingsPanels class="student-settings" />
    </section>
    <section
      v-if="
        ['dashboard', 'quizzes'].includes(activeSection) &&
        (recentAttempts.length || attemptsError)
      "
      class="section"
    >
      <BaseCard>
        <h3 class="card-title">Recent quiz scores</h3>
        <ErrorState
          v-if="attemptsError"
          title="Scores unavailable"
          message="We couldn’t load your recent quiz scores."
          @retry="fetchRecentAttempts()"
        />
        <ListRow
          v-for="attempt in recentAttempts"
          :key="attempt.id"
          :label="attempt.quiz?.title || 'Quiz'"
          :hint="formatRelativeDate(attempt.completed_at)"
        >
          <StatusBadge
            :variant="
              attempt.passed == null
                ? 'neutral'
                : attempt.passed
                  ? 'complete'
                  : 'warn'
            "
          >
            {{ formatScore(attempt) }}
            <template v-if="attempt.passed != null"
              >· {{ attempt.passed ? "Passed" : "Below pass mark" }}</template
            >
          </StatusBadge>
        </ListRow>
      </BaseCard>
    </section>
  </DashboardShell>
</template>

<style scoped>
@import "@/styles/dashboard-layout.css";

.section + .section {
  margin-top: 1.5rem;
}
.student-settings {
  gap: 1.5rem;
  max-width: 48rem;
}
.student-settings :deep(> .section) {
  border: 1px solid rgb(var(--color-line));
  background: rgb(var(--color-paper));
  padding: clamp(1rem, 3vw, 2rem);
}
.student-settings :deep(> .rule),
.section :deep(.reader-setup:empty) {
  display: none;
}
.card-title {
  display: flex;
  align-items: center;
  gap: 0.625rem;
}
.card-grid {
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 24rem), 1fr));
  align-items: stretch;
}
.thumb {
  width: 3.5rem;
  height: 3.5rem;
  object-fit: cover;
  object-position: 50% 30%;
}
.reading-list {
  padding-block: 0.375rem;
}
.chapter-filters {
  margin-bottom: 1rem;
}
.progress-bar {
  display: block;
  max-width: 18rem;
  height: 5px;
  margin-top: 0.625rem;
  background: rgb(var(--color-line));
}
.progress-bar span {
  display: block;
  height: 100%;
  background: rgb(var(--color-accent));
}
.go {
  font-weight: 500;
  font-size: var(--ui-size-14);
}
@media (max-width: 480px) {
  .thumb {
    width: 2.5rem;
    height: 3rem;
  }
  .reading-list {
    padding-inline: 0.75rem;
  }
}
.due-banner {
  background: rgb(var(--color-warn) / 0.12);
  /* Amber on its own tint is 1.7:1; small accent text is mixed with ink. */
  color: color-mix(in srgb, rgb(var(--color-warn)) 55%, rgb(var(--color-ink)));
  padding: 8px 12px;
  border-radius: var(--radius-control);
  font-family: var(--font-body);
  font-size: 0.8125rem;
  margin-bottom: 12px;
}
.due-banner.big {
  margin: 0;
  font-size: 0.9375rem;
  padding: 14px 18px;
}
</style>
