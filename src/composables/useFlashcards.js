import { ref, computed, getCurrentScope, watch } from "vue";
import { readDashboardRows } from "./dashboardReadRows";
import { useAuth } from "./useAuth";
import { authedRequest as supabaseRest } from "@/services/api/client";
import { couldntLoad } from "./withAsyncState";

// What a page says when the cards don't arrive (OPENBRAIN-73). The server's
// reply is for the console, never for the reader.
export const FLASHCARDS_LOAD_MESSAGE = couldntLoad("the flashcards");

// One embedded response per card keeps the session and its dashboard tile
// on the same review history. Do not build an IN filter from an entire deck.
function cardsForReader(
  moduleFilter,
  student,
  { summary = false, current } = {}
) {
  const fields = summary ? "id,module_id,module:modules(title)" : "*";
  const response = summary
    ? "created_at,interval_days"
    : "created_at,interval_days,ease_factor,repetitions";
  return readDashboardRows(
    `flashcards?module_id=${moduleFilter}&select=${fields},latest:flashcard_responses(${response})` +
      `&latest.student_id=eq.${student}&latest.order=created_at.desc,id.desc&latest.limit=1&order=module_id.asc,id.asc`,
    current
  );
}

export function useFlashcards() {
  const flashcards = ref([]);
  const flashcardDecks = ref([]);
  const dueCardsCount = computed(() =>
    flashcardDecks.value.reduce((sum, deck) => sum + deck.stats.dueCards, 0)
  );
  const currentSession = ref(null);
  const currentCardIndex = ref(0);
  const isFlipped = ref(false);
  const loading = ref(false);
  const error = ref(null);
  const sessionStats = ref({ correct: 0, incorrect: 0, skipped: 0 });
  const sessionStartTime = ref(null);

  const { user } = useAuth();

  // Fetch flashcards for a module
  async function fetchFlashcards(moduleId) {
    loading.value = true;
    error.value = null;

    try {
      const query = `flashcards?module_id=eq.${moduleId}&select=*&order=created_at.asc`;
      const data = await supabaseRest(query);
      flashcards.value = data || [];
    } catch (e) {
      console.error("useFlashcards: Error fetching flashcards:", e);
      error.value = FLASHCARDS_LOAD_MESSAGE;
      flashcards.value = [];
    } finally {
      loading.value = false;
    }
  }

  // Fetch flashcards prioritized by spaced repetition (SM-2 algorithm)
  async function fetchFlashcardsWithPriority(moduleId) {
    if (!user.value) {
      await fetchFlashcards(moduleId);
      return;
    }

    loading.value = true;
    error.value = null;

    try {
      const student = user.value.id;
      const cards = await cardsForReader(`eq.${moduleId}`, student, {
        current: () => user.value?.id === student,
      });
      const now = new Date();

      // Calculate priority based on SM-2 spaced repetition
      const prioritizedCards = cards.map(({ latest, ...card }) => {
        const lastResponse = latest?.[0];
        let priority = 100; // New cards: high priority

        if (lastResponse) {
          const daysSinceReview =
            (now - new Date(lastResponse.created_at)) / (1000 * 60 * 60 * 24);
          const easeFactor = lastResponse.ease_factor || 2.5;
          const interval = lastResponse.interval_days || 1;

          // Due for review if days since >= interval
          if (daysSinceReview >= interval) {
            // Overdue cards get higher priority
            priority = 50 + Math.min((daysSinceReview - interval) * 10, 50);
          } else {
            // Not due yet - low priority
            priority = 10;
          }

          // Lower ease factor = struggling with card = higher priority
          if (easeFactor < 2.0) priority += 20;
          if (easeFactor < 1.5) priority += 10;
        }

        return { ...card, priority, lastResponse };
      });

      // Sort by priority (highest first) then shuffle cards with same priority
      prioritizedCards.sort((a, b) => {
        if (b.priority !== a.priority) {
          return b.priority - a.priority;
        }
        return Math.random() - 0.5;
      });

      flashcards.value = prioritizedCards;
    } catch (e) {
      console.error("useFlashcards: Error fetching prioritized flashcards:", e);
      error.value = FLASHCARDS_LOAD_MESSAGE;
      // An incomplete page or missing history must not start a session
      // with a partial deck or reset the reader's review schedule.
      flashcards.value = [];
    } finally {
      loading.value = false;
    }
  }

  // Each card arrives with at most one response for this reader. The
  // embedded limit applies per card, so both the overview and all deck
  // tiles can use the same results, even across multiple pages of cards.
  let deckRequest = 0;
  async function fetchAvailableDecks(moduleIds) {
    const student = user.value?.id;
    const requestId = ++deckRequest;
    const current = () =>
      requestId === deckRequest && student === user.value?.id;
    loading.value = true;
    error.value = null;
    flashcardDecks.value = [];
    try {
      if (!student || !moduleIds?.length) return;
      const cards = await cardsForReader(
        `in.(${moduleIds.join(",")})`,
        student,
        { summary: true, current }
      );
      if (!current()) return;
      const decks = new Map();
      const now = Date.now();
      for (const card of cards) {
        if (!card.module) continue;
        if (!decks.has(card.module_id)) {
          decks.set(card.module_id, {
            module_id: card.module_id,
            module_title: card.module.title,
            stats: {
              totalCards: 0,
              dueCards: 0,
              masteredCards: 0,
              lastStudied: null,
            },
          });
        }
        const { stats } = decks.get(card.module_id);
        stats.totalCards++;
        const response = card.latest?.[0];
        if (!response) {
          stats.dueCards++;
          continue;
        }
        const last = Date.parse(response.created_at);
        if ((now - last) / 86400000 >= (response.interval_days || 1))
          stats.dueCards++;
        if (response.interval_days >= 21) stats.masteredCards++;
        if (!stats.lastStudied || last > Date.parse(stats.lastStudied))
          stats.lastStudied = response.created_at;
      }
      flashcardDecks.value = moduleIds
        .map((id) => decks.get(id))
        .filter(Boolean);
    } catch (e) {
      if (!current()) return;
      console.error("useFlashcards: Error fetching available decks:", e);
      error.value = couldntLoad("your flashcards");
    } finally {
      if (requestId === deckRequest) loading.value = false;
    }
  }

  // Start a study session
  async function startSession(moduleId) {
    if (!user.value) {
      throw new Error("User not authenticated");
    }

    loading.value = true;
    error.value = null;

    try {
      // Fetch cards first so we can include card_ids in session
      await fetchFlashcardsWithPriority(moduleId);
      // The fetch reports a failure in `error` and leaves no cards. Stop
      // here: a session of no cards must not be recorded as studied.
      if (error.value) throw new Error("The flashcards didn't load");

      const cardIds = flashcards.value.map((c) => c.id);
      currentCardIndex.value = 0;
      isFlipped.value = false;
      sessionStats.value = { correct: 0, incorrect: 0, skipped: 0 };
      // A chapter with no deck has nothing to study, so nothing is written.
      if (cardIds.length === 0) {
        currentSession.value = null;
        sessionStartTime.value = null;
        return { session: null, cards: [] };
      }

      // Create session record
      const sessionData = await supabaseRest("flashcard_sessions", {
        method: "POST",
        headers: {
          Prefer: "return=representation",
        },
        body: JSON.stringify({
          student_id: user.value.id,
          card_ids: cardIds,
        }),
      });

      const newSession = Array.isArray(sessionData)
        ? sessionData[0]
        : sessionData;
      currentSession.value = newSession;
      sessionStartTime.value = new Date();

      return {
        session: currentSession.value,
        cards: flashcards.value,
      };
    } catch (e) {
      console.error("useFlashcards: Error starting session:", e);
      error.value = FLASHCARDS_LOAD_MESSAGE;
      throw e;
    } finally {
      loading.value = false;
    }
  }

  // Flip current card
  function flipCard() {
    isFlipped.value = !isFlipped.value;
  }

  // Rate card using SM-2 algorithm
  // rating: 1 = Again, 2 = Hard, 3 = Good, 4 = Easy
  async function rateCard(rating) {
    if (!user.value || !currentSession.value) {
      throw new Error("No active session");
    }

    const card = flashcards.value[currentCardIndex.value];
    if (!card) return;

    try {
      // Get previous response data
      const prevResponse = card.lastResponse;

      // SM-2 algorithm calculations
      let easeFactor = prevResponse?.ease_factor || 2.5;
      let interval = prevResponse?.interval_days || 1;
      let repetitions = prevResponse?.repetitions || 0;

      switch (rating) {
        case 1: // Again - Complete reset
          interval = 1;
          repetitions = 0;
          easeFactor = Math.max(1.3, easeFactor - 0.2);
          break;

        case 2: // Hard - Small interval increase
          if (repetitions === 0) {
            interval = 1;
          } else if (repetitions === 1) {
            interval = 3;
          } else {
            interval = Math.max(1, Math.round(interval * 1.2));
          }
          easeFactor = Math.max(1.3, easeFactor - 0.15);
          repetitions++;
          break;

        case 3: // Good - Normal progression
          if (repetitions === 0) {
            interval = 1;
          } else if (repetitions === 1) {
            interval = 6;
          } else {
            interval = Math.round(interval * easeFactor);
          }
          repetitions++;
          break;

        case 4: // Easy - Accelerated progression
          if (repetitions === 0) {
            interval = 4;
          } else if (repetitions === 1) {
            interval = 10;
          } else {
            interval = Math.round(interval * easeFactor * 1.3);
          }
          easeFactor = Math.min(3.0, easeFactor + 0.15);
          repetitions++;
          break;
      }

      // Save response
      const nextReview = new Date();
      nextReview.setDate(nextReview.getDate() + interval);
      const wasCorrect = rating >= 3;

      await supabaseRest("flashcard_responses", {
        method: "POST",
        body: JSON.stringify({
          session_id: currentSession.value.id,
          flashcard_id: card.id,
          student_id: user.value.id,
          was_correct: wasCorrect,
          ease_factor: easeFactor,
          interval_days: interval,
          repetitions: repetitions,
          next_review_date: nextReview.toISOString().split("T")[0],
        }),
      });

      // Count only a saved response: an offline retry must not count twice.
      if (wasCorrect) sessionStats.value.correct++;
      else sessionStats.value.incorrect++;

      // Update local card data for potential re-review
      card.lastResponse = {
        ease_factor: easeFactor,
        interval_days: interval,
        repetitions: repetitions,
        created_at: new Date().toISOString(),
      };

      // Move to next card
      nextCard();
    } catch (e) {
      console.error("useFlashcards: Error rating card:", e);
      throw e;
    }
  }

  // Skip card
  function skipCard() {
    sessionStats.value.skipped++;
    nextCard();
  }

  // Next card
  function nextCard() {
    isFlipped.value = false;
    if (currentCardIndex.value < flashcards.value.length - 1) {
      currentCardIndex.value++;
    }
  }

  // Previous card
  function previousCard() {
    isFlipped.value = false;
    if (currentCardIndex.value > 0) {
      currentCardIndex.value--;
    }
  }

  // End session
  async function endSession() {
    if (!currentSession.value) return null;

    const endTime = new Date();
    const sessionDuration = Math.floor(
      (endTime - sessionStartTime.value) / 1000
    );

    try {
      await supabaseRest(
        `flashcard_sessions?id=eq.${currentSession.value.id}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            completed_at: endTime.toISOString(),
            cards_reviewed:
              sessionStats.value.correct + sessionStats.value.incorrect,
            cards_correct: sessionStats.value.correct,
            duration_seconds: sessionDuration,
          }),
        }
      );

      const summary = {
        ...sessionStats.value,
        duration: sessionDuration,
        totalCards: flashcards.value.length,
      };

      // Reset session state
      currentSession.value = null;
      sessionStartTime.value = null;

      return summary;
    } catch (e) {
      console.error("useFlashcards: Error ending session:", e);
      throw e;
    }
  }

  // Reset session state
  function resetSession() {
    currentSession.value = null;
    currentCardIndex.value = 0;
    isFlipped.value = false;
    sessionStats.value = { correct: 0, incorrect: 0, skipped: 0 };
    sessionStartTime.value = null;
  }

  // Fetch session history
  async function fetchSessionHistory(limit = 10) {
    if (!user.value) return [];

    try {
      const query = `flashcard_sessions?student_id=eq.${user.value.id}&completed_at=not.is.null&select=*&order=started_at.desc&limit=${limit}`;
      const data = await supabaseRest(query);
      return data || [];
    } catch (e) {
      console.error("useFlashcards: Error fetching session history:", e);
      return [];
    }
  }

  // Computed properties
  const currentCard = computed(
    () => flashcards.value[currentCardIndex.value] || null
  );

  const progress = computed(() => ({
    current: currentCardIndex.value + 1,
    total: flashcards.value.length,
    percentage:
      flashcards.value.length > 0
        ? Math.round(
            ((currentCardIndex.value + 1) / flashcards.value.length) * 100
          )
        : 0,
  }));

  const isLastCard = computed(
    () => currentCardIndex.value === flashcards.value.length - 1
  );

  const isFirstCard = computed(() => currentCardIndex.value === 0);

  const hasCards = computed(() => flashcards.value.length > 0);

  // Date.now() alone is not a reactive dependency. Run a clock only
  // while a mounted study surface has an active session. The timestamp
  // stays authoritative even when the browser throttles a background tab.
  const sessionDuration = ref(0);
  if (getCurrentScope()) {
    watch(sessionStartTime, (started, _, onCleanup) => {
      sessionDuration.value = 0;
      if (!started) return;
      const timer = setInterval(() => {
        sessionDuration.value = Math.max(
          0,
          Math.floor((Date.now() - started.getTime()) / 1000)
        );
      }, 1000);
      onCleanup(() => clearInterval(timer));
    });
  }

  return {
    // State
    flashcards,
    flashcardDecks,
    dueCardsCount,
    currentCard,
    currentCardIndex,
    isFlipped,
    loading,
    error,
    sessionStats,
    currentSession,

    // Computed
    progress,
    isLastCard,
    isFirstCard,
    hasCards,
    sessionDuration,

    // Methods
    fetchFlashcards,
    fetchFlashcardsWithPriority,
    fetchAvailableDecks,
    startSession,
    flipCard,
    rateCard,
    skipCard,
    nextCard,
    previousCard,
    endSession,
    resetSession,
    fetchSessionHistory,
  };
}
