import ChapterFinder from "../ChapterFinder.vue";

export default {
  title: "Dashboard/ChapterEditor/ChapterFinder",
  component: ChapterFinder,
  argTypes: { onJump: { action: "jump" } },
};

export const FindAPassage = {
  render: (args) => ({
    components: { ChapterFinder },
    setup() {
      const sections = [
        { id: "start", title: "Introduction" },
        { id: "vision", title: "The visual system" },
      ];
      const rows = new Map([
        [
          "start",
          [
            {
              id: "one",
              content_text: "Visual signals travel from the eye to the brain.",
            },
          ],
        ],
        [
          "vision",
          [
            {
              id: "two",
              content_text: "How do the cells of the retina respond to light?",
              animation_id: "cells",
            },
          ],
        ],
      ]);
      const media = new Map([["cells", { title: "Photoreceptors" }]]);
      return { args, sections, rows, media };
    },
    template:
      '<ChapterFinder v-bind="args" :sections="sections" :rows="rows" :media="media" />',
  }),
};
