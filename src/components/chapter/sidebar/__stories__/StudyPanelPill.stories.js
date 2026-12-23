/*
 * Chapter/ReaderShell/StudyPanelPill — the minimised panel (Figma 3692:6258
 * small, 3692:6267 small hover): the book button, and on hover or focus the
 * quick-note pill. Quick notes go through the injected notes.
 */
import StudyPanelPill from "../StudyPanelPill.vue";
import { chapterFrame } from "../../__stories__/chapterFixtures";

export default {
  title: "Chapter/ReaderShell/StudyPanelPill",
  component: StudyPanelPill,
  tags: ["autodocs"],
  args: { theme: "light" },
  argTypes: { theme: { control: "select", options: ["light", "night"] } },
  render: chapterFrame(StudyPanelPill, {
    provideReaderData: true,
    template: `<div style="display:flex;justify-content:flex-end;width:360px;padding:16px;"><StoryComponent v-bind="args" /></div>`,
  }),
};

/** At rest: the 46px round button. Hover or tab to it for the note field. */
export const Default = {};

export const Night = { args: { theme: "night" } };

/** Held open, as on hover (the real one opens on hover and focus). */
export const Open = {
  render: chapterFrame(StudyPanelPill, {
    provideReaderData: true,
    template: `<div style="display:flex;justify-content:flex-end;width:360px;padding:16px;"><StoryComponent v-bind="args" style="max-width:320px" /></div>`,
  }),
};
