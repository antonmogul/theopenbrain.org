import { computed, onMounted, onUnmounted, ref, toValue } from "vue";
import { useFlashcards } from "./useFlashcards";

// The dashboard study page and the reader's inline deck share one set of
// shortcuts and save rules. Each call has its own session and cleanup.
export function useFlashcardStudy(moduleId, paused = false) {
  const deck = useFlashcards();
  const viewState = ref("loading");
  const sessionSummary = ref(null);
  const reviewPending = ref(false);
  const saveFailed = ref(false);
  const ending = ref(false);
  const summaryFailed = ref(false);

  const reviewed = computed(
    () => deck.sessionStats.value.correct + deck.sessionStats.value.incorrect
  );
  const formattedDuration = computed(() => {
    const secs = deck.sessionDuration.value;
    return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
  });
  const blocked = computed(
    () =>
      viewState.value !== "studying" ||
      toValue(paused) ||
      ending.value ||
      reviewPending.value ||
      summaryFailed.value
  );

  async function openDeck() {
    sessionSummary.value = null;
    summaryFailed.value = false;
    saveFailed.value = false;
    viewState.value = "loading";
    try {
      await deck.startSession(toValue(moduleId));
      viewState.value = deck.hasCards.value ? "studying" : "empty";
    } catch {
      // The request layer already logged the failure.
      viewState.value = "error";
    }
  }

  async function finish() {
    if (ending.value) return;
    ending.value = true;
    try {
      sessionSummary.value = await deck.endSession();
      viewState.value = "complete";
    } catch {
      // The last response already succeeded. Only retry the session
      // summary, never ask for a second rating of that card.
      summaryFailed.value = true;
    } finally {
      ending.value = false;
    }
  }

  async function respond(rating) {
    if (blocked.value || !deck.isFlipped.value) return;
    reviewPending.value = true;
    saveFailed.value = false;
    // A successful rating advances the index, so check the card first.
    const wasLastCard = deck.isLastCard.value;
    try {
      if (rating == null) deck.skipCard();
      else await deck.rateCard(rating);
      if (wasLastCard) await finish();
    } catch {
      saveFailed.value = true;
    } finally {
      reviewPending.value = false;
    }
  }

  function flipCard() {
    if (!blocked.value) deck.flipCard();
  }
  function onKey(event) {
    if (
      blocked.value ||
      event.defaultPrevented ||
      event.repeat ||
      event.altKey ||
      event.metaKey ||
      event.ctrlKey ||
      event.isComposing ||
      event.target?.closest?.(
        'input, textarea, select, [contenteditable="true"]'
      )
    )
      return;
    if (event.key === " ") {
      if (event.target?.closest?.("button, a")) return;
      event.preventDefault();
      flipCard();
    } else if (/^[1-4]$/.test(event.key)) respond(Number(event.key));
    else if (event.key === "s" || event.key === "S") respond(null);
  }

  onMounted(() => window.addEventListener("keydown", onKey));
  onUnmounted(() => {
    window.removeEventListener("keydown", onKey);
    deck.resetSession();
  });

  return {
    currentCard: deck.currentCard,
    isFlipped: deck.isFlipped,
    loading: deck.loading,
    error: deck.error,
    sessionStats: deck.sessionStats,
    progress: deck.progress,
    endSession: deck.endSession,
    viewState,
    sessionSummary,
    reviewPending,
    saveFailed,
    ending,
    summaryFailed,
    reviewed,
    formattedDuration,
    openDeck,
    flipCard,
    finish,
    respond,
  };
}
