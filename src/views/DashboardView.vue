<script setup>
import { publicAsset } from "@/helper/publicAsset.mjs";
import { ref, computed, watch, onMounted, defineAsyncComponent } from "vue";
import { useAuth } from "@/composables/useAuth";
import { useVersions } from "@/composables/useVersions";
import { notify } from "@/composables/useNotice";
import { useDashboardMedia } from "@/composables/useDashboardMedia";
import { useDashboardUsers } from "@/composables/useDashboardUsers";
import { useDashboardFeedback } from "@/composables/useDashboardFeedback";
import { useReviewNotes } from "@/composables/useReviewNotes";
import { useDashboardAnalytics } from "@/composables/useDashboardAnalytics";
import { useDashboardQuizzes } from "@/composables/useDashboardQuizzes";
import { useRouter, useRoute } from "vue-router";
import { authedRequest as supabaseRest } from "@/services/api/client";
import { readDashboardRows } from "@/composables/dashboardReadRows";
import { couldntLoad } from "@/composables/withAsyncState";
import {
  countOf,
  highlightQuote,
  relativeLong as formatDate,
} from "@/utils/format";
import { attemptPercent } from "@/utils/quizLabels";
import VersionsSection from "@/components/dashboard/sections/VersionsSection.vue";
import MediaSection from "@/components/dashboard/sections/MediaSection.vue";
import WidgetsSection from "@/components/dashboard/sections/WidgetsSection.vue";
import { coverForModule } from "@/helper/chapterCover";
import ProfessorInvites from "@/components/settings/ProfessorInvites.vue";
import CreatorReaders from "@/components/settings/CreatorReaders.vue";
import UsersSection from "@/components/dashboard/sections/UsersSection.vue";
import FeedbackSection from "@/components/dashboard/sections/FeedbackSection.vue";
import ReviewNotesPanel from "@/components/dashboard/sections/ReviewNotesPanel.vue";
import AnalyticsSection from "@/components/dashboard/sections/AnalyticsSection.vue";
import QuizzesSection from "@/components/dashboard/sections/QuizzesSection.vue";
import { isBetaHidden } from "@/constants/beta";

// Shared dashboard library (token-based)
import {
  DashboardShell,
  SearchInput,
  FilterChips,
  SectionHeader,
  BaseCard,
  StatCard,
  StatGrid,
  ListRow,
  StatusBadge,
  EmptyState,
  LoadingState,
  ErrorState,
  ConfirmDialog,
  Button,
} from "@/components/dashboard/shared";

// Import parsers and the four authoring steps only when starting a chapter.
const ChapterWizard = defineAsyncComponent(
  () => import("@/components/dashboard/chapters/ChapterWizard.vue")
);

// Decks (OPENBRAIN-129) loads on first open: its slide thumbnails bring the
// 16 deck layouts and deck.css, which the rest of the dashboard never needs.
const DecksSection = defineAsyncComponent(
  () => import("@/components/dashboard/sections/DecksSection.vue")
);

const router = useRouter();
const route = useRoute();
const { user, profile, loading, profileLoading, isAuthenticated } = useAuth();

// Dashboard home loading state
const dashboardLoading = ref(true);

// Navigation items for Creator role
const creatorNavItems = [
  { id: "dashboard", label: "Dashboard", icon: "grid" },
  {
    id: "chapters",
    group: "Book",
    label: "Chapters",
    icon: "book",
    sections: ["chapter-wizard"],
  },
  { id: "versions", label: "Versions", icon: "layers" },
  { id: "media", label: "Media", icon: "image" },
  { id: "widgets", label: "Widgets", icon: "widget" },
  { id: "quizzes", label: "Quizzes", icon: "quiz" },
  { id: "decks", label: "Decks", icon: "slides" },
  { id: "users", group: "Community", label: "Users", icon: "users" },
  { id: "analytics", label: "Analytics", icon: "chart" },
  { id: "feedback", label: "Feedback", icon: "notes" },
].filter((item) => !isBetaHidden(`dashboard.${item.id}`));

const activeSection = computed(() => {
  const id = route.query.section;
  const known = creatorNavItems.some(
    (item) => item.id === id || item.sections?.includes(id)
  );
  return known ? id : "dashboard";
});

// Filter/segmented-control option sets (shared components)
const mediaFilterOptions = [
  { value: "all", label: "All types" },
  { value: "lottie", label: "Lottie" },
  { value: "video", label: "Video" },
  { value: "image", label: "Image" },
  { value: "youtube", label: "YouTube" },
  { value: "gsap", label: "GSAP" },
  { value: "css", label: "CSS" },
  { value: "widget", label: "Widget" },
];
const analyticsRangeOptions = [
  { value: "7days", label: "7 days" },
  { value: "30days", label: "30 days" },
  { value: "90days", label: "90 days" },
];
const roleSelectOptions = [
  { value: "student", label: "Student" },
  { value: "professor", label: "Professor" },
  { value: "creator", label: "Creator" },
];

// ============ CHAPTERS SECTION STATE ============
const chapters = ref([]);
const chaptersLoading = ref(false);
const chaptersError = ref(null);
const chapterSearch = ref("");
const chapterStatus = ref("all");
const chapterFilters = computed(() => [
  { value: "all", label: "All", count: chapters.value.length },
  {
    value: "draft",
    label: "Drafts",
    count: dashboardStats.value.draftChapters,
  },
  {
    value: "published",
    label: "Published",
    count: dashboardStats.value.publishedChapters,
  },
]);
const visibleChapters = computed(() => {
  const term = chapterSearch.value.trim().toLowerCase();
  return chapters.value.filter(
    (ch) =>
      (chapterStatus.value === "all" ||
        (ch.status || "draft") === chapterStatus.value) &&
      (ch.title.toLowerCase().includes(term) || String(ch.order_index) === term)
  );
});
function clearChapterFilters() {
  chapterStatus.value = "all";
  chapterSearch.value = "";
}

