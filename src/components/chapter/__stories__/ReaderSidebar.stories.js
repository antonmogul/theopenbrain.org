/*
 * Chapter/ReaderShell/ReaderSidebar — the draggable "student tools" panel,
 * Study panel v3 (Figma 3688:6138): a mode switch (Notebook / Study, and a
 * quiet Trending), an icon row (more, return to corner, night, minimise),
 * and the notebook, the study partner or the chapter's flashcards below it.
 * It teleports to <body> and opens from the useReaderSidebar() singleton, so
 * each story sets the panel's state in setup (tab, night, minimised, the
 * Study sub-tab); a play function then presses what the state needs. The
 * data comes from local fixtures (studyPanelFixtures) through chapterFrame's
 * provideReaderData and the API mock: nothing here touches the database.
 * Phones get the same chrome as a bottom sheet (no mobile frame on the board).
 */
import { useReaderSidebar } from "@/composables/useReaderSidebar";
import { useStudyPanel } from "@/composables/useStudyPanel";
import { paged } from "@/stories/dashboardFixtures.mjs";
import ReaderSidebar from "../ReaderSidebar.vue";
import { chapterFrame, trending } from "./chapterFixtures";
import {
  studyCards,
  studyHighlights,
  studyNotes,
} from "../sidebar/__stories__/studyPanelFixtures";

const TABS = ["notebook", "chat", "trending"];

// The panel is teleported: find what a story presses in the whole document.
const press = async (selector, within = document) => {
  for (let i = 0; i < 40; i++) {
    const el = within.querySelector(selector);
    if (el) return el.click();
    await new Promise((r) => setTimeout(r, 50));
  }
};
const pressText = async (text, selector = "button") => {
  for (let i = 0; i < 40; i++) {
    const el = [
      ...document.querySelectorAll(`#reader-sidebar ${selector}`),
    ].find((b) => b.textContent.trim().toLowerCase().startsWith(text));
    if (el) return el.click();
    await new Promise((r) => setTimeout(r, 50));
  }
};

const api = {
  trending_highlights: trending,
  ai_conversations: [],
  "flashcards?module_id=eq.retina-module": paged(studyCards),
  flashcard_responses: [],
  flashcard_sessions: [{ id: "storybook-session" }],
};

export default {
  title: "Chapter/ReaderShell/ReaderSidebar",
  component: ReaderSidebar,
  parameters: {
    layout: "fullscreen",
    auth: { role: "student" },
    api,
  },
  args: {
    moduleId: "retina-module",
    isAuthenticated: true,
    chapterNumber: 1,
    studyChat: true,
    tab: "notebook",
    theme: "light",
    minimised: false,
    studyView: "chat",
  },
  argTypes: {
    moduleId: { control: "text" },
    isAuthenticated: { control: "boolean" },
    chapterNumber: { control: "number" },
    tab: {
      control: "select",
      options: TABS,
      description: "Story-only: the mode useReaderSidebar() opens on mount.",
    },
    theme: {
      control: "select",
      options: ["light", "night"],
      description:
        "Story-only: the panel's own theme (remembered per browser).",
    },
    minimised: {
      control: "boolean",
      description: "Story-only: the panel folded to its pill.",
    },
    studyView: {
      control: "select",
      options: ["chat", "cards"],
      description: "Story-only: the Study sub-tab.",
    },
  },
  render: chapterFrame(ReaderSidebar, {
    provideReaderData: true,
    highlights: studyHighlights,
    notes: studyNotes,
    setup(args) {
      const study = useStudyPanel();
      study.setPanelTheme(args.theme);
      study.setMinimised(args.minimised);
      study.setStudyView(args.studyView);
      useReaderSidebar().open(args.tab);
    },
    template: `<div style="min-height:680px;padding:24px;"><StoryComponent :module-id="args.moduleId" :is-authenticated="args.isAuthenticated" :chapter-number="args.chapterNumber" :study-chat="args.studyChat" /></div>`,
  }),
};

/** Notebook → Highlights, light: colour dot, text, "1.1 · 25 Nov". */
export const Default = {};

export const Notebook = { args: { tab: "notebook" } };

export const NotebookNight = { args: { theme: "night" } };

/** A colour chosen: the other four dots fade to 35%. */
export const ColourFilter = {
  play: () => press('.color-dot-btn[title="Pink"]'),
};

/** Notebook → Notes: the composer, then each note under its passage. */
export const Notes = { play: () => pressText("notes", ".segment") };

export const NotesNight = {
  args: { theme: "night" },
  play: Notes.play,
};

/** A note open for editing. */
export const NoteOpen = {
  play: async () => {
    await pressText("notes", ".segment");
    await pressText("edit", ".action-btn");
  },
};

/** A fresh reader: nothing highlighted, nothing written. */
export const Empty = {
  render: chapterFrame(ReaderSidebar, {
    provideReaderData: true,
    highlights: [],
    notes: [],
    setup(args) {
      useStudyPanel().setPanelTheme(args.theme);
      useStudyPanel().setMinimised(false);
      useReaderSidebar().open("notebook");
    },
    template: `<div style="min-height:680px;padding:24px;"><StoryComponent :module-id="args.moduleId" :is-authenticated="args.isAuthenticated" :chapter-number="args.chapterNumber" :study-chat="args.studyChat" /></div>`,
  }),
};

/** Study → Chat. */
export const Chat = { args: { tab: "chat" } };

export const Study = Chat;

export const ChatNight = { args: { tab: "chat", theme: "night" } };

/** Study → Flashcards, the front of a card. */
export const Flashcards = { args: { tab: "chat", studyView: "cards" } };

/** The back of the card, and the rating open. */
export const FlashcardsBack = {
  args: { tab: "chat", studyView: "cards" },
  play: () => press('[data-testid="flashcard-card"]'),
};

export const FlashcardsNight = {
  args: { tab: "chat", studyView: "cards", theme: "night" },
};

export const FlashcardsBackNight = {
  args: { tab: "chat", studyView: "cards", theme: "night" },
  play: FlashcardsBack.play,
};

/** A chapter with no flashcards says so plainly. */
export const FlashcardsNone = {
  args: { tab: "chat", studyView: "cards", moduleId: "empty-module" },
  parameters: {
    api: {
      ...api,
      "flashcards?module_id=eq.empty-module": [],
      flashcard_sessions: [{ id: "empty-session" }],
    },
  },
};

/** Trending, the quiet third mode. */
export const Trending = { args: { tab: "trending" } };

/** Folded to the pill; it restores the panel. */
export const Minimised = { args: { minimised: true } };

export const MinimisedNight = { args: { minimised: true, theme: "night" } };

export const Mobile = {
  args: { tab: "notebook" },
  parameters: { viewport: { defaultViewport: "mobile1" } },
};

export const MobileNight = {
  args: { tab: "notebook", theme: "night" },
  parameters: { viewport: { defaultViewport: "mobile1" } },
};

/** Signed out: the study-tool shortcuts that need a session are hidden. */
export const SignedOut = {
  args: { isAuthenticated: false },
  parameters: { auth: { authenticated: false } },
};
