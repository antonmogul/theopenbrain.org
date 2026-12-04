/*
 * Views/Admin/ProfessorDashboardView — courses, students, assessments and
 * analytics for a professor at /professor.
 *
 * Route-level view, no props. Every professor composable takes the mocked
 * profile and reads through the REST client, so the fixtures decide what the
 * cards show.
 */
import ViewStoryShell from "@/stories/ViewStoryShell.vue";
import { apiFixtures, moduleFixture } from "@/stories/openBrainFixtures";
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

/**
 * The overview's numbers didn't load (OPENBRAIN-73): it says so and offers
 * another go, where it used to show a row of zeros. The courses list below
 * comes from a second request, which works here.
 */
export const NumbersFailed = {
  parameters: {
    api: {
      ...apiFixtures,
      // Storybook merges this over the shared fixtures key by key, and the
      // first matching key answers, so the one "courses?" key tells the
      // overview's count (select=id) from the list.
      "courses?": (endpoint) =>
        endpoint.endsWith("&select=id")
          ? Promise.reject(
              Object.assign(new Error("API Error 500"), { status: 500 })
            )
          : apiFixtures["courses?"],
    },
  },
};

// Tick the first chapter in the library.
async function tickFirstChapter() {
  await settle();
  document.querySelector('.mod-check input[type="checkbox"]')?.click();
  await settle();
}

/**
 * Chapters → Add to course (OPENBRAIN-73): one line says what was
 * added. The button used to throw before it sent anything.
 */
export const ChapterAddedToCourse = {
  play: async () => {
    await press("Chapters");
    await tickFirstChapter();
    await press("Add to course");
  },
};

/**
 * The chapter is already in the course: the page says so. It used to be a
 * browser box with the database's "409" in it.
 */
export const ChapterAlreadyInCourse = {
  parameters: {
    // The "modules?" fixture also answers "course_modules?…" (fixtures match
    // by substring, first key wins), so this one key tells the two apart.
    api: {
      ...apiFixtures,
      "modules?": (endpoint) =>
        endpoint.startsWith("course_modules?")
          ? [{ module_id: moduleFixture.id, order_index: 0 }]
          : [moduleFixture],
    },
  },
  play: async () => {
    await press("Chapters");
    await tickFirstChapter();
    await press("Add to course");
  },
};

/**
 * Quizzes → Delete (OPENBRAIN-73): the dashboard's own dialog, which
 * says that students' attempts and scores go with the quiz.
 */
export const QuizDeleteDialog = {
  play: async () => {
    await press("Quizzes");
    await press("Delete");
  },
};

/**
 * Quizzes → New quiz (OPENBRAIN-73): attempts are a tick box, which
 * is what the database stores. The old "Max attempts" number saved 1 as
 * "once" and anything else as "any number", and was not enforced.
 */
export const QuizForm = {
  play: async () => {
    await press("Quizzes");
    await press("New quiz");
  },
};
