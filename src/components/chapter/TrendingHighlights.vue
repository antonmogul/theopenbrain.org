<script setup>
/**
 * The most highlighted passages, on the student dashboard.
 *
 * Each passage is a link to its place in the book (OPENBRAIN-74). It was a
 * box with a click handler that scrolled to the paragraph: a keyboard could
 * not reach it, and on the dashboard there is no paragraph to scroll to, so
 * the click did nothing. A row that comes without its chapter is plain text.
 */
import { onMounted } from "vue";
import { RouterLink } from "vue-router";
import {
  trendingPassageChapter,
  trendingPassageRoute,
  useTrendingHighlights,
} from "@/composables/useTrendingHighlights";

const props = defineProps({
  limit: {
    type: Number,
    default: 10,
  },
});

const {
  trending,
  loading,
  error,
  fetchTrendingWithChapters,
  formatRelativeTime,
  truncateText,
} = useTrendingHighlights({ limit: props.limit });

onMounted(() => {
  fetchTrendingWithChapters();
});
</script>

<template>
  <div class="trending-highlights" data-testid="trending-highlights">
    <h3 class="section-title">
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="currentColor"
        class="fire-icon"
      >
        <path
          fill-rule="evenodd"
          d="M12.395 2.553a1 1 0 00-1.45-.385c-.345.23-.614.558-.822.88-.214.33-.403.713-.57 1.116-.334.804-.614 1.768-.84 2.734a31.365 31.365 0 00-.613 3.58 2.64 2.64 0 01-.945-1.067c-.328-.68-.398-1.534-.398-2.654A1 1 0 005.05 6.05 6.981 6.981 0 003 11a7 7 0 1011.95-4.95c-.592-.591-.98-.985-1.348-1.467-.363-.476-.724-1.063-1.207-2.03zM12.12 15.12A3 3 0 017 13s.879.5 2.5.5c0-1 .5-4 1.25-4.5.5 1 .786 1.293 1.371 1.879A2.99 2.99 0 0113 13a2.99 2.99 0 01-.879 2.121z"
          clip-rule="evenodd"
        />
      </svg>
      Trending in Class
    </h3>

    <!-- Loading state -->
    <div v-if="loading" class="loading-state">
      <div v-for="i in 3" :key="i" class="skeleton-item">
        <div class="skeleton-text"></div>
        <div class="skeleton-meta"></div>
      </div>
    </div>

    <!-- Error state -->
    <div v-else-if="error" class="error-state">
      <p>Unable to load trending highlights</p>
    </div>

    <!-- Empty state -->
    <div v-else-if="trending.length === 0" class="empty-state">
      <p>No trending highlights yet</p>
      <p class="empty-hint">Be the first to highlight something!</p>
    </div>

    <!-- Trending items -->
    <ul v-else class="trending-list">
      <li v-for="item in trending" :key="item.id">
        <component
          :is="trendingPassageRoute(item) ? RouterLink : 'div'"
          :to="trendingPassageRoute(item) || undefined"
          class="trending-item"
          :class="{ 'is-link': trendingPassageRoute(item) }"
          data-testid="trending-item"
        >
          <span class="item-text"
            >"{{ truncateText(item.selected_text, 100) }}"</span
          >
          <span class="item-meta">
            <span class="highlight-count">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                <circle cx="9" cy="7" r="4"></circle>
                <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
                <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
              </svg>
              {{ item.highlight_count }}
              {{ item.highlight_count === 1 ? "person" : "people" }}
              <template v-if="trendingPassageChapter(item)">
                · {{ trendingPassageChapter(item) }}
              </template>
            </span>
            <span class="time-ago">
              {{ formatRelativeTime(item.last_highlighted_at) }}
            </span>
          </span>
        </component>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.trending-highlights {
  background: white;
  border-radius: var(--radius-control);
  border: 1px solid rgb(var(--color-line));
  padding: 0.78125rem;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);
}

.section-title {
  display: flex;
  align-items: center;
  gap: 0.3125rem;
  font-family: "IBM Plex Sans", sans-serif;
  font-size: var(--ui-size-10);
  font-weight: 600;
  color: rgb(var(--color-ink));
  margin: 0 0 0.625rem 0;
}

.fire-icon {
  color: #f97316;
}

.loading-state {
  display: flex;
  flex-direction: column;
  gap: 0.46875rem;
}

.skeleton-item {
  padding: 0.46875rem;
  background: rgb(var(--color-bg));
  border-radius: var(--radius-control);
}

.skeleton-text {
  height: 16px;
  background: rgb(var(--color-line));
  border-radius: var(--radius-control);
  width: 75%;
  margin-bottom: 0.3125rem;
  animation: pulse 1.5s ease-in-out infinite;
}

.skeleton-meta {
  height: 12px;
  background: rgb(var(--color-bg));
  border-radius: var(--radius-control);
  width: 40%;
  animation: pulse 1.5s ease-in-out infinite;
}

@keyframes pulse {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0.5;
  }
}

.error-state,
.empty-state {
  text-align: center;
  padding: 0.9375rem;
  color: rgb(var(--color-mute) / 0.6);
}

.empty-hint {
  font-size: 0.546875rem;
  margin-top: 0.15625rem;
}

.trending-list {
  display: flex;
  flex-direction: column;
  gap: 0.3125rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.trending-item {
  display: block;
  padding: 0.546875rem;
  background: #fefce8;
  border: 1px solid #fef08a;
  border-radius: var(--radius-control);
  color: inherit;
  text-decoration: none;
  transition: all 0.15s;
}

/* Only a passage that goes somewhere looks and behaves like a control. */
.trending-item.is-link:hover {
  background: #fef9c3;
  transform: translateX(2px);
}

.trending-item.is-link:focus-visible {
  outline: 2px solid rgb(var(--color-ink));
  outline-offset: 2px;
}

/* The type was 8.75px and 7.5px (sizes written for the old 10px root):
   the dashboard's own sizes, from the tokens. */
.item-text {
  display: block;
  font-size: var(--ui-size-13);
  color: rgb(var(--color-ink));
  line-height: 1.5;
  margin: 0 0 0.3125rem 0;
  font-style: italic;
}

.item-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  font-size: var(--ui-size-11);
  line-height: 1.4;
  color: rgb(var(--color-mute));
}

.highlight-count {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  min-width: 0;
}

.highlight-count svg {
  flex: none;
  opacity: 0.7;
}

/* The time was the mute colour at 0.6: 2.39:1 on the pale yellow. */
.time-ago {
  flex: none;
  color: rgb(var(--color-mute));
}
</style>
