<script setup>
import { computed, nextTick, ref, watch } from "vue";
import { jumpToId } from "@/helper/readerJump";
import { useReaderSidebar } from "@/composables/useReaderSidebar";
import { useAuthStore } from "@/stores/auth";
import StudyPanelIcon from "@/components/chapter/sidebar/StudyPanelIcon.vue";
import "@/components/chapter/sidebar/studyPanel.css";

const props = defineProps({
  signedIn: Boolean,
  messages: { type: Array, default: () => [] },
  conversations: { type: Array, default: () => [] },
  busy: Boolean,
  error: { type: String, default: "" },
});
const emit = defineEmits(["send", "retry", "new", "load", "cancel"]);
const draft = ref("");
const log = ref(null);
const flips = ref({});
const answers = ref({});
const historyOpen = ref(false);
const draftBox = ref(null);
// The board's four starters (Figma 3690:6138), shown until the reader has said
// anything and the partner has not offered chips of its own.
const STARTERS = [
  { label: "Make cards", ask: "Make me some flashcards from my highlights." },
  { label: "Quiz me", ask: "Quiz me on what I have read." },
  { label: "Example", ask: "Give me an example from this chapter." },
  { label: "Ask", ask: null },
];
const showStarters = computed(
  () =>
    !props.messages.some((m) => m.role === "user") &&
    !props.messages.some((m) =>
      m.tools?.some((t) => t.name === "suggest_actions")
    )
);
function starter(item) {
  if (item.ask) send(item.ask);
  else draftBox.value?.focus();
}
watch(
  () => props.messages,
  () => {
    flips.value = {};
    answers.value = {};
  }
);
const { close } = useReaderSidebar();
const auth = useAuthStore();
function send(text = draft.value) {
  if (!text.trim() || props.busy) return;
  emit("send", text);
}
// Keep the draft on errors; clear it only after a completed reply.
watch(
  () => props.busy,
  (busy) => {
    if (!busy && !props.error) draft.value = "";
  }
);
watch(
  () => props.messages.map((m) => m.text).join(""),
  async () => {
    const nearEnd =
      !log.value ||
      log.value.scrollHeight - log.value.scrollTop - log.value.clientHeight <
        120;
    await nextTick();
    if (nearEnd && log.value) log.value.scrollTop = log.value.scrollHeight;
  }
);
function citationPath(citation) {
  return `/chapter/${encodeURIComponent(citation.number)}/${encodeURIComponent(citation.chapter)}#${encodeURIComponent(citation.id)}`;
}
function jump(event, citation) {
  if (
    window.location.pathname.endsWith(`/${citation.chapter}`) &&
    jumpToId(citation.id, { flash: true, focus: true })
  ) {
    event.preventDefault();
    if (window.innerWidth < 768) close();
  }
  // Cross-chapter native navigation uses ChapterView's readerJump hash landing.
}
function sourceFor(message, id) {
  return message.citations?.find((c) => c.id === id);
}
function visibleText(text) {
  return (text || "").replace(/\[¶[^\]]+\]/g, "");
}
</script>

