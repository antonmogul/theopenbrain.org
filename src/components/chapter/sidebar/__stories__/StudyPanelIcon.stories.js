/*
 * Chapter/ReaderShell/StudyPanelIcon — the Study panel's 16px icon set.
 */
import StudyPanelIcon from "../StudyPanelIcon.vue";

const NAMES = [
  "more",
  "dock",
  "moon",
  "sun",
  "minimise",
  "search",
  "trash",
  "send",
  "history",
  "book",
  "help",
  "plus",
  "out",
  "close",
];

export default {
  title: "Chapter/ReaderShell/StudyPanelIcon",
  component: StudyPanelIcon,
  tags: ["autodocs"],
  args: { name: "moon", size: 16 },
  argTypes: {
    name: { control: "select", options: NAMES },
    size: { control: "number" },
  },
};

export const Default = {};

/** Every icon, on the panel's light and night grounds. */
export const All = {
  render: () => ({
    components: { StudyPanelIcon },
    setup: () => ({ NAMES }),
    template: `<div>
      <div v-for="theme in ['light','night']" :key="theme" :data-panel-theme="theme"
        style="display:flex;gap:18px;padding:16px;">
        <StudyPanelIcon v-for="n in NAMES" :key="n" :name="n" :title="n" />
      </div>
    </div>`,
  }),
};
