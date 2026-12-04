/*
 * Foundations/ConfirmHost — the one confirm dialog behind askToConfirm().
 *
 * The host is mounted once (App.vue in the app, preview.js here), so these
 * stories never render it themselves: they ask, as a section or a composable
 * would, and show the answer the promise gave.
 */
import { onMounted, ref } from "vue";
import ConfirmHost from "../ConfirmHost.vue";
import Button from "../Button.vue";
import { askToConfirm } from "@/composables/useConfirm";

const asker = (question, { openOnMount = false } = {}) => ({
  components: { Button },
  setup() {
    const answer = ref("");
    async function ask() {
      answer.value = "";
      answer.value = (await askToConfirm(question)) ? "Confirmed" : "Cancelled";
    }
    if (openOnMount) onMounted(ask);
    return { ask, answer, label: question.confirmLabel || "Ask" };
  },
  template: `
    <div style="min-height:260px; padding:24px; display:flex; gap:16px; align-items:center;">
      <Button variant="outline" @click="ask">{{ label }}…</Button>
      <span role="status" style="font-family:var(--font-ui); font-size:var(--ui-size-13);">{{ answer }}</span>
    </div>`,
});

export default {
  title: "Foundations/ConfirmHost",
  component: ConfirmHost,
  parameters: {
    docs: {
      description: {
        component:
          "`askToConfirm(options)` from `@/composables/useConfirm` returns a promise of true or false. It replaced the browser's `confirm()`; a test fails on any browser dialog in `src/`.",
      },
    },
  },
};

const deleteVersion = {
  title: "Delete version 2.0?",
  message: "It has no chapters. This can't be undone.",
  confirmLabel: "Delete version",
};

export const Default = { render: () => asker(deleteVersion) };

export const Open = {
  render: () => asker(deleteVersion, { openOnMount: true }),
};

export const PlainQuestion = {
  render: () =>
    asker(
      {
        title: "Leave without saving?",
        message:
          "Your latest changes didn't save. If you leave now they are lost.",
        confirmLabel: "Leave without saving",
        cancelLabel: "Stay",
        variant: "info",
      },
      { openOnMount: true }
    ),
};
