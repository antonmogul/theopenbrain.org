/*
 * Foundations/NoticeHost — the one toast behind notify().
 *
 * The host is mounted once (App.vue in the app, preview.js here), so these
 * stories never render it themselves: they call notify(), as a section or a
 * composable would.
 */
import { onMounted } from "vue";
import NoticeHost from "../NoticeHost.vue";
import Button from "../Button.vue";
import { notify } from "@/composables/useNotice";

const NOTICES = {
  plain: () => notify("Link to “Funding deck” copied."),
  action: () =>
    notify("Slide deleted.", {
      action: { label: "Undo", run: () => notify("Slide restored.") },
    }),
  error: () =>
    notify("The version wasn't deleted. Try again.", { error: true }),
  long: () =>
    notify(
      "“The retina, from photoreceptors to ganglion cells” archived. /deck shows the bundled October copy again.",
      { duration: 0 }
    ),
};

const trigger = (first) => ({
  components: { Button },
  setup() {
    onMounted(NOTICES[first]);
    return { NOTICES };
  },
  template: `
    <div style="min-height:220px; padding:24px; display:flex; flex-wrap:wrap; gap:8px; align-content:flex-start;">
      <Button variant="outline" size="sm" @click="NOTICES.plain">Notice</Button>
      <Button variant="outline" size="sm" @click="NOTICES.action">With Undo</Button>
      <Button variant="outline" size="sm" @click="NOTICES.error">Error</Button>
      <Button variant="outline" size="sm" @click="NOTICES.long">Long</Button>
    </div>`,
});

export default {
  title: "Foundations/NoticeHost",
  component: NoticeHost,
  parameters: {
    docs: {
      description: {
        component:
          "`notify(message, { error, action, duration })` from `@/composables/useNotice`. It replaced the browser's `alert()` and the toasts each page drew for itself. A plain notice leaves after 6 s, one with an action after 10 s; an error stays until dismissed.",
      },
    },
  },
};

export const Default = { render: () => trigger("plain") };
export const WithAction = { render: () => trigger("action") };
export const Error = { render: () => trigger("error") };
export const LongMessage = { render: () => trigger("long") };
