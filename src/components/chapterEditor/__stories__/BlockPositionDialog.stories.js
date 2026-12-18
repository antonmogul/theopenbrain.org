import BlockPositionDialog from "../BlockPositionDialog.vue";
export default {
  title: "Dashboard/ChapterEditor/BlockPositionDialog",
  component: BlockPositionDialog,
  argTypes: { onMove: { action: "move" }, onClose: { action: "close" } },
};
export const ChoosePosition = {
  args: {
    position: {
      index: 1,
      section: "Introduction",
      options: [
        { index: 0, label: "What happens when light enters the eye?" },
        { index: 1, label: "Seeing starts in our eyes." },
        { index: 2, label: "Signals travel from the retina to the brain." },
      ],
    },
  },
};
