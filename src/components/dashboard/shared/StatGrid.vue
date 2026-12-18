<script setup>
// The bordered, evenly-divided stat row from SettingsView (.stats-grid). Lays
// out StatCards or arbitrary stat slots. Collapses to 2 columns under 767px.
defineProps({
  columns: { type: Number, default: 4 },
  bordered: { type: Boolean, default: true },
});
</script>

<template>
  <div class="stat-grid" :class="{ bordered }" :style="{ '--cols': columns }">
    <slot />
  </div>
</template>

<style scoped>
.stat-grid {
  display: grid;
  grid-template-columns: repeat(var(--cols), minmax(0, 1fr));
}
.stat-grid:not(.bordered) {
  gap: 16px;
}
.stat-grid.bordered {
  border: 1px solid rgb(var(--color-line));
  background: rgb(var(--color-paper));
}
.stat-grid.bordered :slotted(*) {
  border-right: 1px solid rgb(var(--color-line));
}
.stat-grid.bordered :slotted(*:last-child) {
  border-right: 0;
}
@media (max-width: 767px) {
  .stat-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .stat-grid.bordered :slotted(*:nth-child(even)) {
    border-right: 0;
  }
  .stat-grid.bordered :slotted(*:nth-child(n + 3)) {
    border-top: 1px solid rgb(var(--color-line));
  }
  .stat-grid.bordered :slotted(*:last-child:nth-child(odd)) {
    grid-column: 1 / -1;
  }
}
</style>