// ============ VERSIONS SECTION ============
// State + CRUD extracted to useVersions composable (#10).
const {
  versions,
  versionsLoading,
  versionsError,
  showNewVersionModal,
  newVersionForm,
  fetchVersions,
  createVersion,
  updateVersionStatus,
  deleteVersion,
} = useVersions(profile);

// ============ MEDIA SECTION ============
const {
  mediaItems,
  mediaTotal,
  mediaLoading,
  mediaError,
  mediaNotice,
  mediaFilter,
  mediaSearch,
  selectedMedia,
  mediaUsage,
  filteredMedia,
  mediaByType,
  fetchMedia,
  selectMedia,
  deleteMedia,
  formatFileSize,
} = useDashboardMedia();

// ============ USERS SECTION ============
// State (incl. userRoleBreakdown) + CRUD extracted to useDashboardUsers (#10).
const {
  users,
  usersLoading,
  usersError,
  usersNotice,
  usersFilter,
  usersSearch,
  usersPage,
  usersTotalCount,
  selectedUser,
  userRoleBreakdown,
  usersTotalPages,
  fetchUsers,
  selectUser,
  updateUserRole,
} = useDashboardUsers();

// ============ ANALYTICS SECTION ============
// State + fetch extracted to useDashboardAnalytics (#10). The cross-section
// aggregates (dashboardStats, maxRoleCount) and fetchDashboardData orchestrator
// stay in the view as shell logic. userRoleBreakdown lives in useDashboardUsers.
// Only a loaded creator profile matching the current identity may read these
// datasets. An old creator profile can remain briefly during account changes.
const creatorIdentity = computed(() => user.value?.id || null);
const canReadCreatorData = computed(
  () =>
    !loading.value &&
    !profileLoading.value &&
    isAuthenticated.value &&
    !!creatorIdentity.value &&
    profile.value?.id === creatorIdentity.value &&
    profile.value?.role === "creator"
);
const {
  analyticsLoading,
  analyticsError,
  analyticsAccessDenied,
  analyticsDateRange,
  analyticsMetrics,
  analyticsChartData,
  contentPerformance,
  quizPerformance,
  trendingHighlights,
  fetchAnalytics,
} = useDashboardAnalytics(canReadCreatorData, creatorIdentity);

// Feedback is read-only and available only to verified creator profiles.
const {
  feedbackChapters,
  feedbackLoading,
  feedbackError,
  feedbackAccessDenied,
  feedbackChapter,
  feedbackKind,
  filteredFeedback,
  fetchFeedback,
} = useDashboardFeedback(canReadCreatorData, creatorIdentity);
// Reviewer notes (OPENBRAIN-203): Feedback → Review notes, ?view=review.
const {
  reviewLoading,
  reviewError,
  reviewMissingTable,
  reviewAccessDenied,
  reviewFilters,
  reviewChapters,
  reviewGroups,
  reviewFilteredCount,
  reviewOpenCount,
  reviewSavingIds,
  reviewSaveErrors,
  fetchReviewNotes,
  saveReviewNote,
} = useReviewNotes(canReadCreatorData, creatorIdentity);
const feedbackView = computed(() =>
  route.query.view === "review" ? "review" : "messages"
);
function onFeedbackView(view) {
  const query = { ...route.query };
  if (view === "review") query.view = "review";
  else delete query.view;
  router.push({ query });
}
watch(feedbackView, (view) => {
  if (activeSection.value === "feedback" && view === "review")
    fetchReviewNotes();
});
watch([canReadCreatorData, creatorIdentity], ([allowed]) => {
  if (!allowed) return;
  if (activeSection.value === "feedback") {
    fetchFeedback();
    if (feedbackView.value === "review") fetchReviewNotes();
  }
  if (activeSection.value === "analytics") fetchAnalytics();
  if (activeSection.value === "dashboard") fetchDashboardData();
});

// ============ QUIZZES SECTION ============
// State (quiz + question editors) + CRUD extracted to useDashboardQuizzes (#10).
const {
  quizzes,
  quizzesLoading,
  quizSaving,
  questionSaving,
  quizzesError,
  quizNotice,
  showQuizEditor,
  editingQuiz,
  quizForm,
  showQuestionEditor,
  editingQuestion,
  questionForm,
  fetchQuizzes,
  openQuizEditor,
  closeQuizEditor,
  saveQuiz,
  deleteQuiz,
  openQuestionEditor,
  closeQuestionEditor,
  saveQuestion,
  deleteQuestion,
} = useDashboardQuizzes(profile);

// Page each table once, keeping the chapter cards and overview in sync.
// No per-chapter fan-out or long lists of section IDs in the URL.
let chapterRequest = 0;
async function fetchAllChapters() {
  const request = ++chapterRequest;
  const isCurrent = () => request === chapterRequest;
  chaptersLoading.value = true;
  chaptersError.value = null;
  try {
    const [modules, sections, paragraphs] = await Promise.all([
      readDashboardRows(
        "modules?select=id,title,slug,order_index,status,updated_at,ramp,cover_image_url,cover&order=order_index.asc,id.asc",
        isCurrent
      ),
      readDashboardRows("sections?select=id,module_id&order=id.asc", isCurrent),
      readDashboardRows(
        "paragraphs?select=id,section_id,content_text&order=id.asc",
        isCurrent
      ),
    ]);
    if (!isCurrent()) return;
    const stats = new Map(
      modules.map((chapter) => [
        chapter.id,
        { sectionCount: 0, paragraphCount: 0, wordCount: 0 },
      ])
    );
    const bySection = new Map();
    for (const section of sections) {
      const chapter = stats.get(section.module_id);
      if (!chapter) continue;
      chapter.sectionCount++;
      bySection.set(section.id, chapter);
    }
    for (const paragraph of paragraphs) {
      const chapter = bySection.get(paragraph.section_id);
      if (!chapter) continue;
      chapter.paragraphCount++;
      chapter.wordCount += paragraph.content_text?.match(/\S+/g)?.length || 0;
    }
    chapters.value = modules.map((mod) => ({
      ...mod,
      ...stats.get(mod.id),
      readingTime: Math.ceil(stats.get(mod.id).wordCount / 200),
    }));
  } catch (err) {
    if (!isCurrent()) return;
    console.error("Error fetching chapters:", err);
    chaptersError.value = couldntLoad("the chapters");
  } finally {
    if (isCurrent()) chaptersLoading.value = false;
  }
}

