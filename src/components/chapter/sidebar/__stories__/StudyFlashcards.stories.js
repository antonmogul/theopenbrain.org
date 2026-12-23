/*
 * Chapter/ReaderShell/StudyFlashcards — Study → Flashcards (Figma 3690:6194
 * front, 3690:6252 back): the chapter's published cards in the panel, rated
 * Again / Hard / Good / Easy or passed over with "Next question". The deck
 * loads through the (mocked) API client.
 */
import StudyFlashcards from "../StudyFlashcards.vue";
import { sidebarFrame } from "../../__stories__/chapterFixtures";
import { paged } from "@/stories/dashboardFixtures.mjs";
import { studyCards } from "./studyPanelFixtures";

const frame = (theme) =>
  `<div data-panel-theme="${theme}" style="width:400px;height:520px;border:1px solid rgb(var(--sp-ink));overflow:hidden;"><StoryComponent v-bind="args" /></div>`;
const deck = {
  api: {
    "flashcards?module_id=eq.retina-module": paged(studyCards),
    flashcard_responses: [],
    flashcard_sessions: [{ id: "storybook-session" }],
  },
};

export default {
  title: "Chapter/ReaderShell/StudyFlashcards",
  component: StudyFlashcards,
  tags: ["autodocs"],
  parameters: { layout: "padded", auth: { role: "student" }, ...deck },
  args: { moduleId: "retina-module" },
  argTypes: {
    moduleId: { control: "text", description: "The module whose cards load." },
  },
  render: sidebarFrame(StudyFlashcards, { template: frame("light") }),
};

/** The front of a card; rating waits for the flip. */
export const Front = {};

/** The back flips to #1c1c1c, and the rating opens. */
export const Back = {
  play: async ({ canvasElement }) => {
    canvasElement.querySelector('[data-testid="flashcard-card"]')?.click();
  },
};

export const FrontNight = {
  render: sidebarFrame(StudyFlashcards, { template: frame("night") }),
};

/** In night the back flips to #b9c4c2 with black text. */
export const BackNight = {
  render: sidebarFrame(StudyFlashcards, { template: frame("night") }),
  play: Back.play,
};

/** A chapter with no published flashcards says so. */
export const None = {
  args: { moduleId: "empty-module" },
  parameters: {
    api: {
      "flashcards?module_id=eq.empty-module": [],
      flashcard_sessions: [{ id: "empty-session" }],
    },
  },
};
