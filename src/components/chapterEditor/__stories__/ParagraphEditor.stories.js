/*
 * Dashboard/ChapterEditor/ParagraphEditor — a paragraph open for editing on
 * the chapter block page (OPENBRAIN-60). Citations and figure references are
 * chips (nodes/InlineChip.vue); images, widgets and other structured blocks
 * are cards (nodes/BlockCard.vue). Both node views only render inside this
 * editor, so these stories are what cover them.
 */
import ParagraphEditor from "../ParagraphEditor.vue";
import { citedParagraphBlocks } from "./chapterEditorFixtures";

export default {
  title: "Dashboard/ChapterEditor/ParagraphEditor",
  component: ParagraphEditor,
  render: (args) => ({
    components: { ParagraphEditor },
    setup: () => ({ args }),
    template: `<div style="max-width: 46rem; padding: 24px"><ParagraphEditor v-bind="args" /></div>`,
  }),
};

/** Text with citation and figure chips; bold, italic and hover spans kept. */
export const CitedParagraph = { args: { blocks: citedParagraphBlocks } };

/** Structured blocks show as cards that can be selected and dragged. */
export const WithCards = {
  args: {
    blocks: [
      {
        type: "text",
        content: "A paragraph followed by its image and widget.",
      },
      { type: "image", src: "GABAergic", caption: "Starburst amacrine cell" },
      {
        type: "widget",
        widgetId: "sdt",
        kind: "breakout",
        title: "Signal Detection Theory",
      },
      { type: "footnote", number: 4, content: "Posner (1980)." },
    ],
  },
};

/**
 * The link field (OPENBRAIN-71): the Link button, or Cmd/Ctrl+K, opens it
 * under the toolbar for the selected words. On an existing link it shows
 * the address, with Update link and Remove link. With nothing selected the
 * editor says to select the words first.
 */
export const LinkField = {
  args: {
    blocks: [
      {
        type: "text",
        content:
          'Rods are described on <a href="https://example.org/rods">the rods page</a>, and cones after them.',
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    await wait(100); // the editor mounts and takes the focus
    const link = canvasElement.querySelector(".ProseMirror a");
    if (!link) return;
    const range = document.createRange();
    range.selectNodeContents(link);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    await wait(100); // the editor reads the selection
    [...canvasElement.querySelectorAll(".pe-toolbar button")]
      .find((b) => b.textContent.trim() === "Link")
      ?.click();
  },
};

export const SaveFailed = {
  args: {
    blocks: citedParagraphBlocks,
    error: "The database didn't allow this change.",
  },
};

/** Unsupported markup stays intact and cannot accidentally be saved away. */
export const UnsupportedFormatting = {
  args: { blocks: [{ type: "text", content: "Rods <sub>2</sub>" }] },
};
