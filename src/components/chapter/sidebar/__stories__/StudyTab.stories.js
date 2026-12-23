/*
 * Chapter/ReaderShell/StudyTab — Study mode: CHAT / FLASHCARDS over the
 * study partner (Figma 3690:6138) or the chapter's cards. The study partner
 * is the (mocked) API client's: live AI is off in Storybook.
 */
import StudyTab from "../StudyTab.vue";
import { useStudyPanel } from "@/composables/useStudyPanel";
import { sidebarFrame } from "../../__stories__/chapterFixtures";
import { paged } from "@/stories/dashboardFixtures.mjs";
import { studyCards } from "./studyPanelFixtures";

const frame = (theme) =>
  `<div data-panel-theme="${theme}" style="width:400px;height:560px;border:1px solid rgb(var(--sp-ink));overflow:hidden;"><StoryComponent v-bind="args" /></div>`;

export default {
  title: "Chapter/ReaderShell/StudyTab",
  component: StudyTab,
  tags: ["autodocs"],
  parameters: {
    layout: "padded",
    auth: { role: "student" },
    api: {
      ai_conversations: [],
      "flashcards?module_id=eq.retina-module": paged(studyCards),
      flashcard_responses: [],
      flashcard_sessions: [{ id: "storybook-session" }],
    },
  },
  args: { moduleId: "retina-module", chat: true, view: "chat" },
  argTypes: {
    moduleId: { control: "text" },
    chat: {
      control: "boolean",
      description: "Whether the study partner is on.",
    },
    view: {
      control: "select",
      options: ["chat", "cards"],
      description: "Story-only: the sub-tab to open on.",
    },
  },
  render: sidebarFrame(StudyTab, {
    template: frame("light"),
    setup: (args) => useStudyPanel().setStudyView(args.view),
  }),
};

/** Chat, light. */
export const Chat = {};

export const ChatNight = {
  render: sidebarFrame(StudyTab, {
    template: frame("night"),
    setup: (args) => useStudyPanel().setStudyView(args.view),
  }),
};

/** The Flashcards sub-tab. */
export const Flashcards = { args: { view: "cards" } };

/** With the study partner off, the cards are all Study holds. */
export const CardsOnly = { args: { chat: false, view: "cards" } };
