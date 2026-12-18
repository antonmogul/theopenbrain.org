<script setup>
defineProps({
  card: {
    type: Object,
    required: true,
  },
  isFlipped: {
    type: Boolean,
    default: false,
  },
  cardNumber: {
    type: Number,
    default: 1,
  },
  totalCards: {
    type: Number,
    default: 1,
  },
});

defineEmits(["flip"]);
</script>

<template>
  <!-- Keep the keyboard action local so the same card also works outside
       a study session. Stop Space before the page's global shortcut. -->
  <div
    class="flashcard-wrapper"
    role="button"
    tabindex="0"
    :aria-pressed="isFlipped"
    data-testid="flashcard-card"
    @click="$emit('flip')"
    @keydown.enter.self.prevent="!$event.repeat && $emit('flip')"
    @keydown.space.self.stop.prevent="!$event.repeat && $emit('flip')"
  >
    <div class="card-counter" aria-live="polite">
      Card {{ cardNumber }} of {{ totalCards }}
    </div>

    <!-- A new card starts face up. Reusing the rotated surface would reveal
         its answer during the previous card's return animation. Keep focus
         and the live counter on the stable wrapper. -->
    <div
      :key="card.id ?? cardNumber"
      class="flashcard"
      :class="{ flipped: isFlipped }"
    >
      <!-- Front -->
      <div class="card-face front" :aria-hidden="isFlipped">
        <div class="card-label">Term</div>
        <div class="card-content">
          <p>{{ card.front_text || card.front_content || card.front }}</p>
        </div>
        <div class="flip-hint">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <polyline points="17 1 21 5 17 9"></polyline>
            <path d="M3 11V9a4 4 0 0 1 4-4h14"></path>
            <polyline points="7 23 3 19 7 15"></polyline>
            <path d="M21 13v2a4 4 0 0 1-4 4H3"></path>
          </svg>
          Show answer
        </div>
      </div>

      <!-- Back -->
      <div class="card-face back" :aria-hidden="!isFlipped">
        <div class="card-label">Definition</div>
        <div class="card-content">
          <p>{{ card.back_text || card.back_content || card.back }}</p>
        </div>
        <div class="flip-hint">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <polyline points="17 1 21 5 17 9"></polyline>
            <path d="M3 11V9a4 4 0 0 1 4-4h14"></path>
            <polyline points="7 23 3 19 7 15"></polyline>
            <path d="M21 13v2a4 4 0 0 1-4 4H3"></path>
          </svg>
          Show term
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.flashcard-wrapper {
  perspective: 1000px;
  cursor: pointer;
  width: 100%;
  max-width: 40rem;
  margin: 0 auto;
}

.card-counter {
  text-align: center;
  font-family: var(--font-mono);
  font-size: var(--ui-size-12);
  text-transform: uppercase;
  letter-spacing: 0.1em;
  color: rgb(var(--color-mute));
  margin-bottom: 0.625rem;
}

.flashcard {
  position: relative;
  width: 100%;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  min-height: clamp(16rem, 36vh, 22rem);
  transition: transform 0.55s cubic-bezier(0.4, 0, 0.2, 1);
  transform-style: preserve-3d;
}

.flashcard.flipped {
  transform: rotateY(180deg);
}

.card-face {
  /* Both faces contribute to height, even for a long answer. */
  grid-area: 1 / 1;
  gap: 1rem;
  overflow-wrap: anywhere;
  backface-visibility: hidden;
  border-radius: var(--radius-control);
  padding: 1.25rem;
  display: flex;
  flex-direction: column;
}

/* Keep the definition on dark paper in either theme. */
.front {
  background: rgb(var(--color-paper));
  border: 1px solid rgb(var(--color-ink) / 0.85);
}

.back {
  background: rgb(var(--color-dark-surface));
  color: #fff;
  border: 1px solid rgb(var(--color-line));
  transform: rotateY(180deg);
}

.card-label {
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  text-transform: uppercase;
  letter-spacing: 0.12em;
  margin-bottom: 0.46875rem;
}

.front .card-label {
  color: rgb(var(--color-mute));
}

.back .card-label {
  color: rgb(var(--color-complete));
}

.card-content {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
}

.card-content p {
  font-family: var(--font-body);
  font-size: clamp(1.25rem, 4vw, 2rem);
  font-weight: 500;
  line-height: 1.25;
  letter-spacing: -0.01em;
  margin: 0;
}

/* Definition (back) reads as body prose, not a big display term */
.back .card-content p {
  font-size: 1.0625rem;
  font-weight: 400;
  line-height: 1.5;
}

.front .card-content p {
  color: rgb(var(--color-ink));
}

.flip-hint {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.234375rem;
  font-family: var(--font-mono);
  font-size: var(--ui-size-12);
  text-transform: uppercase;
  letter-spacing: 0.08em;
  transition: color 0.2s;
}

.flashcard-wrapper:focus-visible {
  outline: 2px solid rgb(var(--color-ink));
  outline-offset: 4px;
}
/* The hint used to be dimmed with opacity, which took it to 3.5:1 and under
   (OPENBRAIN-74). It rests on a colour that reads and goes to full ink on
   hover. */
.front .flip-hint {
  color: rgb(var(--color-mute));
}

.back .flip-hint {
  color: rgb(255 255 255 / 0.8);
}

.flashcard-wrapper:hover .front .flip-hint {
  color: rgb(var(--color-ink));
}

.flashcard-wrapper:hover .back .flip-hint {
  color: #fff;
}

@media (max-width: 640px) {
  .flashcard {
    min-height: clamp(13rem, 31svh, 18rem);
  }
  .card-face {
    padding: 1rem;
  }
}
@media (prefers-reduced-motion: reduce) {
  :root:not([data-reduce-motion="0"]) .flashcard {
    transition: none;
  }
}
:global([data-reduce-motion="1"] .flashcard-wrapper .flashcard) {
  transition: none;
}
</style>
