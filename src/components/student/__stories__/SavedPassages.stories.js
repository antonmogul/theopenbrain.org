import SavedPassages from "../SavedPassages.vue";
import { savedRows, paged } from "@/stories/dashboardFixtures.mjs";

export default {
  title: "Student/Dashboard Cards/SavedPassages",
  component: SavedPassages,
  parameters: {
    auth: { authenticated: true, role: "student" },
    api: {
      "highlights?": paged(savedRows.highlights),
      "notes?": paged(savedRows.notes),
    },
  },
};
export const Highlights = {};
export const Notes = { args: { notes: true } };
export const Preview = { args: { preview: true } };
export const Empty = { parameters: { api: { "highlights?": [] } } };
