/*
 * Student/Dashboard Cards/ProgressCard — "Continue reading" on the student
 * dashboard.
 *
 * `continueReading` carries the module, its course, the scroll position and
 * `lastAccessedAt`: a Date (the course list) or the stored ISO text (the
 * chapter list).
 * Null renders the empty state that prompts enrolment.
 */
import ProgressCard from "../ProgressCard.vue";
import { courseFixture, moduleFixture } from "@/stories/openBrainFixtures";

const hoursAgo = (hours) => new Date(Date.now() - hours * 3_600_000);
const ITEM = {
  module: moduleFixture,
  course: courseFixture,
  scrollPosition: 42,
  lastAccessedAt: hoursAgo(1),
};

export default {
  title: "Student/Dashboard Cards/ProgressCard",
  component: ProgressCard,
  tags: ["autodocs"],
  argTypes: {
    continueReading: {
      control: "object",
      description:
        "{ module, course, scrollPosition (0–100), lastAccessedAt: Date or ISO text }; null shows the empty state.",
    },
  },
  args: { continueReading: ITEM },
  render: (args) => ({
    components: { ProgressCard },
    setup: () => ({ args }),
    template: `<div style="max-width:520px;"><ProgressCard v-bind="args" /></div>`,
  }),
};

/** Mid-chapter, last opened an hour ago. */
export const Default = {};

/** Opened moments ago, barely begun. */
export const JustStarted = {
  args: {
    continueReading: { ...ITEM, scrollPosition: 3, lastAccessedAt: new Date() },
  },
};

/** Almost finished, three days since the last session. */
export const NearlyDone = {
  args: {
    continueReading: {
      ...ITEM,
      scrollPosition: 96,
      lastAccessedAt: hoursAgo(72),
    },
  },
};

/** Nothing in progress: the enrolment prompt. */
export const Empty = { args: { continueReading: null } };

/** The chapter list passes the time as stored text, not a Date. */
export const StoredTimestamp = {
  args: {
    continueReading: { ...ITEM, lastAccessedAt: hoursAgo(26).toISOString() },
  },
};
