<script setup>
import { computed } from "vue";
import Button from "@/components/dashboard/shared/Button.vue";
import { publicAsset } from "@/helper/publicAsset.mjs";
// Quiz "intro" screen (#16 split). Presentational: shows quiz metadata before
// the attempt starts. The parent QuizView owns quiz state and the timer.
//
// A quiz that can be taken once and has been (OPENBRAIN-73) shows the score
// that stands in place of Start: `taken` is that attempt
// ({ score, passed, completed_at }), or {} when only the fact is known.
const props = defineProps({
  quiz: { type: Object, required: true },
  taken: { type: Object, default: null },
  cover: {
    type: String,
    default: () =>
      publicAsset("/publicAssets/images/attention-matisse-reader.jpg"),
  },
});

defineEmits(["exit", "start"]);

const once = computed(() => props.quiz?.allow_multiple_attempts === false);
const takenOn = computed(() => {
  const at = props.taken?.completed_at;
  const date = at ? new Date(at) : null;
  return date && !Number.isNaN(date.getTime())
    ? date.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : "";
});
const hasScore = computed(() => typeof props.taken?.score === "number");
</script>

<template>
  <div class="intro-container">
    <div class="intro-layout">
      <div class="intro-art"><img :src="cover" alt="" /></div>
      <div class="intro-card">
        <p class="quiz-eyebrow">Quiz</p>

        <h1 class="quiz-title">{{ quiz.title }}</h1>

        <p v-if="quiz.description" class="quiz-description">
          {{ quiz.description }}
        </p>

        <div class="quiz-meta">
          <div class="meta-item">
            <span class="meta-value">{{
              quiz.quiz_questions?.length || 0
            }}</span>
            <span class="meta-label">{{
              quiz.quiz_questions?.length === 1 ? "Question" : "Questions"
            }}</span>
          </div>
          <div v-if="quiz.time_limit_minutes" class="meta-item">
            <span class="meta-value">{{ quiz.time_limit_minutes }}</span>
            <span class="meta-label">{{
              quiz.time_limit_minutes === 1 ? "Minute" : "Minutes"
            }}</span>
          </div>
          <div class="meta-item">
            <span class="meta-value">{{ quiz.passing_score ?? 70 }}%</span>
            <span class="meta-label">to pass</span>
          </div>
        </div>

        <p v-if="!taken && quiz.instructions" class="quiz-instructions">
          {{ quiz.instructions }}
        </p>
        <div
          v-if="taken"
          class="quiz-taken"
          role="status"
          data-testid="quiz-taken"
        >
          <p class="taken-title">You have already taken this quiz</p>
          <p v-if="hasScore" class="taken-score">
            Your score: <strong>{{ Math.round(taken.score) }}%</strong>
            <span>
              · {{ taken.passed ? "passed" : "not passed"
              }}<template v-if="takenOn"> · {{ takenOn }}</template></span
            >
          </p>
          <p class="taken-note">It can be taken once, so this score stands.</p>
        </div>
        <p
          v-else-if="!quiz.quiz_questions?.length"
          role="status"
          class="quiz-once"
        >
          No questions are available yet.
        </p>
        <p v-else-if="once" class="quiz-once" data-testid="quiz-once">
          You can take this quiz once.
        </p>

        <div class="intro-actions">
          <Button
            v-if="taken || !quiz.quiz_questions?.length"
            @click="$emit('exit')"
            variant="solid"
            data-testid="taken-back"
          >
            Back to my dashboard
          </Button>
          <template v-else>
            <Button @click="$emit('exit')" variant="outline">Cancel</Button>
            <Button
              @click="$emit('start')"
              variant="solid"
              data-testid="start-quiz"
            >
              Start quiz →
            </Button>
          </template>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.intro-container {
  min-height: calc(100svh - 2rem);
  display: grid;
  place-items: center;
  padding-block: clamp(0.5rem, 4vw, 4rem);
  container-type: inline-size;
}
.intro-layout {
  width: min(100%, 61rem);
  display: grid;
  grid-template-columns: 0.8fr minmax(0, 1.2fr);
  border: 1px solid rgb(var(--color-line));
  background: rgb(var(--color-paper));
  overflow-wrap: anywhere;
}
.intro-art {
  position: relative;
}
.intro-art img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: 50% 28%;
}
.intro-card {
  display: grid;
  align-content: center;
  grid-template-columns: minmax(0, 1fr);
  gap: 1.25rem;
  padding: clamp(1.375rem, 5cqw, 3.5rem);
}
.quiz-eyebrow,
.meta-label {
  font: 500 var(--ui-size-12)/1.4 var(--font-mono);
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: rgb(var(--color-mute));
}
.quiz-eyebrow {
  display: flex;
  align-items: center;
  gap: 0.625rem;
}
.quiz-eyebrow::before {
  content: "";
  width: 1.75rem;
  height: 3px;
  background: rgb(var(--color-complete));
}
.quiz-title {
  font: 500 clamp(1.75rem, 5cqw, 2.75rem)/1.08 var(--font-body);
  color: rgb(var(--color-ink));
  letter-spacing: -0.035em;
  padding: 0;
  text-wrap: balance;
}
h1,
p {
  margin: 0;
}
.quiz-description,
.quiz-instructions,
.taken-note {
  font: var(--ui-size-16)/1.55 var(--font-body);
  color: rgb(var(--color-mute));
}
.quiz-instructions {
  white-space: pre-line;
  color: rgb(var(--color-ink));
}
.quiz-meta {
  display: grid;
  grid-auto-columns: minmax(0, 1fr);
  grid-auto-flow: column;
  padding: 1.25rem 0;
  border-block: 1px solid rgb(var(--color-line));
}
.meta-item {
  display: grid;
  gap: 0.375rem;
}
.meta-value {
  font: 500 clamp(1.375rem, 4cqw, 2rem)/1 var(--font-body);
}
.quiz-taken,
.quiz-once {
  background: color-mix(
    in srgb,
    rgb(var(--color-complete)) 11%,
    rgb(var(--color-paper))
  );
  padding: 1rem;
  border-left: 3px solid rgb(var(--color-complete));
  font-size: var(--ui-size-15);
  line-height: 1.5;
}
.quiz-taken {
  display: grid;
  gap: 0.5rem;
}
.quiz-once {
  background: rgb(var(--color-warn) / 0.12);
  border-color: rgb(var(--color-warn));
}
.taken-title {
  font-weight: 600;
}
.taken-note {
  font-size: var(--ui-size-14);
}
.intro-actions {
  display: flex;
  gap: 0.75rem;
  flex-wrap: wrap;
}
.intro-actions > :last-child {
  flex: auto;
}
@container (max-width: 44rem) {
  .intro-layout {
    max-width: 33rem;
    grid-template-columns: minmax(0, 1fr);
  }
  .intro-art {
    height: clamp(7.5rem, 22svh, 13rem);
  }
  .intro-card {
    gap: 1rem;
  }
}
@container (max-width: 22rem) {
  .meta-label {
    font-size: var(--ui-size-10);
    letter-spacing: 0;
  }
  .intro-actions > * {
    flex: auto;
  }
}
</style>
