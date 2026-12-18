<script setup>
import { StatCard, StatGrid } from "@/components/dashboard/shared";
import { computed } from "vue";

const props = defineProps({
  stats: {
    type: Object,
    default: () => ({
      timeSpentThisWeek: 0,
      modulesCompleted: 0,
      highlightsMade: 0,
      notesTaken: 0,
    }),
  },
});

function formatTime(seconds) {
  const minutes = Math.round((seconds || 0) / 60);
  if (minutes < 60) return minutes + " min";
  const remainder = minutes % 60;
  return (
    Math.floor(minutes / 60) + "h" + (remainder ? " " + remainder + "m" : "")
  );
}

const statItems = computed(() => [
  {
    label: "Reading time",
    value: formatTime(props.stats.timeSpentThisWeek),
    icon: "clock",
  },
  {
    label: "Chapters finished",
    value: props.stats.modulesCompleted,
    icon: "book",
  },
  { label: "Highlights", value: props.stats.highlightsMade, icon: "highlight" },
  { label: "Notes", value: props.stats.notesTaken, icon: "notes" },
]);
</script>

<template>
  <section class="study-stats">
    <h3>Recent activity</h3>
    <p>
      Reading totals for chapters visited in the last 7 days, plus highlights
      and notes added during that time.
    </p>
    <StatGrid>
      <StatCard v-for="stat in statItems" :key="stat.label" v-bind="stat" />
    </StatGrid>
  </section>
</template>

<style scoped>
h3 {
  font-size: var(--ui-size-20);
  font-weight: 500;
  margin: 0 0 0.75rem;
  letter-spacing: -0.015em;
}
p {
  font-size: var(--ui-size-14);
  color: rgb(var(--color-mute));
  margin: -0.375rem 0 1rem;
}
</style>
