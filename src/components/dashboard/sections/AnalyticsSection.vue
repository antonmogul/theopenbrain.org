<script setup>
// Creator-dashboard "Analytics" section (#11 split). Presentational: parent
// owns the useDashboardAnalytics instance.
import { computed, ref, watch, useId } from "vue";
import { countOf, highlightQuote } from "@/utils/format";
import {
  SectionHeader,
  BaseCard,
  StatCard,
  StatGrid,
  ListRow,
  StatusBadge,
  EmptyState,
  LoadingState,
  ErrorState,
  SegmentedControl,
} from "@/components/dashboard/shared";

const props = defineProps({
  analyticsLoading: { type: Boolean, default: false },
  analyticsError: { type: [String, null], default: null },
  analyticsAccessDenied: { type: Boolean, default: false },
  analyticsDateRange: { type: String, default: "7days" },
  analyticsRangeOptions: { type: Array, default: () => [] },
  analyticsMetrics: { type: Object, default: () => ({}) },
  analyticsChartData: {
    type: Object,
    default: () => ({ labels: [], datasets: [] }),
  },
  contentPerformance: { type: Array, default: () => [] },
  quizPerformance: { type: Array, default: () => [] },
  trendingHighlights: { type: Array, default: () => [] },
});

defineEmits(["fetch", "range-change"]);
const dailyCounts = computed(
  () => props.analyticsChartData.datasets[0]?.data || []
);
const peak = computed(() => Math.max(1, ...dailyCounts.value));
const selectedDay = ref(0);
const chartHelpId = useId();
watch(
  dailyCounts,
  (days) => {
    selectedDay.value = Math.max(0, days.length - 1);
  },
  { immediate: true }
);
const dayDescription = computed(() => {
  const count = dailyCounts.value[selectedDay.value];
  return `${props.analyticsChartData.labels[selectedDay.value]} · ${countOf(count, "user")}`;
});
function chapterCounts(item) {
  return [
    countOf(item.uniqueUsers, "unique signed-in user"),
    countOf(item.views, "page view"),
    countOf(item.unidentifiedViews, "view") + " without a user ID",
  ].join(" · ");
}
function pointToDay(event) {
  if (event.pointerType !== "mouse") return;
  const { left, width } = event.currentTarget.getBoundingClientRect();
  const count = dailyCounts.value.length;
  selectedDay.value = Math.min(
    count - 1,
    Math.max(0, Math.floor(((event.clientX - left) / width) * count))
  );
}
</script>