// ============ PUBLISH / UNPUBLISH (asks first) ============
const pendingStatusChange = ref(null); // { chapter, to }
const statusChanging = ref(false);

function readerPath(chapter) {
  return `/chapter/${chapter.order_index}/${chapter.slug}`;
}

function askStatusChange(chapter) {
  pendingStatusChange.value = {
    chapter,
    to: chapter.status === "published" ? "draft" : "published",
  };
}

async function confirmStatusChange() {
  const change = pendingStatusChange.value;
  if (!change) return;
  statusChanging.value = true;
  try {
    await supabaseRest(`modules?id=eq.${change.chapter.id}`, {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({
        status: change.to,
        updated_at: new Date().toISOString(),
      }),
    });
    await fetchAllChapters();
    notify(
      change.to === "published"
        ? `Published ${change.chapter.title}. Readers can see it now.`
        : `${change.chapter.title} is a draft again. Only creators can see it.`
    );
  } catch (err) {
    console.error("Error changing chapter status:", err);
    notify(`${change.chapter.title} wasn't changed. Try again.`, {
      error: true,
    });
  } finally {
    statusChanging.value = false;
    pendingStatusChange.value = null;
  }
}

// ============ UTILITIES ============

// User display name
const displayName = computed(() => {
  return profile.value?.full_name || user.value?.email?.split("@")[0] || "User";
});

// Let the router finish any draft check before changing the displayed
// section. Rail clicks, deep links and Back/Forward follow the same path.
const setActiveSection = (section) => {
  const query = { ...route.query };
  if (section === "dashboard") delete query.section;
  else query.section = section;
  if (section !== "feedback") delete query.view;
  return router.push({ query });
};
async function startQuiz() {
  const failure = await setActiveSection("quizzes");
  if (!failure) openQuizEditor();
}

// Shared-control change handlers (FilterChips/SegmentedControl emit
// update:modelValue, not native @change — these wrap the old inline handlers).
function onMediaUploaded() {
  mediaSearch.value = "";
  onMediaFilter("all");
}
function onMediaFilter(value) {
  mediaFilter.value = value;
  fetchMedia();
}
function onUsersFilter(value) {
  usersFilter.value = value;
  usersPage.value = 1;
  fetchUsers();
}
function onAnalyticsRange(value) {
  analyticsDateRange.value = value;
  fetchAnalytics();
}
function onUsersSearch(value) {
  usersSearch.value = value;
  usersPage.value = 1;
  fetchUsers();
}
function goToUsersPage(page) {
  if (page < 1 || page > usersTotalPages.value) return;
  usersPage.value = page;
  fetchUsers();
}

function loadSection(newSection, previousSection) {
  switch (newSection) {
    case "dashboard":
      // Opened on another section first (?section=, /editor), so the
      // overview's data was never fetched.
      if (dashboardLoading.value) fetchDashboardData();
      else if (previousSection === "media" || mediaTotal.value == null)
        fetchMedia({ totalsOnly: true });
      break;
    case "chapters":
      if (chapters.value.length === 0) fetchAllChapters();
      break;
    case "versions":
      if (versions.value.length === 0) fetchVersions();
      break;
    case "media":
      if (mediaItems.value.length === 0 || mediaError.value) fetchMedia();
      break;
    case "users":
      if (users.value.length === 0) fetchUsers();
      break;
    case "analytics":
      fetchAnalytics(); // Always refresh analytics
      break;
    case "feedback":
      fetchFeedback();
      if (feedbackView.value === "review") fetchReviewNotes();
      break;
    case "quizzes":
      if (quizzes.value.length === 0) fetchQuizzes();
      // The quiz form's chapter picker.
      if (chapters.value.length === 0) fetchAllChapters();
      break;
  }
}
watch(activeSection, (section, previous) => {
  window.scrollTo({ top: 0 });
  loadSection(section, previous);
});

// Dashboard stats computed from fetched data
const dashboardStats = computed(() => ({
  chapters: chapters.value.length,
  totalSections: chapters.value.reduce((s, c) => s + (c.sectionCount || 0), 0),
  totalParagraphs: chapters.value.reduce(
    (s, c) => s + (c.paragraphCount || 0),
    0
  ),
  totalWords: chapters.value.reduce((s, c) => s + (c.wordCount || 0), 0),
  totalUsers: Object.values(userRoleBreakdown.value).reduce(
    (sum, count) => sum + count,
    0
  ),
  totalQuizzes: quizzes.value.length,
  totalMedia: mediaTotal.value ?? "—",
  publishedChapters: chapters.value.filter((c) => c.status === "published")
    .length,
  draftChapters: chapters.value.filter((c) => !c.status || c.status === "draft")
    .length,
  avgReadingTime: chapters.value.length
    ? Math.round(
        chapters.value.reduce((s, c) => s + (c.readingTime || 0), 0) /
          chapters.value.length
      )
    : 0,
}));

