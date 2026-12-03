/*
 * Views/Student/LectureView — /lecture/<token>: a lecture's slides with the
 * student's notes beside them (OPENBRAIN-59). Notes save as they are typed
 * and turn up in the chapter beside the paragraph each slide came from.
 * Reads the in-memory lecture in src/stories/lectureFixtures.js.
 */
import ViewStoryShell from "@/stories/ViewStoryShell.vue";
import {
  LECTURE_NOTED_SLIDE,
  LECTURE_SLIDES,
  LECTURE_TOKEN,
  lectureApi,
} from "@/stories/lectureFixtures.js";
import LectureView from "../LectureView.vue";

const noted = LECTURE_SLIDES.indexOf(LECTURE_NOTED_SLIDE) + 1;
const mount = (path, token) => () => ({
  components: { LectureView, ViewStoryShell },
  setup: () => ({ path, token }),
  template: `<ViewStoryShell label="LectureView" :path="path"><LectureView :token="token" /></ViewStoryShell>`,
});
const student = { authenticated: true, role: "student", name: "Maya Chen" };

export default {
  title: "Views/Student/LectureView",
  component: LectureView,
  parameters: { layout: "fullscreen" },
};

/** A signed-in student on a slide they have a note on. */
export const WithNotes = {
  render: mount(`/lecture/${LECTURE_TOKEN}#${noted}`, LECTURE_TOKEN),
  parameters: {
    auth: student,
    api: lectureApi({
      notes: {
        [LECTURE_NOTED_SLIDE.id]:
          "Rods saturate in daylight, so day vision is all cones.",
      },
    }),
  },
};

/** Signed out: the slides, and a prompt to sign in for notes. */
export const SignedOut = {
  render: mount(`/lecture/${LECTURE_TOKEN}`, LECTURE_TOKEN),
  parameters: { api: lectureApi() },
};

/** A deleted lecture or a mistyped link. */
export const LinkUnavailable = {
  render: mount(
    "/lecture/00000000000000000000000000000000",
    "00000000000000000000000000000000"
  ),
  parameters: { api: lectureApi() },
};
