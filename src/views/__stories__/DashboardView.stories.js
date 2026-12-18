/*
 * Views/Admin/DashboardView — the creator dashboard at /dashboard.
 *
 * Route-level view, no props: everything comes from useAuth (mocked as a
 * creator) and the REST client (apiFixtures). ViewStoryShell sets the memory
 * router to the real path before mounting.
 */
import ViewStoryShell from "@/stories/ViewStoryShell.vue";
import { apiFixtures, quizFixture } from "@/stories/openBrainFixtures";
import {
  modules,
  studyRows,
  savedRows,
  paged,
} from "@/stories/dashboardFixtures.mjs";
import DashboardView from "../DashboardView.vue";

export default {
  title: "Views/Admin/DashboardView",
  component: DashboardView,
  parameters: {
    auth: { authenticated: true, role: "creator" },
    api: Object.fromEntries(
      Object.entries({
        "trending_highlights?": [
          { ...savedRows.highlights[0], highlight_count: 18 },
        ],
        ...apiFixtures,
        "sections?": modules.map((m) => ({ id: "s-" + m.id, module_id: m.id })),
        "paragraphs?": modules.map((m) => ({
          id: "p-" + m.id,
          section_id: "s-" + m.id,
          content_text: "The visual system ".repeat(200),
        })),
        "animations?": modules
          .slice(0, 2)
          .map((m) => ({ id: m.id, media_type: "image", title: m.title })),
        "profiles?": [
          "creator",
          "professor",
          "professor",
          "student",
          "student",
          "student",
        ].map((role, i) => ({
          id: "user-" + i,
          full_name: "Reader " + (i + 1),
          role,
        })),
        "modules?": modules,
        "quizzes?": [
          {
            ...quizFixture,
            is_published: true,
            quiz_questions: [{ count: quizFixture.quiz_questions.length }],
            modules: modules[0],
          },
        ],
        "quiz_attempts?": studyRows.quiz_attempts,
      }).map(([key, value]) => [
        key,
        Array.isArray(value) ? paged(value) : value,
      ])
    ),
    layout: "fullscreen",
  },
  args: { path: "/dashboard" },
  render: (args) => ({
    components: { DashboardView, ViewStoryShell },
    setup: () => ({ args }),
    template: `
      <ViewStoryShell label="DashboardView" :path="args.path">
        <DashboardView />
      </ViewStoryShell>`,
  }),
};

export const CreatorDashboard = {};

export const Chapters = { args: { path: "/dashboard?section=chapters" } };
export const Feedback = { args: { path: "/dashboard?section=feedback" } };
export const RecordedAnalytics = {
  args: { path: "/dashboard?section=analytics" },
};
