/*
 * Views/Admin/ProfessorDashboardView — courses, students, assessments and
 * analytics for a professor at /professor.
 *
 * Route-level view, no props. Every professor composable takes the mocked
 * profile and reads through the REST client, so the fixtures decide what the
 * cards show.
 */
import ViewStoryShell from "@/stories/ViewStoryShell.vue";
import { apiFixtures } from "@/stories/openBrainFixtures";
import ProfessorDashboardView from "../ProfessorDashboardView.vue";

export default {
  title: "Views/Admin/ProfessorDashboardView",
  component: ProfessorDashboardView,
  parameters: {
    auth: {
      authenticated: true,
      role: "professor",
      name: "Dr. Stuart Trenholm",
      email: "stuart@example.org",
    },
    api: apiFixtures,
    layout: "fullscreen",
  },
  render: () => ({
    components: { ProfessorDashboardView, ViewStoryShell },
    template: `
      <ViewStoryShell label="ProfessorDashboardView" path="/professor">
        <ProfessorDashboardView />
      </ViewStoryShell>`,
  }),
};

export const ProfessorDashboard = {};

// Press the first control with this text, the way a person would.
const settle = (ms = 80) => new Promise((done) => setTimeout(done, ms));
async function press(label) {
  await settle();
  const control = [...document.querySelectorAll("button, a")].find(
    (el) => el.textContent.trim() === label
  );
  control?.click();
  await settle();
}

/**
 * Courses → Delete (OPENBRAIN-73): the dashboard's own dialog, which says
 * who and what goes with the course. It replaced a browser confirm.
 */
export const CourseDeleteDialog = {
  play: async () => {
    await press("Courses");
    await press("Delete");
  },
};

/** The course is gone: one line says what went with it. */
export const CourseDeleted = {
  parameters: {
    api: {
      ...apiFixtures,
      "rpc/delete_course": { students: 1, chapters: 2, quizzes: 1 },
    },
  },
  play: async () => {
    await press("Courses");
    await press("Delete");
    await press("Delete course");
  },
};

/** The delete failed: a plain line, not the server's reply in a browser box. */
export const CourseDeleteFailed = {
  parameters: {
    api: {
      ...apiFixtures,
      "rpc/delete_course": () =>
        Promise.reject(
          Object.assign(new Error("API Error 500"), { status: 500 })
        ),
    },
  },
  play: async () => {
    await press("Courses");
    await press("Delete");
    await press("Delete course");
  },
};