<template>
  <div class="study-partner" data-testid="study-partner">
    <header class="sp-heading">
      <span
        class="sp-mascot"
        :class="{ 'is-thinking': busy }"
        aria-hidden="true"
        ><StudyPanelIcon name="book" :size="24"
      /></span>
      <h2>Welcome back</h2>
      <div v-if="signedIn" class="sp-tools">
        <button
          v-if="conversations.length"
          type="button"
          class="sp-icon"
          aria-label="Recent conversations"
          :aria-expanded="historyOpen"
          @click="historyOpen = !historyOpen"
        >
          <StudyPanelIcon name="history" />
        </button>
        <button
          type="button"
          class="sp-new"
          :disabled="busy"
          @click="$emit('new')"
        >
          New
        </button>
      </div>
    </header>
    <div v-if="!signedIn" class="sp-empty">
      <h3>Let’s get to know your reading.</h3>
      <p>
        Sign in to pick up from your highlights, notes and place in the book.
      </p>
      <button type="button" class="sp-primary" @click="auth.openAuth('login')">
        Sign in
      </button>
    </div>
    <template v-else>
      <div v-if="conversations.length && historyOpen" class="sp-history">
        <button
          v-for="conversation in conversations"
          :key="conversation.id"
          type="button"
          :disabled="busy"
          @click="
            $emit('load', conversation.id);
            historyOpen = false;
          "
        >
          {{ conversation.title }}
        </button>
      </div>
      <div
        ref="log"
        class="sp-log"
        role="log"
        aria-label="Study conversation"
        :aria-busy="busy"
      >
        <div v-if="!messages.length && !busy && !error" class="sp-empty">
          <h3>Where shall we start?</h3>
          <p>
            Your partner can help you explore the book, one question at a time.
          </p>
          <button type="button" @click="$emit('retry')">
            Meet your study partner
          </button>
        </div>
        <article
          v-for="(message, mi) in messages"
          :key="mi"
          class="sp-message"
          :class="`sp-message--${message.role}`"
        >
          <span class="sp-speaker">{{
            message.role === "user" ? "You" : "Study partner"
          }}</span>
          <p v-if="message.text" class="sp-text">
            {{ visibleText(message.text) }}
          </p>
          <template v-for="(tool, ti) in message.tools || []" :key="ti">
            <div v-if="tool.name === 'suggest_actions'" class="sp-actions">
              <button
                v-for="action in tool.input.actions"
                :key="action"
                type="button"
                :disabled="busy"
                @click="send(action)"
              >
                {{ action }} <span aria-hidden="true">↗</span>
              </button>
            </div>
            <div v-if="tool.name === 'show_flashcards'" class="sp-cards">
              <p class="sp-note">
                Saved here in your conversation. Tap a card to turn it over.
              </p>
              <div
                v-for="(card, ci) in tool.input.cards"
                :key="ci"
                class="sp-card-wrap"
              >
                <button
                  type="button"
                  class="sp-flip"
                  :aria-pressed="!!flips[`${mi}-${ti}-${ci}`]"
                  @click="
                    flips[`${mi}-${ti}-${ci}`] = !flips[`${mi}-${ti}-${ci}`]
                  "
                >
                  <span class="sp-speaker">{{
                    flips[`${mi}-${ti}-${ci}`] ? "Answer" : `Card ${ci + 1}`
                  }}</span>
                  <span>{{
                    flips[`${mi}-${ti}-${ci}`] ? card.back : card.front
                  }}</span>
                  <small>{{
                    flips[`${mi}-${ti}-${ci}`]
                      ? "Back to question"
                      : "Turn over"
                  }}</small>
                </button>
                <a
                  v-if="sourceFor(message, card.sourceParagraphId)"
                  class="sp-source"
                  :href="
                    citationPath(sourceFor(message, card.sourceParagraphId))
                  "
                  @click="
                    jump($event, sourceFor(message, card.sourceParagraphId))
                  "
                  >Read the source ↗</a
                >
              </div>
            </div>
            <div v-if="tool.name === 'show_quiz'" class="sp-quiz">
              <p class="sp-note">
                Practice, not a graded course quiz. Choose an answer to reveal
                the explanation.
              </p>
              <fieldset
                v-for="(question, qi) in tool.input.questions"
                :key="qi"
              >
                <legend>{{ qi + 1 }}. {{ question.question }}</legend>
                <button
                  v-for="(option, oi) in question.options"
                  :key="oi"
                  type="button"
                  :disabled="answers[`${mi}-${ti}-${qi}`] !== undefined"
                  :class="{ 'is-chosen': answers[`${mi}-${ti}-${qi}`] === oi }"
                  @click="answers[`${mi}-${ti}-${qi}`] = oi"
                >
                  {{ option }}
                </button>
                <div
                  v-if="answers[`${mi}-${ti}-${qi}`] !== undefined"
                  class="sp-reveal"
                  role="status"
                >
                  <strong>{{
                    answers[`${mi}-${ti}-${qi}`] === question.correctIndex
                      ? "You’ve got it."
                      : "Worth another look."
                  }}</strong>
                  <p>
                    {{ question.options[question.correctIndex] }} —
                    {{ question.explanation }}
                  </p>
                  <a
                    v-if="sourceFor(message, question.sourceParagraphId)"
                    :href="
                      citationPath(
                        sourceFor(message, question.sourceParagraphId)
                      )
                    "
                    @click="
                      jump(
                        $event,
                        sourceFor(message, question.sourceParagraphId)
                      )
                    "
                    >Read the source ↗</a
                  >
                </div>
              </fieldset>
            </div>
          </template>
          <nav
            v-if="
              message.citations?.length &&
              !message.tools?.some((t) =>
                ['show_quiz', 'show_flashcards'].includes(t.name)
              )
            "
            class="sp-sources"
            aria-label="Sources in the book"
          >
            <a
              v-for="citation in message.citations"
              :key="citation.id"
              :href="citationPath(citation)"
              @click="jump($event, citation)"
              >§ {{ citation.title }} ↗</a
            >
          </nav>
        </article>
        <p v-if="busy" class="sp-note" role="status">
          Checking the book…
          <button type="button" @click="$emit('cancel')">Cancel</button>
        </p>
      </div>
      <div v-if="error" class="sp-error" role="alert">
        <p>{{ error }}</p>
        <button type="button" :disabled="busy" @click="$emit('retry')">
          Try again
        </button>
      </div>
      <div v-if="showStarters && !busy" class="sp-starters">
        <button
          v-for="item in STARTERS"
          :key="item.label"
          type="button"
          @click="starter(item)"
        >
          {{ item.label }}
        </button>
      </div>
      <form class="sp-compose" @submit.prevent="send()">
        <label for="study-question" class="sr-only">Ask about the book</label>
        <textarea
          id="study-question"
          ref="draftBox"
          v-model="draft"
          maxlength="4000"
          rows="2"
          placeholder="Ask about this passage"
          :disabled="busy"
          @keydown.enter.exact.prevent="send()"
        ></textarea>
        <button
          class="sp-send"
          type="submit"
          aria-label="Ask"
          :disabled="busy || !draft.trim()"
        >
          <StudyPanelIcon name="send" />
        </button>
      </form>
      <p class="sp-footnote">
        Stays inside the book. Follow the sources to check an answer.
      </p>
    </template>
  </div>
