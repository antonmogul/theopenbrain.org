<script setup>
/*
 * Study mode (Study panel v3, Figma 3690:6138): a segmented CHAT / FLASHCARDS
 * bar over the study partner or the chapter's flashcards. Chat stays mounted
 * (v-show) so a conversation survives a trip to the cards; the cards load
 * when first opened.
 */
import { computed } from "vue";
import { useStudyPanel } from "@/composables/useStudyPanel";
import ChatTab from "./ChatTab.vue";
import StudyFlashcards from "./StudyFlashcards.vue";
import "./studyPanel.css";

defineProps({
  moduleId: { type: String, default: null },
  // The study partner can be switched off (helper/studyPartner); the cards stay.
  chat: { type: Boolean, default: true },
});

const { studyView, setStudyView } = useStudyPanel();
const view = computed(() => studyView.value);
</script>

<template>
  <div class="study-tab">
    <div class="sub-bar">
      <div v-if="chat" class="segments" role="group" aria-label="Study">
        <button
          type="button"
          class="segment"
          :class="{ active: view === 'chat' }"
          :aria-pressed="view === 'chat'"
          @click="setStudyView('chat')"
        >
          Chat
        </button>
        <button
          type="button"
          class="segment"
          :class="{ active: view === 'cards' }"
          :aria-pressed="view === 'cards'"
          @click="setStudyView('cards')"
        >
          Flashcards
        </button>
      </div>
    </div>
    <div class="study-body">
      <ChatTab v-if="chat" v-show="view === 'chat'" :module-id="moduleId" />
      <StudyFlashcards v-if="view === 'cards' || !chat" :module-id="moduleId" />
    </div>
  </div>
</template>

<script>
export default { name: "StudyTab" };
</script>

<style scoped>
.study-tab {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}
.sub-bar {
  display: flex;
  align-items: center;
  height: 42px;
  padding: 0 18px;
  flex: none;
}
.sub-bar:empty {
  display: none;
}
.segments {
  display: flex;
  height: 32px;
  border: 1px solid rgb(var(--sp-ink));
}
.segment {
  min-width: 88px;
  padding: 0 12px;
  background: transparent;
  border: 0;
  color: inherit;
  font-family: var(--font-mono);
  font-size: var(--ui-size-12);
  font-weight: 500;
  line-height: 16px;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  cursor: pointer;
}
.segment + .segment {
  border-left: 1px solid rgb(var(--sp-ink));
}
.segment.active {
  background: rgb(var(--sp-select));
  color: rgb(var(--sp-select-ink));
}
.segment:focus-visible {
  outline: 2px solid rgb(var(--sp-ink));
  outline-offset: 2px;
}
.study-body {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.study-body > * {
  flex: 1;
  min-height: 0;
}
@media (pointer: coarse) {
  .segment {
    min-height: 32px;
  }
}
</style>
