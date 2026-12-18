/*
 * Views/Student/StudentDashboardView — the student home at /student.
 *
 * No props: enrolments, reading progress, quizzes, decks, highlights and
 * notes all come from the Storybook API double. The cards it composes have
 * their own Student/Dashboard Cards stories.
 */
import ViewStoryShell from "@/stories/ViewStoryShell.vue";
import StudentDashboardView from "../StudentDashboardView.vue";
import { apiFixtures, quizFixture } from "@/stories/openBrainFixtures";

import {
  modules,
  savedRows,
  studyRows,
  paged,
} from "@/stories/dashboardFixtures.mjs";
const studentApi = {
  "trending_highlights?": [
    {
      ...savedRows.highlights[0],
      highlight_count: 18,
      last_highlighted_at: savedRows.highlights[0].created_at,
    },
  ],
  ...apiFixtures,
  "modules?": modules.slice(0, 2),
  "quizzes?": [
    {
      ...quizFixture,
      module_id: modules[0].id,
      module: modules[0],
      attempts: studyRows.quiz_attempts,
    },
  ],
  ...Object.fromEntries(
    Object.entries({ ...studyRows, ...savedRows }).map(([key, rows]) => [
      key + "?",
      paged(rows),
    ])
  ),
};

export default {
  title: "Views/Student/StudentDashboardView",
  component: StudentDashboardView,
  parameters: {
    layout: "fullscreen",
    auth: { authenticated: true, role: "student" },
    api: studentApi,
  },
  args: { path: "/student" },
  render: (args) => ({
    setup: () => ({ args }),
    components: { StudentDashboardView, ViewStoryShell },
    template: `<ViewStoryShell label="StudentDashboardView" :path="args.path"><StudentDashboardView /></ViewStoryShell>`,
  }),
};

/** Enrolled in NEUR 101 with a chapter in progress. */
export const Default = {};
export const MyChapters = { args: { path: "/student?section=chapters" } };
export const Flashcards = { args: { path: "/student?section=flashcards" } };
export const MyNotes = { args: { path: "/student?section=notes" } };

/** A brand-new student with no reading or practice history. */
export const NoEnrollments = {
  parameters: {
    api: {
      ...studentApi,
      "course_enrollments?": [],
      "reading_progress?": [],
      "quiz_attempts?": [],
      "flashcard_sessions?": [],
      "flashcards?": [],
      "quizzes?": [],
      "notes?": [],
      "highlights?": [],
    },
  },
};

/**
 * The courses didn't load (OPENBRAIN-73). A list that failed looks like an
 * empty one, so the dashboard says so in the app's notice, with "Try again".
 */
export const LoadFailed = {
  parameters: {
    api: {
      ...studentApi,
      "course_enrollments?": () =>
        Promise.reject(
          Object.assign(new Error("API Error 500"), { status: 500 })
        ),
    },
  },
};
