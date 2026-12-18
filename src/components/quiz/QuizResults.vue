<script setup>
import { computed } from "vue";
import Button from "@/components/dashboard/shared/Button.vue";

const props = defineProps({
  title: { type: String, default: "" },
  closeLabel: { type: String, default: "Back to my dashboard" },
  score: {
    type: Number,
    required: true,
  },
  passed: {
    type: Boolean,
    required: true,
  },
  correctCount: {
    type: Number,
    required: true,
  },
  total: {
    type: Number,
    required: true,
  },
  passingScore: {
    type: Number,
    default: 70,
  },
  timeTaken: {
    type: Number,
    default: null,
  },
  // False for a quiz that can be taken once: no "Try again" (OPENBRAIN-73).
  canRetry: {
    type: Boolean,
    default: true,
  },
});

defineEmits(["retry", "review", "close"]);

// Calculate stroke dasharray for circular progress
const circumference = 2 * Math.PI * 56; // radius = 56
const strokeDashoffset = computed(() => {
  return circumference - (props.score / 100) * circumference;
});

// Format time taken
const formattedTime = computed(() => {
  if (props.timeTaken == null) return null;
  const mins = Math.floor(props.timeTaken / 60);
  const secs = props.timeTaken % 60;
  if (mins === 0) return `${secs}s`;
  return `${mins}m ${secs}s`;
});
</script>

<template>
  <section class="quiz-results" data-testid="quiz-results">
    <div class="outcome">
      <div class="score">
        <svg
          aria-hidden="true"
          viewBox="0 0 128 128"
          fill="none"
          stroke-width="9"
        >
          <circle
            cx="64"
            cy="64"
            r="56"
            stroke="rgb(var(--color-ink) / 0.08)"
          />
          <circle
            cx="64"
            cy="64"
            r="56"
            :stroke="
              passed ? 'rgb(var(--color-complete))' : 'rgb(var(--color-accent))'
            "
            :stroke-dasharray="circumference"
            :stroke-dashoffset="strokeDashoffset"
          />
        </svg>
        <strong>{{ score }}%</strong>
      </div>
      <div>
        <span class="eyebrow">{{ title || "Quiz result" }}</span>
        <h2 class="result-title" tabindex="-1">
          {{ passed ? "You passed" : "Below the pass mark" }}
        </h2>
        <p>
          You answered {{ correctCount }} of {{ total }} correctly. The pass
          mark is {{ passingScore }}%.
        </p>
      </div>
    </div>
    <dl>
      <div>
        <dt>Correct</dt>
        <dd>{{ correctCount }}</dd>
      </div>
      <div>
        <dt>Incorrect</dt>
        <dd>{{ total - correctCount }}</dd>
      </div>
      <div v-if="formattedTime">
        <dt>Time taken</dt>
        <dd>{{ formattedTime }}</dd>
      </div>
    </dl>
    <div class="actions">
      <Button data-testid="review-btn" @click="$emit('review')"
        >Review answers</Button
      >
      <Button
        v-if="canRetry"
        variant="outline"
        data-testid="retry-btn"
        @click="$emit('retry')"
        >Try again</Button
      >
      <Button
        variant="ghost"
        data-testid="continue-btn"
        @click="$emit('close')"
        >{{ closeLabel }}</Button
      >
    </div>
  </section>
</template>

<style scoped>
.quiz-results {
  container-type: inline-size;
  width: min(100%, 43rem);
  padding: clamp(1rem, 3vw, 2rem);
  font-family: var(--font-body);
  color: rgb(var(--color-ink));
  background: rgb(var(--color-paper));
  border: 1px solid rgb(var(--color-line));
  overflow-wrap: anywhere;
}
.outcome,
.actions {
  display: flex;
  align-items: center;
  gap: 1.75rem;
}
.score {
  flex: none;
  width: 8rem;
  aspect-ratio: 1;
  position: relative;
  display: grid;
  place-items: center;
  font: 500 1.75rem/1 var(--font-body);
  font-variant-numeric: tabular-nums;
}
.score svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  transform: rotate(-90deg);
}
.eyebrow,
dt {
  font: var(--ui-size-12)/1.4 var(--font-mono);
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: rgb(var(--color-mute));
}
.result-title {
  font: 500 clamp(1.65rem, 4vw, 2.375rem)/1.1 var(--font-body);
  letter-spacing: -0.03em;
  padding: 0;
  margin: 0.5rem 0;
  outline: none;
}
p {
  font-size: var(--ui-size-16);
  margin: 0;
  line-height: 1.5;
}
dl {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: 1fr;
  text-align: center;
  border-block: 1px solid rgb(var(--color-line));
  margin: 1.5rem 0;
  padding: 1rem 0;
}
dl div {
  padding: 0 0.25rem;
  display: flex;
  flex-direction: column-reverse;
  justify-content: flex-end;
  gap: 0.25rem;
}
dl div + div {
  border-left: 1px solid rgb(var(--color-line));
}
dd {
  margin: 0;
  font-size: var(--ui-size-20);
  font-weight: 500;
}
.actions {
  gap: 0.5rem;
  flex-wrap: wrap;
}
@container (max-width: 34rem) {
  .outcome {
    flex-direction: column;
    text-align: center;
    gap: 0.75rem;
  }
  .actions {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }
}
@container (max-width: 19rem) {
  dl {
    display: flex;
    flex-direction: column;
    gap: 0.625rem;
  }
  dl div {
    flex-direction: row;
    justify-content: space-between;
    align-items: center;
  }
  dl div + div {
    border: none;
  }
}
</style>
