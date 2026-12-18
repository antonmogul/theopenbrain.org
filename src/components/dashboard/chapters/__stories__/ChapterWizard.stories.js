import ChapterWizard from "../ChapterWizard.vue";

export default {
  title: "Dashboard/Chapters/ChapterWizard",
  component: ChapterWizard,
  parameters: {
    auth: { authenticated: true, role: "creator" },
    api: { "modules?": [{ order_index: 3 }] },
  },
  args: { userId: "creator" },
};

export const NewChapter = {};
export const ManualOrder = {
  parameters: {
    api: {
      "modules?": () => Promise.reject(new Error("Chapter list unavailable")),
    },
  },
};
