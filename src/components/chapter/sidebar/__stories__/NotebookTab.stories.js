/*
 * Chapter/ReaderShell/NotebookTab — the sidebar's highlights / notes lists
 * (Study panel v3, Figma 3688:6138) with the colour filter, search and the
 * quiet Trending list. Highlights and notes are injected by ChapterView
 * (chapterFrame's provideReaderData); trending passages come from the
 * (mocked) API client. Every story sits on the panel's tokens, light or
 * night (data-panel-theme).
 */
import NotebookTab from "../NotebookTab.vue";
import { sidebarFrame, trending } from "../../__stories__/chapterFixtures";
import { studyHighlights, studyNotes } from "./studyPanelFixtures";

const frame = (theme) =>
  `<div data-panel-theme="${theme}" style="width:400px;height:520px;border:1px solid rgb(var(--sp-ink));overflow:hidden;"><StoryComponent v-bind="args" /></div>`;
const data = {
  provideReaderData: true,
  highlights: studyHighlights,
  notes: studyNotes,
};

export default {
  title: "Chapter/ReaderShell/NotebookTab",
  component: NotebookTab,
  tags: ["autodocs"],
  parameters: { layout: "padded", api: { trending_highlights: trending } },
  args: { moduleId: "retina-module", chapterNumber: 1, mode: "notebook" },
  argTypes: {
    moduleId: {
      control: "text",
      description: "Scopes the notebook to a module.",
    },
    chapterNumber: {
      control: "number",
      description: "The chapter's number, for the 1.1 meta line.",
    },
    mode: {
      control: "select",
      options: ["notebook", "trending"],
      description: "Notebook (highlights, notes) or the Trending list.",
    },
  },
  render: sidebarFrame(NotebookTab, { ...data, template: frame("light") }),
};

/** Highlights, light: dot, text, "1.1 · 25 Nov". */
export const Default = {};

/** The same, in the panel's night mode. */
export const Night = {
  render: sidebarFrame(NotebookTab, { ...data, template: frame("night") }),
};

/** A fresh reader: no highlights, no notes, no trending passages. */
export const Empty = {
  render: sidebarFrame(NotebookTab, {
    provideReaderData: true,
    highlights: [],
    notes: [],
    template: frame("light"),
  }),
  parameters: { api: { trending_highlights: [] } },
};

/** Trending, the panel's quiet third mode. */
export const Trending = { args: { mode: "trending" } };
