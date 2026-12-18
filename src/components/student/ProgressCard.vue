<script setup>
import { publicAsset } from "@/helper/publicAsset.mjs";
import { coverForModule } from "@/helper/chapterCover";
import { computed } from "vue";
import { shortDate } from "@/utils/format";

const props = defineProps({
  continueReading: {
    type: Object,
    default: null,
  },
});

// A card needs somewhere to go: a module without a slug has no reader route,
// and a router-link to null breaks the whole dashboard.
const hasContent = computed(
  () => !!props.continueReading?.module && !!continueRoute.value
);

const module = computed(() => props.continueReading?.module || {});
const course = computed(() => props.continueReading?.course || {});
const scrollPosition = computed(() =>
  Math.min(100, Math.max(0, Number(props.continueReading?.scrollPosition) || 0))
);

const starting = computed(
  () =>
    hasContent.value &&
    !props.continueReading?.lastAccessedAt &&
    scrollPosition.value === 0
);
const action = computed(() =>
  !hasContent.value
    ? "Browse chapters"
    : starting.value
      ? "Start reading"
      : "Continue reading"
);

const continueRoute = computed(() => {
  if (!module.value.slug) return null;
  const query = { resume: "1" };
  const courseId = props.continueReading?.courseId || course.value.id;
  if (courseId) query.courseId = courseId;
  return {
    name: "chapter",
    params: {
      number: module.value.order_index ?? module.value.courseModuleOrder ?? 1,
      slug: module.value.slug,
    },
    query,
  };
});

// The chapter list hands over the stored timestamp as text and the course
// list a Date; an unreadable value shows no time rather than breaking the page.
function formatRelativeTime(value) {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  const now = new Date();
  const diffMs = now - date;
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return "just now";
  if (diffMins < 60) return `${diffMins} min ago`;
  if (diffHours < 24) return `${diffHours} hour${diffHours > 1 ? "s" : ""} ago`;
  if (diffDays < 7) return `${diffDays} day${diffDays > 1 ? "s" : ""} ago`;

  // Day first, the month as a word: the machine's own numeric date reads as
  // 11/5 or 5/11 depending on the computer (OPENBRAIN-74).
  return shortDate(date, { withYear: true });
}

const lastAccessed = computed(() =>
  formatRelativeTime(props.continueReading?.lastAccessedAt)
);
</script>

<template>
  <router-link
    class="progress-card"
    :to="hasContent ? continueRoute : '/chapters'"
    :aria-label="
      hasContent
        ? starting
          ? `Start reading ${module.title}`
          : `Continue reading ${module.title} at ${Math.round(scrollPosition)} percent`
        : 'Browse chapters'
    "
  >
    <div class="card-content">
      <div class="card-header">
        <span class="card-label">{{
          hasContent ? action : "The Open Brain"
        }}</span>
        <span v-if="hasContent && lastAccessed" class="last-accessed">{{
          lastAccessed
        }}</span>
      </div>
      <h3 class="module-title">
        {{ hasContent ? module.title : "Find your next chapter" }}
      </h3>
      <p v-if="hasContent && course.title" class="course-name">
        {{ course.title }}
      </p>
      <div v-if="hasContent" class="progress-section">
        <div
          class="progress-bar"
          role="progressbar"
          aria-label="Reading progress"
          aria-valuemin="0"
          aria-valuemax="100"
          :aria-valuenow="Math.round(scrollPosition)"
        >
          <div
            class="progress-fill"
            :style="{ width: scrollPosition + '%' }"
          ></div>
        </div>
        <span>{{ Math.round(scrollPosition) }}% read</span>
      </div>
      <p v-else class="course-name">Open a chapter to save your place here.</p>
      <span class="card-action"
        >{{ action }} <span aria-hidden="true">→</span></span
      >
    </div>
    <div class="cover">
      <img
        :src="
          publicAsset(
            hasContent
              ? coverForModule(module)
              : '/publicAssets/images/attention-matisse-reader.jpg'
          )
        "
        alt=""
      />
    </div>
  </router-link>
</template>
<style scoped>
.progress-card {
  background: rgb(var(--color-dark-surface));
  display: grid;
  grid-template-columns: minmax(0, 1.45fr) minmax(0, 1fr);
  color: white;
  text-decoration: none;
}
.card-content {
  padding: clamp(1.5rem, 3vw, 3rem);
}
.card-header,
.progress-section {
  display: flex;
  align-items: center;
  gap: 1rem;
  font: var(--ui-size-13)/1.4 var(--font-mono);
}
.card-header {
  flex-wrap: wrap;
  gap: 0.5rem 1rem;
}
.card-label {
  font-weight: 500;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: rgb(var(--color-complete));
}
.last-accessed,
.course-name {
  color: rgb(255 255 255/0.8);
}
.module-title {
  font: 500 clamp(1.65rem, 2.65vw, 2.75rem)/1.12 var(--font-body);
  letter-spacing: -0.025em;
  margin: 0.75rem 0;
}
.course-name {
  font-size: var(--ui-size-15);
  margin: 0;
}
.progress-section {
  margin-top: 1.25rem;
}
.progress-bar {
  flex: 1;
  height: 6px;
  background: rgb(255 255 255/0.23);
}
.progress-fill {
  height: 100%;
  background: rgb(var(--color-complete));
}
.card-action {
  display: inline-flex;
  gap: 1rem;
  align-items: center;
  margin-top: 1.5rem;
  padding: 0.65rem 1.15rem;
  background: rgb(var(--color-complete));
  color: rgb(var(--color-dark-surface));
  font-size: var(--ui-size-15);
  font-weight: 600;
}
.progress-card:hover .card-action {
  background: white;
}
.cover {
  position: relative;
}
.cover img {
  position: absolute;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: 50% 30%;
}
@media (max-width: 650px) {
  .progress-card {
    grid-template-columns: minmax(0, 1fr);
  }
  .cover {
    grid-row: 1;
    height: clamp(7rem, 31vw, 10rem);
  }
  .card-content {
    padding: 1.25rem;
  }
  .card-header {
    font-size: var(--ui-size-11);
  }
}
</style>
