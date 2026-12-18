<script setup>
import DashboardNavIcon from "@/components/dashboard/shared/DashboardNavIcon.vue";
import { countOf } from "@/utils/format";
import { computed } from "vue";

const props = defineProps({
  cover: { type: String, default: "" },
  quiz: {
    type: Object,
    required: true,
  },
  showStartButton: {
    type: Boolean,
    default: true,
  },
});

const emit = defineEmits(["start"]);

function handleStart() {
  emit("start", props.quiz.id);
}

// Reader endpoints return a safe count. Older callers pass the question list.
const questionCount = computed(
  () =>
    props.quiz.question_count ??
    props.quiz.quiz_questions?.[0]?.count ??
    props.quiz.quiz_questions?.length ??
    0
);
const takenOnce = computed(
  () =>
    props.quiz.allow_multiple_attempts === false && props.quiz.bestScore != null
);
</script>

<template>
  <article class="quiz-card" data-testid="quiz-card">
    <img
      v-if="cover"
      :src="cover"
      class="practice-cover"
      loading="lazy"
      alt=""
    />
    <div class="card-header">
      <DashboardNavIcon name="quiz" />
      <span v-if="quiz.bestScore != null" class="best-score"
        >Best score · {{ Math.round(quiz.bestScore) }}%</span
      >
    </div>
    <div>
      <h3 class="quiz-title">{{ quiz.title }}</h3>
      <p v-if="quiz.module_title" class="module-title">
        {{ quiz.module_title }}
      </p>
    </div>
    <p v-if="quiz.description" class="quiz-description">
      {{ quiz.description }}
    </p>
    <div class="quiz-meta">
      <span>{{ countOf(questionCount, "question") }}</span>
      <span v-if="quiz.time_limit_minutes"
        >{{ quiz.time_limit_minutes }} min</span
      >
      <span>Pass · {{ quiz.passing_score ?? 70 }}%</span>
    </div>
    <button
      v-if="showStartButton"
      type="button"
      @click="handleStart"
      class="start-btn"
      data-testid="start-quiz-btn"
    >
      {{ takenOnce ? "View result" : "Start quiz" }} →
    </button>
  </article>
</template>
<style scoped>
.practice-cover {
  width: calc(100% + 2.5rem);
  max-width: none;
  height: 8rem;
  object-fit: cover;
  object-position: 50% 21%;
  margin: -1.25rem -1.25rem 0;
}

.quiz-card {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  padding: 1.25rem;
  background: rgb(var(--color-paper));
  border: 1px solid rgb(var(--color-line));
}
.card-header,
.quiz-meta {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
}
.card-header {
  justify-content: space-between;
  min-height: 1.75rem;
}
.best-score {
  background: rgb(var(--color-complete) / 0.16);
  padding: 0.25rem 0.5rem;
  font: 500 var(--ui-size-13)/1.4 var(--font-mono);
}
.quiz-title {
  font-size: var(--ui-size-20);
  font-weight: 500;
  line-height: 1.25;
}
.module-title,
.quiz-meta {
  color: rgb(var(--color-mute));
  font-size: var(--ui-size-14);
}
.quiz-description {
  font-size: var(--ui-size-15);
}
.quiz-meta {
  margin-top: auto;
  border-top: 1px solid rgb(var(--color-line));
  padding-top: 1rem;
}
.start-btn {
  background: #1c1c1c;
  color: white;
  border: 1px solid rgb(var(--color-mute));
  min-height: 44px;
  font-size: var(--ui-size-15);
  font-weight: 500;
}
.start-btn:hover {
  background: #383838;
}
</style>