// Sorted chapters for dashboard display
const recentChapters = computed(() => {
  return [...chapters.value]
    .sort((a, b) => {
      const dateA = a.updated_at ? new Date(a.updated_at) : 0;
      const dateB = b.updated_at ? new Date(b.updated_at) : 0;
      return dateB - dateA;
    })
    .slice(0, 4);
});

const roleRows = computed(() => [
  { label: "Creators", count: userRoleBreakdown.value.creators },
  { label: "Professors", count: userRoleBreakdown.value.professors },
  { label: "Students", count: userRoleBreakdown.value.students },
]);
const overviewError = computed(
  () =>
    chaptersError.value ||
    quizzesError.value ||
    mediaError.value ||
    usersError.value ||
    (analyticsError.value && "We couldn’t load trending highlights.")
);
// Max role count for bar chart scaling
const maxRoleCount = computed(() => {
  const b = userRoleBreakdown.value;
  return Math.max(b.creators, b.professors, b.students, 1);
});

let dashboardRequest = 0;
async function fetchDashboardData() {
  if (!canReadCreatorData.value) return;
  const request = ++dashboardRequest;
  dashboardLoading.value = true;
  await Promise.allSettled([
    fetchAllChapters(),
    fetchUsers({ totalsOnly: true }),
    fetchQuizzes(),
    fetchMedia({ totalsOnly: true }),
    fetchAnalytics({ highlightsOnly: true }),
  ]);
  if (request === dashboardRequest) dashboardLoading.value = false;
}

