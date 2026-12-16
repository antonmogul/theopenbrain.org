/*
 * Views/Student/LegalView — the Terms of Use (/terms) and Privacy Policy
 * (/privacy), OPENBRAIN-75. The text and its version live in data/legal.js.
 */
import ViewStoryShell from "@/stories/ViewStoryShell.vue";
import LegalView from "../LegalView.vue";

const story = (doc) => ({
  render: () => ({
    components: { LegalView, ViewStoryShell },
    template: `<ViewStoryShell label="LegalView" path="/${doc}"><LegalView doc="${doc}" /></ViewStoryShell>`,
  }),
});

export default {
  title: "Views/Student/LegalView",
  component: LegalView,
  parameters: { layout: "fullscreen" },
};

export const Terms = story("terms");
export const Privacy = story("privacy");
