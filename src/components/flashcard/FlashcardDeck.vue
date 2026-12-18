<script setup>
import { Button, DashboardNavIcon } from "@/components/dashboard/shared";
import { shortDate as formatDate } from "@/utils/format";

const props = defineProps({
  stats: { type: Object, required: true },
  cover: { type: String, default: "" },
  moduleId: {
    type: String,
    required: true,
  },
  moduleTitle: {
    type: String,
    default: "Flashcards",
  },
});

const emit = defineEmits(["start"]);

function handleStart() {
  emit("start", props.moduleId);
}
</script>

<template>
  <article class="flashcard-deck" data-testid="flashcard-deck">
    <img
      v-if="cover"
      :src="cover"
      class="practice-cover"
      loading="lazy"
      alt=""
    />
    <DashboardNavIcon name="flashcard" />
    <h3 class="deck-title">{{ moduleTitle }}</h3>
    <dl class="deck-stats">
      <div>
        <dt>Total cards</dt>
        <dd>{{ stats.totalCards }}</dd>
      </div>
      <div>
        <dt>Due now</dt>
        <dd>{{ stats.dueCards }}</dd>
      </div>
      <div>
        <dt>Mastered</dt>
        <dd>{{ stats.masteredCards }}</dd>
      </div>
    </dl>
    <p v-if="stats.lastStudied">
      Last studied {{ formatDate(stats.lastStudied) }}
    </p>
    <Button
      @click="handleStart"
      :disabled="stats.totalCards === 0"
      data-testid="start-flashcards"
    >
      Study deck →
    </Button>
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

.flashcard-deck {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  background: rgb(var(--color-paper));
  border: 1px solid rgb(var(--color-line));
  padding: 1.25rem;
}
.deck-title {
  font-size: var(--ui-size-20);
  font-weight: 500;
  line-height: 1.25;
}
.deck-stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.5rem;
  border-block: 1px solid rgb(var(--color-line));
  padding-block: 1rem;
}
dt,
p {
  font-size: var(--ui-size-13);
  color: rgb(var(--color-mute));
}
dd {
  font-size: var(--ui-size-20);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}
.flashcard-deck .btn {
  margin-top: auto;
}
</style>