</template>

<style scoped>
.study-partner {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  color: rgb(var(--sp-ink, var(--color-ink)));
  font-family: var(--font-body);
  background: transparent;
}
.sp-heading {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 18px 0;
}
.sp-heading h2 {
  margin: 0;
  font-size: var(--ui-size-20);
  font-weight: 400;
  line-height: 29px;
}
.sp-footnote,
.sp-note {
  font-size: 12px;
  line-height: 1.5;
  color: rgb(var(--sp-meta, var(--color-mute)));
}
.sp-mascot {
  display: flex;
  flex: none;
}
.is-thinking {
  animation: sp-think 1.8s ease-in-out infinite;
}
@keyframes sp-think {
  50% {
    transform: rotate(8deg) translateY(-2px);
  }
}
.sp-tools {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-left: auto;
}
.sp-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  background: none;
  border: 0;
}
button,
a {
  touch-action: manipulation;
}
button {
  cursor: pointer;
  font: inherit;
}
button:disabled {
  opacity: 0.55;
  cursor: default;
}
button:focus-visible,
a:focus-visible,
textarea:focus-visible {
  outline: 2px solid rgb(var(--sp-ink, var(--color-ink)));
  outline-offset: 3px;
}
.sp-new,
.sp-history button,
.sp-error button,
.sp-note button {
  min-height: 36px;
  text-decoration: underline;
  font-size: 12px;
}
.sp-history {
  display: grid;
  max-height: 140px;
  margin: 4px 18px 0;
  overflow: auto;
  border-top: 1px solid rgb(var(--sp-ink, var(--color-ink)));
  border-bottom: 1px solid rgb(var(--sp-ink, var(--color-ink)));
}
.sp-history button {
  text-align: left;
}
.sp-log {
  flex: 1;
  min-height: 0;
  overflow: auto;
  overscroll-behavior: contain;
  padding: 14px 18px;
}
.sp-message {
  margin-bottom: 24px;
}
.sp-message--user {
  margin-left: 24px;
  padding: 12px;
  background: rgb(var(--sp-field, var(--color-line)));
}
.sp-speaker {
  display: block;
  font-family: var(--font-mono);
  text-transform: uppercase;
  font-size: 10px;
  letter-spacing: 0.08em;
  color: rgb(var(--sp-meta, var(--color-mute)));
  margin-bottom: 7px;
}
.sp-message--assistant .sp-speaker {
  /* the board's greeting has no speaker label; it is read, not attributed */
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}
.sp-message--assistant > .sp-text {
  color: rgb(var(--sp-meta, var(--color-mute)));
  font-size: var(--ui-size-15);
  line-height: 22.5px;
}
.sp-text {
  hyphens: none;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font-size: 15px;
  line-height: 1.55;
  margin: 0;
}
.sp-actions,
.sp-starters {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 16px;
}
.sp-starters {
  margin: 0;
  padding: 0 18px 12px;
}
.sp-actions button,
.sp-starters button {
  display: inline-flex;
  gap: 8px;
  align-items: center;
  min-height: 32px;
  padding: 0 12px;
  background: transparent;
  border: 1px solid rgb(var(--sp-ink, var(--color-ink)));
  border-radius: 0;
  font-family: var(--font-mono);
  font-size: var(--ui-size-12);
  font-weight: 500;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
.sp-actions button:hover:not(:disabled),
.sp-starters button:hover:not(:disabled) {
  background: rgb(var(--sp-select, var(--color-line)));
  color: rgb(var(--sp-select-ink, var(--color-ink)));
}
.sp-empty {
  padding: 24px 18px;
}
.sp-empty h3 {
  font-size: 22px;
  line-height: 1.25;
  font-family: var(--font-display);
}
.sp-empty p {
  margin: 12px 0 20px;
  line-height: 1.5;
}
.sp-compose {
  position: relative;
  margin: 0 18px 4px;
  height: 96px;
  border: 1px solid rgb(var(--sp-ink, var(--color-ink)));
}
.sp-compose textarea {
  width: 100%;
  height: 100%;
  resize: none;
  padding: 12px 44px 12px 12px;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: var(--ui-size-15);
  line-height: 22px;
}
.sp-compose textarea::placeholder {
  color: rgb(var(--sp-quiet, var(--color-mute)));
}
.sp-compose textarea:focus-visible {
  outline-offset: -3px;
}
.sp-send {
  position: absolute;
  right: 8px;
  bottom: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  background: none;
  border: 0;
  color: inherit;
}
.sp-primary {
  font-size: 14px;
  padding: 10px 16px;
  min-height: 44px;
  background: rgb(var(--sp-select, var(--color-ink)));
  color: rgb(var(--sp-select-ink, var(--color-paper)));
  border: 1px solid rgb(var(--sp-ink, var(--color-ink)));
}
.sp-footnote {
  margin: 0;
  padding: 4px 18px 12px;
  font-size: var(--ui-size-10);
}
.sp-error {
  padding: 12px 18px;
  border-top: 1px solid rgb(var(--sp-ink, var(--color-line)) / 0.25);
  font-size: 13px;
}
.sp-flip {
  width: 100%;
  min-height: 160px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 14px;
  padding: 20px;
  border: 1px solid rgb(var(--color-ink));
  background: rgb(var(--color-chapter) / 0.05);
  font-size: 16px;
  line-height: 1.45;
  text-align: left;
}
.sp-flip small {
  font: 11px var(--font-mono);
}
.sp-card-wrap {
  margin: 14px 0;
}
.sp-source,
.sp-sources a,
.sp-reveal a {
  display: inline-block;
  padding: 10px 0;
  font-size: 12px;
  text-decoration: underline;
}
.sp-sources {
  display: flex;
  flex-wrap: wrap;
  column-gap: 12px;
}
.sp-quiz fieldset {
  margin: 20px 0;
  padding: 12px;
  border: 1px solid rgb(var(--sp-ink, var(--color-line)) / 0.25);
}
.sp-quiz legend {
  padding: 0 4px;
  font-size: 15px;
  line-height: 1.5;
}
.sp-quiz fieldset > button {
  display: block;
  width: 100%;
  text-align: left;
  min-height: 44px;
  border: 1px solid rgb(var(--sp-ink, var(--color-line)) / 0.25);
  padding: 8px;
  margin: 6px 0;
  font-size: 13px;
}
.sp-quiz .is-chosen {
  border-color: rgb(var(--color-ink));
  opacity: 1;
}
.sp-reveal {
  margin-top: 12px;
  font-size: 13px;
  line-height: 1.5;
}
@media (prefers-reduced-motion: reduce) {
  :global(html:not([data-reduce-motion="0"])) .is-thinking {
    animation: none;
  }
}
:global([data-reduce-motion="1"]) .is-thinking {
  animation: none;
}
</style>
