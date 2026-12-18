<script setup>
import { computed } from "vue";
import Button from "@/components/dashboard/shared/Button.vue";

const props = defineProps({
  stats: {
    type: Object,
    required: true,
    // { correct, incorrect, skipped, duration, totalCards }
  },
});

defineEmits(["continue", "study-again"]);

const accuracy = computed(() => {
  const total = props.stats.correct + props.stats.incorrect;
  if (total === 0) return null;
  return Math.round((props.stats.correct / total) * 100);
});

const formatDuration = (seconds) => {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  if (mins === 0) return `${secs}s`;
  return `${mins}m ${secs}s`;
};

const performanceMessage = computed(() => {
  if (accuracy.value == null)
    return "You skipped every card. Start again when you’re ready.";
  if (props.stats.incorrect)
    return "Cards rated Again or Hard need more practice.";
  return "Cards you knew will come back later.";
});

const cardsReviewed = computed(
  () => props.stats.correct + props.stats.incorrect
);
</script>

<template>
  <div class="stats-container" data-testid="flashcard-stats">
    <div class="stats-header">
      <div class="checkmark-icon">
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="32"
          height="32"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <polyline points="20 6 9 17 4 12"></polyline>
        </svg>
      </div>
      <h2 class="stats-title">Session complete</h2>
      <p class="performance-message">{{ performanceMessage }}</p>
    </div>

    <div class="stats-grid">
      <div class="stat-card">
        <span class="stat-value">{{ cardsReviewed }}</span>
        <span class="stat-label">Cards reviewed</span>
      </div>

      <div
        class="stat-card accuracy"
        :class="{
          high: accuracy >= 75,
          low: accuracy != null && accuracy < 50,
        }"
      >
        <span class="stat-value">{{
          accuracy == null ? "—" : accuracy + "%"
        }}</span>
        <span class="stat-label">Accuracy</span>
      </div>

      <div class="stat-card correct">
        <span class="stat-value">{{ stats.correct }}</span>
        <span class="stat-label">Correct</span>
      </div>

      <div class="stat-card incorrect">
        <span class="stat-value">{{ stats.incorrect }}</span>
        <span class="stat-label">Needs review</span>
      </div>

      <div v-if="stats.skipped > 0" class="stat-card skipped">
        <span class="stat-value">{{ stats.skipped }}</span>
        <span class="stat-label">Skipped</span>
      </div>

      <div class="stat-card time">
        <span class="stat-value">{{ formatDuration(stats.duration) }}</span>
        <span class="stat-label">Study time</span>
      </div>
    </div>

    <div class="stats-actions">
      <Button
        @click="$emit('study-again')"
        variant="outline"
        data-testid="study-again"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <polyline points="23 4 23 10 17 10"></polyline>
          <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path>
        </svg>
        Study again
      </Button>

      <Button
        @click="$emit('continue')"
        variant="solid"
        data-testid="continue-learning"
      >
        Back to my dashboard
      </Button>
    </div>
  </div>
</template>

<style scoped>
/* Flashcard session summary — token-driven; teal=correct/high, magenta=low,
   amber=incorrect. Bordered stat cards, mono labels, serif values. */
.stats-container {
  background: rgb(var(--color-paper));
  border: 1px solid rgb(var(--color-line));
  padding: clamp(1rem, 4vw, 2.5rem);
  width: min(100%, 36rem);
  margin: 0 auto;
  text-align: center;
  font-family: var(--font-body);
  color: rgb(var(--color-ink));
}

.stats-header {
  margin-bottom: 0.9375rem;
}

.checkmark-icon {
  width: 64px;
  height: 64px;
  background: rgb(var(--color-complete) / 0.15);
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 0 auto 0.625rem;
  color: color-mix(
    in srgb,
    rgb(var(--color-complete)) 45%,
    rgb(var(--color-ink))
  );
}

.stats-title {
  padding: 0;
  font-family: var(--font-body);
  font-size: var(--ui-size-24);
  font-weight: 500;
  color: rgb(var(--color-ink));
  margin: 0 0 0.15625rem 0;
}

.performance-message {
  font-style: italic;
  font-size: var(--ui-size-15);
  color: rgb(var(--color-ink) / 0.7);
  margin: 0;
}

.stats-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.46875rem;
  margin-bottom: 0.9375rem;
}

.stat-card {
  background: transparent;
  border: 1px solid rgb(var(--color-line));
  border-radius: var(--radius-control);
  padding: 0.625rem;
  overflow-wrap: anywhere;
}
.stat-card:last-child:nth-child(odd) {
  grid-column: 1 / -1;
}

.stat-value {
  display: block;
  font-family: var(--font-body);
  font-size: var(--ui-size-20);
  font-weight: 500;
  color: rgb(var(--color-ink));
}

.stat-card.accuracy.high .stat-value,
.stat-card.correct .stat-value {
  color: color-mix(
    in srgb,
    rgb(var(--color-complete)) 45%,
    rgb(var(--color-ink))
  );
}

.stat-card.accuracy.low .stat-value {
  color: color-mix(
    in srgb,
    rgb(var(--color-accent)) 45%,
    rgb(var(--color-ink))
  );
}

.stat-card.incorrect .stat-value {
  color: color-mix(in srgb, rgb(var(--color-warn)) 45%, rgb(var(--color-ink)));
}

.stat-card.time .stat-value {
  color: rgb(var(--color-ink));
}

.stat-label {
  display: block;
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  text-transform: uppercase;
  letter-spacing: 0.1em;
  color: rgb(var(--color-mute));
  margin-top: 0.15625rem;
}

.stats-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.46875rem;
  justify-content: center;
}

@media (max-width: 480px) {
  .stats-actions {
    flex-direction: column;
  }
}
</style>