<template>
  <section class="section">
    <SectionHeader eyebrow="Community · Analytics" title="Recorded activity">
      <template #actions>
        <SegmentedControl
          :model-value="analyticsDateRange"
          :options="analyticsRangeOptions"
          aria-label="Analytics date range"
          @update:model-value="$emit('range-change', $event)"
        />
      </template>
    </SectionHeader>

    <BaseCard padding="md">
      <p class="analytics-note">
        Visit tracking is not currently emitted by the app. These figures
        describe stored events available to your account, not total chapter
        readership. No recorded events does not mean there were no visitors.
      </p>
      <details class="analytics-note">
        <summary>How the counts work</summary>
        Unique signed-in users count distinct user IDs in the selected rolling
        date range. Chapter counts use page-view events only. Repeated views by
        one user count once per chapter. Views without a user ID are counted as
        views only. Anonymous unique visitors cannot be determined.
      </details>
    </BaseCard>

    <ErrorState
      v-if="analyticsAccessDenied"
      title="Access denied"
      message="A signed-in creator account with analytics read access is required."
      :show-retry="false"
    />
    <LoadingState v-else-if="analyticsLoading" message="Loading analytics…" />
    <ErrorState
      v-else-if="analyticsError"
      message="We couldn’t load the activity for this date range. Try again or choose a shorter range."
      @retry="$emit('fetch')"
    />

    <template v-else>
      <!-- Overview metrics -->
      <StatGrid :columns="4">
        <StatCard
          icon="users"
          :value="analyticsMetrics.activeUsers"
          label="Unique signed-in users"
        />
        <StatCard
          icon="book"
          :value="analyticsMetrics.totalPageViews"
          label="Recorded page views"
        />
        <StatCard
          icon="chart"
          :value="analyticsMetrics.unidentifiedPageViews || 0"
          label="Views without a user ID"
        />
        <StatCard
          icon="quiz"
          :value="analyticsMetrics.quizCompletionRate ?? '—'"
          :suffix="analyticsMetrics.quizCompletionRate == null ? '' : '%'"
          label="Quiz pass rate"
        />
      </StatGrid>

      <!-- Engagement chart -->
      <BaseCard>
        <h3 class="card-title">Daily unique signed-in users (UTC)</h3>
        <div class="chart-wrapper mt-3">
          <EmptyState
            v-if="!dailyCounts.length"
            title="No engagement data for this period"
            message="Only recorded events in the selected date range appear here."
          />
          <template v-else>
            <div class="chart-readout">
              <strong>{{ dayDescription }}</strong>
              <span :id="chartHelpId"
                >Choose a day on the chart or use the arrow keys.</span
              >
            </div>
            <div class="chart-bars" :class="{ dense: dailyCounts.length > 12 }">
              <div
                v-for="(value, index) in dailyCounts"
                :key="index"
                class="chart-bar-col"
                :class="{ current: index === selectedDay }"
                aria-hidden="true"
              >
                <div
                  class="chart-bar"
                  :style="{ height: (value / peak) * 100 + '%' }"
                >
                  <span class="bar-value">{{ value }}</span>
                </div>
              </div>
              <input
                v-model.number="selectedDay"
                type="range"
                min="0"
                :max="dailyCounts.length - 1"
                aria-label="Daily unique signed-in users, UTC"
                :aria-valuetext="dayDescription"
                :aria-describedby="chartHelpId"
                @pointermove="pointToDay"
              />
            </div>
            <div class="chart-axis" aria-hidden="true">
              <span>{{ analyticsChartData.labels[0] }}</span>
              <span v-if="dailyCounts.length > 3">{{
                analyticsChartData.labels[Math.floor(dailyCounts.length / 2)]
              }}</span>
              <span>{{ analyticsChartData.labels.at(-1) }}</span>
            </div>
          </template>
        </div>
      </BaseCard>

      <!-- Two-column performance tables -->
      <div class="grid-2">
        <BaseCard padding="md">
          <h3 class="card-title sm">Chapter visits</h3>
          <p class="analytics-note">
            <template v-if="analyticsMetrics.unassignedPageViews">
              {{
                countOf(
                  analyticsMetrics.unassignedPageViews,
                  "recorded page view"
                )
              }}
              {{ analyticsMetrics.unassignedPageViews === 1 ? "has" : "have" }}
              no chapter assigned and
              {{ analyticsMetrics.unassignedPageViews === 1 ? "is" : "are" }}
              excluded from the chapter list.
            </template>
            A user reading several chapters appears once in each chapter.
          </p>
          <EmptyState
            v-if="contentPerformance.length === 0"
            title="No chapter data available"
          />
          <div v-else class="mt-3">
            <ListRow
              v-for="(item, index) in contentPerformance"
              :key="item.id || index"
              :label="`${index + 1}. ${item.title}`"
              :hint="chapterCounts(item)"
            />
          </div>
        </BaseCard>

        <BaseCard padding="md">
          <h3 class="card-title sm">Quiz performance</h3>
          <EmptyState
            v-if="quizPerformance.length === 0"
            title="No quiz attempts recorded"
          />
          <div v-else class="mt-3">
            <ListRow
              v-for="(item, index) in quizPerformance"
              :key="index"
              :label="`${index + 1}. ${item.title}`"
              :hint="`${item.avgScore}% avg`"
            />
          </div>
        </BaseCard>
      </div>

      <BaseCard padding="md">
        <h3 class="card-title sm">Trending highlights</h3>
        <EmptyState
          v-if="trendingHighlights.length === 0"
          title="No highlights recorded"
        />
        <div v-else class="mt-3">
          <ListRow
            v-for="(item, index) in trendingHighlights"
            :key="index"
            :label="highlightQuote(item, 100)"
          >
            <StatusBadge variant="accent">{{
              countOf(item.highlight_count, "user")
            }}</StatusBadge>
          </ListRow>
        </div>
      </BaseCard>
    </template>
  </section>
</template>

<style scoped>
@import "@/styles/dashboard-layout.css";
.analytics-note {
  font-size: var(--ui-size-13);
  line-height: 1.5;
  color: rgb(var(--color-mute));
}
.analytics-note summary {
  font: 500 var(--ui-size-14)/1.5 var(--font-body);
  color: rgb(var(--color-ink));
  cursor: pointer;
  padding-block: 0.65rem;
}
.analytics-note[open] {
  padding-bottom: 0.5rem;
}

.chart-readout,
.chart-axis {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5rem;
  font-size: var(--ui-size-13);
  color: rgb(var(--color-mute));
}
.chart-readout strong {
  font-size: var(--ui-size-16);
  font-weight: 500;
  color: rgb(var(--color-ink));
}
.chart-axis {
  font: var(--ui-size-12)/1.5 var(--font-mono);
  margin-top: 0.5rem;
}
.chart-bars {
  display: flex;
  position: relative;
  height: 11.5rem;
  margin-top: 2rem;
  border-bottom: 1px solid rgb(var(--color-line));
  background: repeating-linear-gradient(
    to top,
    transparent 0 calc(25% - 1px),
    rgb(var(--color-line) / 0.65) calc(25% - 1px) 25%
  );
}
.chart-bars input {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  cursor: crosshair;
  opacity: 0;
}
.chart-bars:focus-within {
  outline: 2px solid rgb(var(--color-ink));
  outline-offset: 4px;
}
.chart-bar-col {
  display: flex;
  align-items: end;
  justify-content: center;
  flex: 1;
  min-width: 0;
}
.chart-bar {
  position: relative;
  width: 75%;
  max-width: 2.625rem;
  background: color-mix(
    in srgb,
    rgb(var(--color-accent)) 90%,
    rgb(var(--color-ink))
  );
}
.current {
  background: rgb(var(--color-accent) / 0.1);
  box-shadow: inset 0 -3px rgb(var(--color-ink));
}
.current .chart-bar {
  background: rgb(var(--color-ink));
}
.bar-value {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  top: -1.375rem;
  font: 500 var(--ui-size-12)/1.4 var(--font-mono);
}
.dense .bar-value {
  display: none;
}
@media (max-width: 540px) {
  .chart-bars {
    height: 9rem;
  }
  .bar-value {
    font-size: var(--ui-size-11);
  }
}
</style>