onMounted(() => loadSection(activeSection.value));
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
    :nav-items="creatorNavItems"
    :active-section="activeSection"
    :display-name="displayName"
    :email="user?.email"
    role="Creator"
    accent="magenta"
    :back-to="'/chapters'"
    back-label="Read book"
    @update:active-section="setActiveSection"
  >
    <!-- DASHBOARD -->
    <section v-if="activeSection === 'dashboard'" class="section">
      <div class="creator-intro">
        <div>
          <SectionHeader eyebrow="The Open Brain" title="Creator console" />
          <div class="btn-row">
            <Button @click="setActiveSection('chapter-wizard')"
              >+ New chapter</Button
            >
            <Button variant="outline" @click="startQuiz">+ New quiz</Button>
          </div>
        </div>
        <div aria-hidden="true" class="creator-art">
          <img
            :src="
              publicAsset(
                '/publicAssets/images/covers/foundations-hero/head/poster.webp'
              )
            "
            alt=""
          />
        </div>
      </div>

      <LoadingState v-if="dashboardLoading" message="Loading dashboard data…" />
      <template v-else>
        <div v-if="overviewError" class="overview-error" role="alert">
          Some figures are unavailable. {{ overviewError }}
          <Button variant="outline" size="sm" @click="fetchDashboardData"
            >Try again</Button
          >
        </div>
        <StatGrid :columns="4">
          <StatCard
            icon="book"
            :value="chaptersError ? '—' : dashboardStats.chapters"
            label="Chapters"
            @click="setActiveSection('chapters')"
          />
          <StatCard
            icon="image"
            :value="
              mediaError || mediaLoading ? '—' : dashboardStats.totalMedia
            "
            label="Media assets"
            @click="setActiveSection('media')"
          />
          <StatCard
            icon="quiz"
            :value="quizzesError ? '—' : dashboardStats.totalQuizzes"
            label="Quizzes"
            @click="setActiveSection('quizzes')"
          />
          <StatCard
            icon="users"
            :value="usersError ? '—' : dashboardStats.totalUsers"
            label="Users"
            @click="setActiveSection('users')"
          />
        </StatGrid>
        <div class="overview-split">
          <div>
            <div class="card-head">
              <h3 class="card-title">Recent chapters</h3>
              <Button
                variant="ghost"
                size="sm"
                @click="
                  clearChapterFilters();
                  setActiveSection('chapters');
                "
                >View all →</Button
              >
            </div>
            <ErrorState
              v-if="chaptersError"
              title="Chapters unavailable"
              :message="chaptersError"
              @retry="fetchAllChapters"
            />
            <EmptyState
              v-else-if="!recentChapters.length"
              title="No chapters yet"
              message="Create a chapter above to start writing."
            />
            <BaseCard v-else padding="none">
              <router-link
                v-for="ch in recentChapters"
                :key="ch.id"
                :to="`/dashboard/chapters/${ch.slug}`"
                class="chapter-link"
              >
                <img :src="publicAsset(coverForModule(ch))" alt="" />
                <span
                  ><span class="chapter-link-title">{{ ch.title }}</span>
                  <span class="chapter-hint"
                    >Ch. {{ ch.order_index }} ·
                    {{ countOf(ch.sectionCount, "section") }} ·
                    {{ ch.readingTime }} min read</span
                  >
                </span>
                <StatusBadge :status="ch.status || 'draft'" dot />
                <span class="edit-label">Edit →</span>
              </router-link>
            </BaseCard>
          </div>
          <div>
            <div class="card-head">
              <h3 class="card-title">Users by role</h3>
              <Button
                variant="ghost"
                size="sm"
                @click="setActiveSection('users')"
                >Manage users →</Button
              >
            </div>
            <BaseCard>
              <ErrorState
                v-if="usersError"
                title="Users unavailable"
                :message="usersError"
                @retry="fetchUsers({ totalsOnly: true })"
              />
              <div v-else class="role-bars">
                <div
                  v-for="row in roleRows"
                  :key="row.label"
                  class="role-bar-row"
                >
                  <span class="role-bar-label">{{ row.label }}</span>
                  <div class="role-bar-track">
                    <div
                      class="role-bar-fill"
                      :style="{ width: (row.count / maxRoleCount) * 100 + '%' }"
                    ></div>
                  </div>
                  <span class="role-bar-count">{{ row.count }}</span>
                </div>
              </div>
            </BaseCard>
          </div>
        </div>
        <!-- D. Quiz performance -->
        <div>
          <div class="card-head">
            <h3 id="quiz-performance-title" class="card-title">
              Quiz performance
            </h3>
            <Button
              v-if="!isBetaHidden('dashboard.analytics')"
              variant="ghost"
              size="sm"
              @click="setActiveSection('analytics')"
              >View analytics →</Button
            >
          </div>
          <ErrorState
            v-if="quizzesError"
            title="Quizzes unavailable"
            :message="quizzesError"
            @retry="fetchQuizzes"
          />
          <EmptyState
            v-else-if="quizzes.length === 0"
            title="No quizzes created yet"
          />
          <BaseCard v-else padding="none" class="mt-3">
            <!-- Keep an accessible table on wide screens and labelled rows
                 on phones so scores never sit off screen. -->
            <div class="quiz-results">
              <div v-for="q in quizzes" :key="q.id">
                <h4>{{ q.title }}</h4>
                <dl>
                  <div>
                    <dt>Questions</dt>
                    <dd>{{ q.questionCount }}</dd>
                  </div>
                  <div>
                    <dt>Attempts</dt>
                    <dd>{{ q.attemptCount }}</dd>
                  </div>
                  <div>
                    <dt>Avg score</dt>
                    <dd>{{ attemptPercent(q.avgScore, q.attemptCount) }}</dd>
                  </div>
                  <div>
                    <dt>Pass rate</dt>
                    <dd>{{ attemptPercent(q.passRate, q.attemptCount) }}</dd>
                  </div>
                </dl>
              </div>
            </div>
            <div
              class="data-tbl-scroll"
              role="region"
              aria-labelledby="quiz-performance-title"
              tabindex="0"
            >
              <table class="data-tbl">
                <thead>
                  <tr>
                    <th>Quiz name</th>
                    <th>Questions</th>
                    <th>Attempts</th>
                    <th>Avg score</th>
                    <th>Pass rate</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="q in quizzes" :key="q.id">
                    <td class="cell-strong">{{ q.title }}</td>
                    <td>{{ q.questionCount }}</td>
                    <td>{{ q.attemptCount }}</td>
                    <td>{{ attemptPercent(q.avgScore, q.attemptCount) }}</td>
                    <td>{{ attemptPercent(q.passRate, q.attemptCount) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </BaseCard>
        </div>

        <!-- E. Content stats + trending highlights -->
        <div class="grid-2">
          <BaseCard>
            <h3 class="card-title">Content stats</h3>
            <p class="muted" v-if="chaptersError">
              Chapter figures unavailable
            </p>
            <div v-else class="mini-stats wrap mt-3">
              <div class="mini-stat">
                <span class="mini-value">{{
                  dashboardStats.totalWords.toLocaleString()
                }}</span
                ><span class="mini-label">Words</span>
              </div>
              <div class="mini-stat">
                <span class="mini-value">{{
                  dashboardStats.totalSections
                }}</span>
                <span class="mini-label">Total sections</span>
              </div>
              <div class="mini-stat">
                <span class="mini-value">{{
                  dashboardStats.totalParagraphs
                }}</span>
                <span class="mini-label">Total paragraphs</span>
              </div>
              <div class="mini-stat">
                <span class="mini-value"
                  >{{ dashboardStats.avgReadingTime }} min</span
                >
                <span class="mini-label">Avg reading time</span>
              </div>
              <div class="mini-stat">
                <span class="mini-value"
                  >{{ dashboardStats.publishedChapters }} /
                  {{ dashboardStats.draftChapters }}</span
                >
                <span class="mini-label">Published / draft</span>
              </div>
            </div>
          </BaseCard>

          <BaseCard>
            <h3 class="card-title">Trending highlights</h3>
            <p class="muted" v-if="analyticsError || analyticsAccessDenied">
              Highlights unavailable
            </p>
            <EmptyState
              v-else-if="trendingHighlights.length === 0"
              title="No highlights yet"
            />
            <div v-else class="mt-3">
              <ListRow
                v-for="(h, i) in trendingHighlights.slice(0, 5)"
                :key="i"
                :label="highlightQuote(h)"
              >
                <StatusBadge variant="accent">{{
                  h.highlight_count || h.count || 0
                }}</StatusBadge>
              </ListRow>
            </div>
          </BaseCard>
        </div>
      </template>
    </section>

    <!-- CHAPTERS -->
    <section v-else-if="activeSection === 'chapters'" class="section">
      <SectionHeader eyebrow="Book" title="Chapters">
        <template #actions>
          <Button
            variant="solid"
            size="sm"
            @click="setActiveSection('chapter-wizard')"
            >New chapter</Button
          >
        </template>
      </SectionHeader>

      <LoadingState v-if="chaptersLoading" message="Loading chapters…" />
      <ErrorState
        v-else-if="chaptersError"
        :message="chaptersError"
        @retry="fetchAllChapters"
      />

      <div v-else class="stack">
        <div v-if="chapters.length" class="filters-bar">
          <FilterChips
            v-model="chapterStatus"
            :options="chapterFilters"
            show-counts
          />
          <SearchInput
            v-model="chapterSearch"
            class="search-grow"
            placeholder="Search by title or chapter number"
            :debounce="100"
          />
        </div>
        <EmptyState
          v-if="chapters.length && !visibleChapters.length"
          title="No matching chapters"
          message="Try another title or publication status."
          action-label="Clear filters"
          @action="clearChapterFilters"
        />
        <!-- One card per chapter: stats and actions. Editing happens on the
             chapter's own page (OPENBRAIN-60), not in an inline expand. -->
        <div class="chapter-grid">
          <BaseCard
            v-for="chapter in visibleChapters"
            :key="chapter.id"
            padding="none"
            class="chapter-card"
          >
            <div
              class="chapter-card-cover"
              :data-chapter="chapter.ramp || null"
            >
              <img
                :src="publicAsset(coverForModule(chapter))"
                alt=""
                loading="lazy"
              />
              <span class="chapter-card-n">{{ chapter.order_index }}</span>
            </div>
            <div class="chapter-card-body">
              <div class="chapter-card-top">
                <StatusBadge :status="chapter.status || 'draft'" />
                <span class="muted-mono"
                  >Edited {{ formatDate(chapter.updated_at) }}</span
                >
              </div>
              <h3 class="card-title sm">{{ chapter.title }}</h3>
              <dl class="chapter-card-stats">
                <div>
                  <dt>Sections</dt>
                  <dd>{{ chapter.sectionCount }}</dd>
                </div>
                <div>
                  <dt>Words</dt>
                  <dd>{{ chapter.wordCount.toLocaleString() }}</dd>
                </div>
                <div>
                  <dt>Min read</dt>
                  <dd>{{ chapter.readingTime }}</dd>
                </div>
              </dl>
              <div class="chapter-card-actions">
                <router-link
                  :to="`/dashboard/chapters/${chapter.slug}`"
                  class="chapter-edit"
                  :aria-label="'Edit chapter: ' + chapter.title"
                  >Edit</router-link
                >
                <a
                  :href="readerPath(chapter)"
                  target="_blank"
                  rel="noopener"
                  class="chapter-action"
                  :aria-label="'Read in new tab: ' + chapter.title"
                  >Read ↗</a
                >
                <Button
                  variant="ghost"
                  size="sm"
                  @click="askStatusChange(chapter)"
                  >{{
                    chapter.status === "published" ? "Unpublish" : "Publish"
                  }}</Button
                >
              </div>
            </div>
          </BaseCard>
        </div>

        <!-- The header's "New chapter" covers a non-empty list. -->
        <Button
          v-if="chapters.length === 0"
          variant="outline"
          size="md"
          @click="setActiveSection('chapter-wizard')"
          >+ Add your first chapter</Button
        >
      </div>
    </section>

    <!-- CHAPTER WIZARD (sub-view of Chapters) -->
    <ChapterWizard
      v-else-if="activeSection === 'chapter-wizard'"
      :key="user?.id"
      :user-id="user?.id"
      @created="fetchAllChapters"
      @back="setActiveSection('chapters')"
    />

    <!-- VERSIONS -->
    <VersionsSection
      v-else-if="activeSection === 'versions'"
      :versions="versions"
      :versions-loading="versionsLoading"
      :versions-error="versionsError"
      v-model:show-new-version-modal="showNewVersionModal"
      v-model:new-version-form="newVersionForm"
      @fetch="fetchVersions"
      @create="createVersion"
      @update-status="updateVersionStatus"
      @delete="deleteVersion"
    />

    <MediaSection
      v-else-if="activeSection === 'media'"
      :media-filter="mediaFilter"
      :media-filter-options="mediaFilterOptions"
      :media-loading="mediaLoading"
      :media-error="mediaError"
      :filtered-media="filteredMedia"
      :media-by-type="mediaByType"
      :format-file-size="formatFileSize"
      :media-usage="mediaUsage"
      :notice="mediaNotice"
      v-model:media-search="mediaSearch"
      v-model:selected-media="selectedMedia"
      @fetch="fetchMedia"
      @filter="onMediaFilter"
      @select="selectMedia"
      @delete="deleteMedia"
      @uploaded="onMediaUploaded"
    />

    <WidgetsSection v-else-if="activeSection === 'widgets'" />

    <QuizzesSection
      v-else-if="activeSection === 'quizzes'"
      :quizzes="quizzes"
      :quizzes-loading="quizzesLoading"
      :quiz-saving="quizSaving"
      :question-saving="questionSaving"
      :quizzes-error="quizzesError"
      :editing-quiz="editingQuiz"
      :editing-question="editingQuestion"
      :chapters="chapters"
      :notice="quizNotice"
      v-model:show-quiz-editor="showQuizEditor"
      v-model:quiz-form="quizForm"
      v-model:show-question-editor="showQuestionEditor"
      v-model:question-form="questionForm"
      @fetch="fetchQuizzes"
      @open-quiz="openQuizEditor"
      @close-quiz="closeQuizEditor"
      @save-quiz="saveQuiz"
      @delete-quiz="deleteQuiz"
      @open-question="openQuestionEditor"
      @close-question="closeQuestionEditor"
      @save-question="saveQuestion"
      @delete-question="deleteQuestion"
    />

    <UsersSection
      v-else-if="activeSection === 'users'"
      :users="users"
      :users-loading="usersLoading"
      :users-error="usersError"
      :users-filter="usersFilter"
      :users-search="usersSearch"
      :users-page="usersPage"
      :users-total-pages="usersTotalPages"
      :users-total-count="usersTotalCount"
      :user-role-breakdown="userRoleBreakdown"
      :role-select-options="roleSelectOptions"
      :current-user-id="user?.id || null"
      :notice="usersNotice"
      v-model:selected-user="selectedUser"
      @fetch="fetchUsers"
      @filter="onUsersFilter"
      @search="onUsersSearch"
      @select="selectUser"
      @page="goToUsersPage"
      @update-role="updateUserRole"
    >
      <template v-if="canReadCreatorData" #management>
        <ProfessorInvites
          :key="'invites-' + creatorIdentity"
          @changed="fetchUsers()"
        />
        <CreatorReaders :key="creatorIdentity" />
      </template>
    </UsersSection>

    <AnalyticsSection
      v-else-if="activeSection === 'analytics'"
      :analytics-loading="analyticsLoading"
      :analytics-error="analyticsError"
      :analytics-access-denied="analyticsAccessDenied"
      :analytics-date-range="analyticsDateRange"
      :analytics-range-options="analyticsRangeOptions"
      :analytics-metrics="analyticsMetrics"
      :analytics-chart-data="analyticsChartData"
      :content-performance="contentPerformance"
      :quiz-performance="quizPerformance"
      :trending-highlights="trendingHighlights"
      @fetch="fetchAnalytics"
      @range-change="onAnalyticsRange"
    />

    <FeedbackSection
      v-else-if="activeSection === 'feedback'"
      :feedback-loading="feedbackLoading"
      :feedback-error="feedbackError"
      :feedback-access-denied="feedbackAccessDenied"
      :feedback-chapters="feedbackChapters"
      :feedback-chapter="feedbackChapter"
      :feedback-kind="feedbackKind"
      :filtered-feedback="filteredFeedback"
      @fetch="fetchFeedback"
      @chapter-change="feedbackChapter = $event"
      @kind-change="feedbackKind = $event"
      :view="feedbackView"
      @view-change="onFeedbackView"
    >
      <template #review>
        <ReviewNotesPanel
          :groups="reviewGroups"
          :chapters="reviewChapters"
          :filters="reviewFilters"
          :loading="reviewLoading"
          :error="reviewError"
          :missing-table="reviewMissingTable"
          :access-denied="reviewAccessDenied"
          :filtered-count="reviewFilteredCount"
          :open-count="reviewOpenCount"
          :saving-ids="reviewSavingIds"
          :save-errors="reviewSaveErrors"
          @fetch="fetchReviewNotes"
          @filter-change="reviewFilters = $event"
          @save="saveReviewNote"
        />
      </template>
    </FeedbackSection>

    <DecksSection v-else-if="activeSection === 'decks'" />

    <!-- Publish / unpublish: changes who can read the chapter. -->
    <ConfirmDialog
      :model-value="!!pendingStatusChange"
      :title="
        pendingStatusChange?.to === 'published'
          ? 'Publish this chapter?'
          : 'Unpublish this chapter?'
      "
      :confirm-label="
        pendingStatusChange?.to === 'published' ? 'Publish' : 'Unpublish'
      "
      :variant="pendingStatusChange?.to === 'published' ? 'info' : 'danger'"
      :loading="statusChanging"
      @update:model-value="(open) => !open && (pendingStatusChange = null)"
      @confirm="confirmStatusChange"
    >
      <template v-if="pendingStatusChange?.to === 'published'">
        <strong>{{ pendingStatusChange?.chapter.title }}</strong> will appear in
        the chapter library for every reader, signed in or not.
      </template>
      <template v-else>
        <strong>{{ pendingStatusChange?.chapter.title }}</strong> leaves the
        library straight away, and its quizzes close with it. Readers who open
        its link see “not found”; only creators can still read it. Nothing is
        deleted: publish it again to bring it back.
      </template>
    </ConfirmDialog>
  </DashboardShell>
</template>

<style scoped>
/* Must stay the first rule: CSS drops an @import that follows any other
   rule, which silently unstyled Overview and Chapters in production
   (OPENBRAIN-57). */
@import "@/styles/dashboard-sections.css";

/* Users-by-role bars (dashboard) */
.role-bars {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.role-bar-row {
  display: grid;
  grid-template-columns: 5rem minmax(0, 1fr) auto;
  align-items: center;
  gap: 12px;
}
.role-bar-label {
  font-family: var(--font-body);
  font-size: 0.875rem;
  color: rgb(var(--color-ink));
}
.role-bar-count {
  font-family: var(--font-mono);
  font-size: 0.875rem;
  color: rgb(var(--color-mute));
  text-align: right;
}
.role-bar-track {
  height: 7px;
  background: rgb(var(--color-ink) / 0.06);
  border-radius: var(--radius-control);
  overflow: hidden;
}
.role-bar-row:nth-child(2) .role-bar-fill {
  background: rgb(var(--color-warn));
}
.role-bar-row:nth-child(3) .role-bar-fill {
  background: rgb(var(--color-complete));
}
.role-bar-fill {
  height: 100%;
  background: rgb(var(--color-accent));
  border-radius: var(--radius-control);
  transition: width 0.3s ease;
}

/* Simple data table (dashboard quiz performance) */
.data-tbl {
  width: 100%;
  border-collapse: collapse;
}
/* A table wider than its card scrolls inside it; at 390px the five columns
   pushed the whole page sideways (OPENBRAIN-72). */
.data-tbl-scroll {
  overflow-x: auto;
}
.data-tbl-scroll:focus-visible {
  outline: 2px solid rgb(var(--color-accent));
  outline-offset: -2px;
}
.data-tbl thead th {
  text-align: left;
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  text-transform: uppercase;
  letter-spacing: 0.1em;
  color: rgb(var(--color-mute));
  padding: 12px 16px;
  border-bottom: 1px solid rgb(var(--color-line));
  white-space: nowrap;
}
.data-tbl tbody td {
  font-family: var(--font-body);
  font-size: 0.875rem;
  color: rgb(var(--color-ink));
  padding: 14px 16px;
  border-bottom: 1px solid rgb(var(--color-line));
}
.data-tbl tbody tr:last-child td {
  border-bottom: 0;
}
.data-tbl tbody tr:hover {
  background: rgb(var(--color-ink) / 0.03);
}
.cell-strong {
  font-weight: 500;
}

.creator-intro {
  display: flex;
  align-items: center;
  justify-content: space-between;
  position: relative;
  background: color-mix(
    in srgb,
    rgb(var(--color-accent)) 9%,
    rgb(var(--color-paper))
  );
  padding: clamp(1.25rem, 3vw, 3rem);
  isolation: isolate;
  overflow: hidden;
}
.creator-intro .btn-row {
  margin-top: 1.75rem;
}
.creator-intro :deep(.eyebrow) {
  color: rgb(var(--color-ink));
}
.creator-art {
  position: absolute;
  right: 0;
  inset-block: 0;
  width: 48%;
  z-index: -1;
  background: radial-gradient(
      rgb(var(--color-ink) / 0.18) 0.8px,
      transparent 1px
    )
    0 0/12px 12px;
  mask-image: linear-gradient(to right, transparent, black 25%);
}
.creator-art::before {
  content: "";
  position: absolute;
  width: 55%;
  aspect-ratio: 1;
  left: 23%;
  top: 13%;
  background: rgb(var(--color-accent) / 0.65);
  border-radius: 50%;
}
.creator-art img {
  position: absolute;
  height: 110%;
  bottom: -2%;
  width: 100%;
  object-fit: contain;
  object-position: center bottom;
}
.overview-split {
  display: grid;
  grid-template-columns: minmax(0, 1.65fr) minmax(18rem, 1fr);
  gap: 1.5rem;
}
.chapter-link {
  display: grid;
  grid-template-columns: 4rem minmax(0, 1fr) auto auto;
  gap: 1rem;
  align-items: center;
  padding: 1rem;
  text-decoration: none;
  color: inherit;
}
.chapter-link + .chapter-link {
  border-top: 1px solid rgb(var(--color-line));
}
.chapter-link:hover {
  background: rgb(var(--color-ink) / 0.035);
}
.chapter-link img {
  width: 4rem;
  height: 4rem;
  object-fit: cover;
  object-position: 50% 21%;
}
.chapter-link-title {
  font-weight: 500;
  font-size: var(--ui-size-16);
}
.chapter-hint {
  display: block;
  color: rgb(var(--color-mute));
  font-size: var(--ui-size-13);
  margin-top: 0.25rem;
}
.edit-label {
  font-size: var(--ui-size-14);
  white-space: nowrap;
}
.overview-error {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
  padding: 1rem;
  background: rgb(var(--color-warn) / 0.12);
}
@media (max-width: 1150px) {
  .overview-split {
    grid-template-columns: minmax(0, 1fr);
  }
}
@media (max-width: 700px) {
  .creator-art {
    width: 46%;
    height: 62%;
  }
  .creator-art img {
    object-fit: cover;
    object-position: 50% 64%;
  }
  .creator-art::before {
    width: 75%;
    left: 13%;
    top: 18%;
  }
  .creator-intro :deep(.section-header) {
    max-width: 60%;
  }
  .creator-intro :deep(.eyebrow) {
    letter-spacing: 0.06em;
    font-size: var(--ui-size-10);
  }
  .creator-intro :deep(.eyebrow)::before {
    display: none;
  }
  .creator-intro .btn-row {
    margin-top: 1.25rem;
  }
  .chapter-link {
    grid-template-columns: 3rem 1fr auto;
    gap: 0.5rem;
  }
  .chapter-link img {
    width: 3rem;
    height: 3.5rem;
    grid-row: 1/3;
  }
  .chapter-link > span:nth-child(2) {
    grid-column: 2/-1;
  }
  .chapter-link :deep(.badge) {
    justify-self: start;
  }
  .edit-label {
    justify-self: end;
  }
}
.data-tbl .cell-strong {
  min-width: 12rem;
}
.quiz-results {
  display: none;
}
@media (max-width: 700px) {
  .quiz-results {
    display: block;
  }
  .data-tbl-scroll {
    display: none;
  }
  .quiz-results > div {
    padding: 1rem;
  }
  .quiz-results > div + div {
    border-top: 1px solid rgb(var(--color-line));
  }
  .quiz-results h4 {
    font-size: var(--ui-size-16);
    font-weight: 500;
  }
  .quiz-results dl {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(4rem, 1fr));
    gap: 0.75rem 0.375rem;
    margin-top: 0.875rem;
  }
  .quiz-results dt {
    font-size: var(--ui-size-12);
    color: rgb(var(--color-mute));
  }
  .quiz-results dd {
    font-weight: 500;
  }
}
/* Chapters: one card per chapter (OPENBRAIN-60) */
.chapter-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 19rem), 1fr));
  gap: 16px;
}
.chapter-card {
  display: grid;
  grid-template-rows: auto 1fr;
  overflow: hidden;
}
.chapter-card-cover {
  position: relative;
  height: 10rem;
  background: rgb(var(--color-line));
}
.chapter-card-cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: 50% 21%;
}
.chapter-card-n {
  position: absolute;
  left: 0;
  bottom: 0;
  background: rgb(var(--color-dark-surface));
  padding: 0.5rem 1rem;
  font-family: var(--font-mono);
  font-size: 2rem;
  line-height: 1;
  color: rgb(255 255 255 / 0.9);
}
.chapter-card-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 1.125rem;
}
.chapter-card-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}
.chapter-card-stats {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  margin: 0;
  padding: 10px 0;
  border-block: 1px solid rgb(var(--color-line));
}
.chapter-card-stats dt {
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: rgb(var(--color-mute));
}
.chapter-card-stats dd {
  margin: 2px 0 0;
  font-family: var(--font-body);
  font-size: 1.125rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.chapter-card-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.chapter-edit,
.chapter-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0.5rem 0.65rem;
  min-height: 2.5rem;
  font: 500 var(--ui-size-14)/1.4 var(--font-body);
  color: rgb(var(--color-ink));
  text-decoration: none;
}
.chapter-edit {
  background: rgb(var(--color-ink));
  color: rgb(var(--color-paper));
}
.chapter-edit:hover {
  background: rgb(var(--color-ink) / 0.85);
}
.chapter-action:hover {
  background: rgb(var(--color-line));
}
.chapter-card-stats {
  margin-top: auto;
}
.chapter-card-actions :deep(.btn) {
  margin-left: auto;
}
/* Full-screen states (loading / access denied) */
.screen {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgb(var(--color-bg));
}
</style>
