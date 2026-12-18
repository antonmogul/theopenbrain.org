import ChapterOutline from "../ChapterOutline.vue";

export default {
  title: "Dashboard/ChapterEditor/ChapterOutline",
  component: ChapterOutline,
  argTypes: { onJump: { action: "jump" }, onAdd: { action: "add" } },
};
export const DesktopNavigation = {
  args: {
    stats: { words: 4407, minutes: 23 },
    sections: [
      "Introduction",
      "Story of the eye",
      "Organization and cell types in the retina",
      "Photoreceptors and phototransduction",
      "Horizontal cells and feedback",
    ].map((title, i) => ({ id: "s" + i, title })),
  },
  decorators: [
    () => ({ template: '<div style="max-width:17rem"><story /></div>' }),
  ],
};
