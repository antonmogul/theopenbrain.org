<script setup>
// The notes panel beside a lecture's slides (OPENBRAIN-59): one note per
// slide, saved as the student types. It says where the slide came from in
// the book, because that is where the note will be waiting afterwards.
//
// It owns no data: the text, its save state and where the slide came from
// are props, so stories and tests need no network.
import { computed, ref, watch } from "vue";
import { formatLectureDate } from "@/composables/useLectureSessions";

const props = defineProps({
  // { title, heldOn }
  lecture: { type: Object, required: true },
  // The slide on screen: { id, label }.
  slide: { type: Object, default: null },
  index: { type: Number, default: 0 },
  count: { type: Number, default: 0 },
  // The note on this slide (v-model).
  modelValue: { type: String, default: "" },
  // "saved" | "pending" | "saving" | "error" | undefined (nothing typed yet)
  state: { type: String, default: "" },
  error: { type: String, default: "" },
  signedIn: { type: Boolean, default: false },
  // Where the slide came from: { chapter, section, to } (`to` a route, or
  // null when the chapter can't be linked), or null for a slide of the
  // teacher's own.
  source: { type: Object, default: null },
  // Which slides have a note, by index.
  noted: { type: Array, default: () => [] },
  maxLength: { type: Number, default: 20000 },
});
const emit = defineEmits([
  "update:modelValue",
  "sign-in",
  "retry",
  "go",
  "leave",
]);

const box = ref(null);
const date = computed(() => formatLectureDate(props.lecture?.heldOn));
const number = (i) => String(i + 1).padStart(2, "0");

const stateText = computed(() => {
  if (props.state === "error") return props.error || "Not saved.";
  if (props.state === "saving" || props.state === "pending") return "Saving…";
  if (props.state === "saved")
    return props.modelValue.trim() ? "Saved" : "Note removed";
  return "";
});

const sourceText = computed(() => {
  const s = props.source;
  if (!s) return "";
  return [s.chapter, s.section].filter(Boolean).join(" · ");
});

const notedCount = computed(() => props.noted.filter(Boolean).length);

// A new slide starts at the top of its note.
watch(
  () => props.slide?.id,
  () => {
    if (box.value) box.value.scrollTop = 0;
  }
);
</script>

<template>
  <aside class="lnp" aria-label="Your lecture notes">
    <header class="lnp__head">
      <p class="lnp__kicker">
        Lecture<template v-if="date"> · {{ date }}</template>
      </p>
      <h1 class="lnp__title">{{ lecture.title }}</h1>
    </header>

    <nav v-if="count > 1" class="lnp__slides" aria-label="Slides">
      <button
        v-for="i in count"
        :key="i"
        type="button"
        class="lnp__dot"
        :class="{ 'is-on': i - 1 === index, 'has-note': noted[i - 1] }"
        :aria-current="i - 1 === index ? 'true' : undefined"
        :aria-label="`Slide ${i}${noted[i - 1] ? ', has a note' : ''}`"
        @click="emit('go', i - 1)"
      >
        {{ i }}
      </button>
    </nav>

    <div v-if="slide" class="lnp__body">
      <div class="lnp__slide">
        <span class="lnp__number"
          >{{ number(index) }} / {{ number(count - 1) }}</span
        >
        <span class="lnp__label">{{ slide.label }}</span>
      </div>

      <p v-if="source" class="lnp__source" data-testid="lnp-source">
        <span class="lnp__source-from">From the book</span>
        <span class="lnp__source-text">{{ sourceText }}</span>
        <router-link
          v-if="source.to"
          :to="source.to"
          class="lnp__link"
          @click="emit('leave')"
          >Open in the chapter →</router-link
        >
      </p>

      <template v-if="signedIn">
        <label class="lnp__field-label" for="lnp-note"
          >Your note on this slide</label
        >
        <textarea
          id="lnp-note"
          ref="box"
          class="lnp__box"
          :value="modelValue"
          :maxlength="maxLength"
          rows="6"
          placeholder="Write as you listen. Notes save by themselves."
          data-testid="lnp-note"
          @input="emit('update:modelValue', $event.target.value)"
        ></textarea>
        <div class="lnp__foot">
          <p
            class="lnp__state"
            :class="{ 'is-error': state === 'error' }"
            role="status"
            data-testid="lnp-state"
          >
            {{ stateText }}
          </p>
          <button
            v-if="state === 'error'"
            type="button"
            class="lnp__retry"
            @click="emit('retry')"
          >
            Try again
          </button>
        </div>
        <p class="lnp__hint">
          Only you can see your notes.
          <template v-if="source">
            This one will also be in the chapter, beside the paragraph the slide
            came from.
          </template>
        </p>
        <p v-if="notedCount" class="lnp__hint">
          {{ notedCount }} of {{ count }} slides have a note.
        </p>
      </template>

      <div v-else class="lnp__signin" data-testid="lnp-signin">
        <p>
          Sign in to take notes on these slides. Your notes are private, and
          they will be waiting in the chapter beside the paragraphs the slides
          came from.
        </p>
        <button type="button" class="lnp__button" @click="emit('sign-in')">
          Sign in to take notes
        </button>
      </div>
    </div>
  </aside>
