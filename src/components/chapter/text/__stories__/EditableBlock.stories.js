/*
 * Chapter/Text/EditableBlock — a paragraph or heading that creators can edit
 * in place (TipTap). Read-only for everyone else. The `tag` prop chooses the
 * element the content renders as when not editing.
 */
import EditableBlock from "../EditableBlock.vue";
import { proseFrame } from "../../__stories__/chapterFixtures";

const CONTENT =
  "Horizontal cells pool photoreceptor signals to help form antagonistic surrounds.";

export default {
  title: "Chapter/Text/EditableBlock",
  component: EditableBlock,
  tags: ["autodocs"],
  parameters: { layout: "fullscreen" },
  args: {
    content: CONTENT,
    paragraphId: "horizontal-cells-1",
    isCreator: false,
    tag: "p",
    className: "",
  },
  argTypes: {
    content: { control: "text", description: "HTML content." },
    paragraphId: { control: "text" },
    isCreator: {
      control: "boolean",
      description: "Shows the edit affordance and enables the inline editor.",
    },
    tag: { control: "select", options: ["p", "h1", "h2", "h3", "span"] },
    className: { control: "text" },
  },
  render: proseFrame(EditableBlock),
};

/** What a reader sees: plain content, no edit affordance. */
export const Default = {};

/** A creator hovering the block gets the pencil; clicking it opens the editor. */
export const Creator = {
  args: { isCreator: true },
  parameters: { auth: { role: "creator" } },
};

/** Section titles are editable too — the tag switches the rendered element. */
export const HeadingCreator = {
  args: {
    isCreator: true,
    tag: "h2",
    content: "Retinal circuits",
    paragraphId: "section-title-retinal-circuits",
  },
  parameters: { auth: { role: "creator" } },
};

// Actual section rows store a plain title. Only label and text controls
// should be offered. Rich fragments (below) retain the legacy Link field.
export const SectionTitle = {
  ...HeadingCreator,
  args: { ...HeadingCreator.args, plainTitle: true, onSave: async () => {} },
  play: async ({ canvasElement }) => {
    canvasElement.querySelector(".edit-indicator")?.click();
  },
};

/**
 * A title's link: the address is typed into a field under the block, as in
 * the chapter editor (OPENBRAIN-74; it was a browser prompt). The story opens
 * the editor, selects the title and presses Link.
 */
export const LinkField = {
  ...HeadingCreator,
  play: async ({ canvasElement }) => {
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    canvasElement.querySelector(".edit-indicator")?.click();
    await wait(150); // the editor mounts and takes the focus
    const text = canvasElement.querySelector(".ProseMirror");
    if (!text) return;
    const range = document.createRange();
    range.selectNodeContents(text);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    await wait(100); // the editor reads the selection
    canvasElement
      .querySelector('.editable-toolbar button[aria-label="Link"]')
      ?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
  },
};

/** A creator facing an empty block — the layout must not collapse. */
export const EmptyContent = {
  args: { isCreator: true, content: "" },
  parameters: { auth: { role: "creator" } },
};
