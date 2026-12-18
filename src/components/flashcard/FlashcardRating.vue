<script setup>
defineProps({
  disabled: {
    type: Boolean,
    default: false,
  },
});

defineEmits(["rate", "skip"]);

const ratings = [
  {
    value: 1,
    label: "Again",
    subtext: "Complete reset",
  },
  {
    value: 2,
    label: "Hard",
    subtext: "Struggled",
  },
  {
    value: 3,
    label: "Good",
    subtext: "Correct",
  },
  {
    value: 4,
    label: "Easy",
    subtext: "Too easy",
  },
];
</script>

<template>
  <div class="rating-container" data-testid="flashcard-rating">
    <p class="rating-prompt">How well did you know this?</p>

    <div class="rating-buttons">
      <button
        v-for="rating in ratings"
        :key="rating.value"
        @click="$emit('rate', rating.value)"
        type="button"
        class="rating-btn"
        :data-rating="rating.value"
        :disabled="disabled"
        :data-testid="`rate-${rating.value}`"
      >
        <span class="rating-label">{{ rating.label }}</span>
        <span class="rating-subtext">{{ rating.subtext }}</span>
        <kbd class="key-hint" aria-hidden="true">{{ rating.value }}</kbd>
      </button>
    </div>

    <button
      type="button"
      @click="$emit('skip')"
      class="skip-btn"
      :disabled="disabled"
      data-testid="skip-card"
    >
      Skip for now
    </button>
  </div>
</template>

<style scoped>
.rating-container {
  text-align: center;
  container-type: inline-size;
}
.rating-prompt {
  margin: 0 0 0.75rem;
  color: rgb(var(--color-ink));
  font: 500 var(--ui-size-16)/1.5 var(--font-body);
}
.rating-buttons {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.625rem;
}
.rating-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  position: relative;
  padding: 0.875rem 0.375rem;
  min-height: 4.5rem;
  background: rgb(var(--color-paper));
  border: 1px solid rgb(var(--color-line));
  border-top: 3px solid var(--rating-colour);
  color: rgb(var(--color-ink));
  cursor: pointer;
  gap: 0.25rem;
}
.rating-btn[data-rating="1"] {
  --rating-colour: rgb(var(--color-accent));
}
.rating-btn[data-rating="2"] {
  --rating-colour: rgb(var(--color-warn));
}
.rating-btn[data-rating="3"] {
  --rating-colour: rgb(var(--color-complete));
}
.rating-btn[data-rating="4"] {
  --rating-colour: rgb(var(--color-ink));
}
.rating-btn:hover:not(:disabled) {
  border-color: var(--rating-colour);
  background: color-mix(
    in srgb,
    var(--rating-colour) 6%,
    rgb(var(--color-paper))
  );
}
.rating-label {
  font: 500 var(--ui-size-16)/1.2 var(--font-body);
}
.rating-subtext {
  font: var(--ui-size-13)/1.25 var(--font-body);
  color: rgb(var(--color-mute));
}
.key-hint {
  position: absolute;
  right: 0.375rem;
  top: 0.375rem;
  font: var(--ui-size-12)/1.2 var(--font-mono);
  color: rgb(var(--color-mute));
}
.skip-btn {
  font: 500 var(--ui-size-14)/1.4 var(--font-body);
  color: rgb(var(--color-ink));
  background: transparent;
  border: 0;
  cursor: pointer;
  text-decoration: underline;
  text-underline-offset: 3px;
  min-height: 44px;
  margin-top: 0.5rem;
}
button:disabled {
  opacity: 0.55;
  cursor: wait;
}
button:focus-visible {
  outline: 2px solid rgb(var(--color-ink));
  outline-offset: 2px;
}
@container (max-width: 30rem) {
  .rating-buttons {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .key-hint {
    display: none;
  }
}
@media (pointer: coarse) {
  .key-hint {
    display: none;
  }
}
</style>