</template>

<style scoped>
.lnp {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-height: 0;
  height: 100%;
  padding: 20px 20px 24px;
  overflow-y: auto;
  overscroll-behavior: contain;
  background: rgb(var(--color-paper));
  color: rgb(var(--color-ink));
  font-family: var(--font-ui);
}
.lnp__head {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.lnp__kicker {
  margin: 0;
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: rgb(var(--color-mute));
}
.lnp__title {
  margin: 0;
  font-size: var(--ui-size-18);
  font-weight: 500;
  line-height: 1.25;
}

.lnp__slides {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.lnp__dot {
  position: relative;
  min-width: 28px;
  height: 28px;
  padding: 0 4px;
  border: 1px solid rgb(var(--color-line));
  border-radius: var(--radius-control);
  background: transparent;
  color: rgb(var(--color-mute));
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  cursor: pointer;
}
.lnp__dot:hover {
  color: rgb(var(--color-ink));
  border-color: rgb(var(--color-ink) / 0.4);
}
.lnp__dot.is-on {
  border-color: rgb(var(--color-ink));
  background: rgb(var(--color-ink));
  color: rgb(var(--color-paper));
}
.lnp__dot.has-note::after {
  content: "";
  position: absolute;
  top: 3px;
  right: 3px;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: rgb(var(--color-accent));
}
.lnp__dot:focus-visible,
.lnp__button:focus-visible,
.lnp__retry:focus-visible,
.lnp__link:focus-visible {
  outline: 2px solid rgb(var(--color-accent));
  outline-offset: 2px;
}

.lnp__body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: 0;
  padding-top: 16px;
  border-top: 1px solid rgb(var(--color-line));
}
.lnp__slide {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 10px;
}
.lnp__number {
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  letter-spacing: 0.06em;
  color: rgb(var(--color-mute));
}
.lnp__label {
  font-size: var(--ui-size-15);
  font-weight: 500;
  line-height: 1.3;
}
.lnp__source {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  padding: 8px 10px;
  border-left: 3px solid rgb(var(--color-accent));
  background: rgb(var(--color-accent) / 0.06);
  font-size: var(--ui-size-13);
  line-height: 1.4;
}
.lnp__source-from {
  font-family: var(--font-mono);
  font-size: var(--ui-size-10);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: rgb(var(--color-mute));
}
.lnp__link {
  align-self: flex-start;
  color: rgb(var(--color-accent));
  text-decoration: underline;
  text-underline-offset: 2px;
}

.lnp__field-label {
  font-size: var(--ui-size-12);
  color: rgb(var(--color-mute));
}
.lnp__box {
  flex: 1 1 auto;
  width: 100%;
  min-height: 132px;
  padding: 10px 12px;
  border: 1px solid rgb(var(--color-line));
  border-radius: var(--radius-control);
  background: rgb(var(--color-bg));
  color: rgb(var(--color-ink));
  font-family: var(--font-ui);
  /* 16px: iOS zooms the page into a smaller text box on focus. */
  font-size: var(--ui-size-16);
  line-height: 1.5;
  resize: vertical;
}
.lnp__box:focus {
  outline: 2px solid rgb(var(--color-accent));
  outline-offset: 1px;
}
.lnp__foot {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 20px;
}
.lnp__state {
  margin: 0;
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  letter-spacing: 0.04em;
  color: rgb(var(--color-mute));
}
.lnp__state.is-error {
  color: rgb(var(--color-accent));
}
.lnp__retry {
  padding: 0;
  border: 0;
  background: none;
  color: rgb(var(--color-ink));
  font-family: var(--font-ui);
  font-size: var(--ui-size-12);
  text-decoration: underline;
  cursor: pointer;
}
.lnp__hint {
  margin: 0;
  font-size: var(--ui-size-12);
  line-height: 1.45;
  color: rgb(var(--color-mute));
}

.lnp__signin {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 12px;
  font-size: var(--ui-size-14);
  line-height: 1.5;
}
.lnp__signin p {
  margin: 0;
}
.lnp__button {
  min-height: 40px;
  padding: 0 16px;
  border: 1px solid rgb(var(--color-ink));
  border-radius: var(--radius-control);
  background: rgb(var(--color-ink));
  color: rgb(var(--color-paper));
  font-family: var(--font-ui);
  font-size: var(--ui-size-14);
  cursor: pointer;
}
.lnp__button:hover {
  background: rgb(var(--color-ink) / 0.85);
}

@media print {
  .lnp {
    display: none;
  }
}
</style>
