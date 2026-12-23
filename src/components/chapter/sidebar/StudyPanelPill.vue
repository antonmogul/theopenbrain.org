<script setup>
/*
 * The panel folded away (Study panel v3, Figma 3692:6258 "Small", 3692:6267
 * "Small hover"): a round book button that opens the panel again, and, on
 * hover or focus, a 320px pill with a quick-note field. A quick note is a
 * plain note, saved through the same notes the Notebook lists.
 */
import { inject, ref } from "vue";
import StudyPanelIcon from "./StudyPanelIcon.vue";
import "./studyPanel.css";

defineProps({
  theme: { type: String, default: "light" },
  // Where the pill sits: the panel's own corner, set by the parent.
  placeholder: { type: String, default: "Quick note" },
});
const emit = defineEmits(["restore"]);

const notesCtx = inject("notes", null);
const draft = ref("");
const saving = ref(false);
const failed = ref(false);

async function saveQuickNote() {
  const content = draft.value.trim();
  if (!content || !notesCtx?.createNote || saving.value) return;
  saving.value = true;
  failed.value = false;
  try {
    await notesCtx.createNote({ content });
    draft.value = "";
  } catch (e) {
    failed.value = true;
    console.error("StudyPanelPill: Error saving note:", e);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <div
    class="study-pill"
    :data-panel-theme="theme"
    data-testid="study-panel-pill"
  >
    <form
      v-if="notesCtx?.createNote"
      class="quick"
      @submit.prevent="saveQuickNote"
    >
      <label class="sr-only" for="study-pill-note">Quick note</label>
      <input
        id="study-pill-note"
        v-model="draft"
        type="text"
        :placeholder="placeholder"
        autocomplete="off"
        maxlength="1000"
      />
      <button
        type="submit"
        class="go"
        aria-label="Save note"
        :disabled="!draft.trim() || saving"
      >
        <StudyPanelIcon name="send" />
      </button>
    </form>
    <p v-if="failed" class="sr-only" role="alert">The note didn’t save.</p>
    <button
      type="button"
      class="go restore"
      aria-label="Restore the study panel"
      @click="emit('restore')"
    >
      <StudyPanelIcon name="out" />
    </button>
    <button
      type="button"
      class="open"
      aria-label="Open the study panel"
      @click="emit('restore')"
    >
      <StudyPanelIcon name="book" :size="22" />
    </button>
  </div>
</template>

<script>
export default { name: "StudyPanelPill" };
</script>

<style scoped>
.study-pill {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  height: 48px;
  min-width: 46px;
  max-width: 46px;
  overflow: hidden;
  border: 1px solid rgb(var(--sp-ink));
  border-radius: 24px;
  box-shadow: 0 10px 15px rgb(0 0 0 / 0.16);
  transition: max-width 0.2s ease;
}
.study-pill:hover,
.study-pill:focus-within {
  max-width: 320px;
}
.study-pill:not(:hover):not(:focus-within) .quick {
  display: none;
}
.study-pill:not(:hover):not(:focus-within) .restore {
  display: none;
}
.restore {
  margin-left: 4px;
}
.quick {
  display: flex;
  align-items: center;
  flex: 1;
  min-width: 0;
  margin-left: 10px;
  padding: 0 4px 0 12px;
  height: 28px;
  border-radius: 14px;
  background: rgb(var(--sp-field));
}
.quick input {
  flex: 1;
  min-width: 0;
  background: transparent;
  border: 0;
  color: inherit;
  font-family: var(--font-body);
  font-size: var(--ui-size-12);
}
.quick input::placeholder {
  color: rgb(var(--sp-quiet-field));
}
.quick input:focus-visible {
  outline: none;
}
.quick:focus-within {
  outline: 2px solid rgb(var(--sp-ink));
}
.go,
.open {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  background: none;
  border: 0;
  color: inherit;
  cursor: pointer;
}
.go {
  width: 24px;
  height: 24px;
}
.go:disabled {
  opacity: 0.4;
  cursor: default;
}
.open {
  width: 44px;
  height: 46px;
}
.open:focus-visible {
  outline: 2px solid rgb(var(--sp-ink));
  outline-offset: -4px;
  border-radius: 50%;
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}
@media (prefers-reduced-motion: reduce) {
  :root:not([data-reduce-motion="0"]) .study-pill {
    transition: none;
  }
}
@media (pointer: coarse) {
  .study-pill {
    max-width: 320px;
  }
  .study-pill:not(:hover):not(:focus-within) .quick,
  .study-pill:not(:hover):not(:focus-within) .restore {
    display: flex;
  }
}
</style>
