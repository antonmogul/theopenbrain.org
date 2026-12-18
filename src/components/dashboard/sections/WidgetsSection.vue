<script setup>
/*
 * Creator dashboard "Widgets" section (OPENBRAIN-71): the interactive
 * figures the authors prototyped (src/widgets/catalog.js), which are built
 * into the app, and where each is used in the book: in the text (a widget
 * block), in the figure panel, or still placed by code.
 *
 * Self-contained: loads the catalog lazily (it carries the authors' raw
 * HTML) and its own usage data.
 */
import { computed, onMounted, ref } from "vue";
import {
  SectionHeader,
  BaseCard,
  EmptyState,
  LoadingState,
  ErrorState,
  SearchInput,
  FilterChips,
  SegmentedControl,
} from "@/components/dashboard/shared";
import { hasEmbed } from "@/widgets/embeds";
import { useWidgetUsage } from "@/composables/useWidgetUsage";
import WidgetStudio from "@/widgets/uploaded/WidgetStudio.vue";

const pane = ref("upload");
const panes = [
  { value: "upload", label: "Upload & manage" },
  { value: "catalog", label: "Built-in widgets" },
];
const widgets = ref([]);
const catalogError = ref("");
const catalogLoading = ref(false);
const {
  usage,
  loading: usageLoading,
  error: usageError,
  load,
} = useWidgetUsage();

async function loadCatalog() {
  catalogLoading.value = true;
  catalogError.value = "";
  try {
    const { WIDGETS } = await import("@/widgets/catalog");
    // The compact RetINaBox is the same widget as RetINaBox for the book.
    widgets.value = WIDGETS.filter((w) => w.id !== "retinabox-app");
  } catch (err) {
    console.error("WidgetsSection: catalog failed to load", err);
    catalogError.value = "The widget catalog didn't load. Try again.";
  } finally {
    catalogLoading.value = false;
  }
}
onMounted(() => load());
function selectPane(value) {
  pane.value = value;
  if (value === "catalog" && !widgets.value.length && !catalogLoading.value)
    loadCatalog();
}

const search = ref("");
const filter = ref("all");
const filterOptions = [
  { value: "all", label: "All" },
  { value: "used", label: "In a chapter" },
  { value: "unused", label: "Not used yet" },
  { value: "original", label: "Original only" },
];

const rows = computed(() =>
  widgets.value.map((w) => ({
    ...w,
    builtIn: hasEmbed(w.id),
    places: usage.value.get(w.id) || [],
  }))
);
const shown = computed(() => {
  const q = search.value.trim().toLowerCase();
  return rows.value.filter((w) => {
    if (
      q &&
      ![w.title, w.author, w.chapter, w.desc]
        .join(" ")
        .toLowerCase()
        .includes(q)
    )
      return false;
    if (filter.value === "used") return w.places.length > 0;
    if (filter.value === "unused") return w.places.length === 0;
    if (filter.value === "original") return !w.builtIn;
    return true;
  });
});
const counts = computed(() => ({
  total: rows.value.length,
  used: rows.value.filter((w) => w.places.length).length,
  original: rows.value.filter((w) => !w.builtIn).length,
}));

const WHERE = {
  text: "in the text",
  panel: "in the figure panel",
  code: "placed by code",
};
const editHref = (p) =>
  p.chapterSlug ? `/dashboard/chapters/${p.chapterSlug}` : null;
</script>

<template>
  <div class="widgets-section">
    <SegmentedControl
      aria-label="Widget library"
      :options="panes"
      :model-value="pane"
      @update:model-value="selectPane"
    />
    <!-- Keep the studio mounted while browsing so a draft survives. -->
    <!-- Authors' widgets from Claude: upload, check, publish (OPENBRAIN-105) -->
    <WidgetStudio
      v-show="pane === 'upload'"
      class="section"
      :usage="usageLoading || usageError ? null : usage"
    />

    <section v-if="pane === 'catalog'" class="section">
      <SectionHeader
        eyebrow="Book"
        title="Built-in widgets"
        subtitle="The authors' interactive figures. Add one to a chapter from its chapter page: “+ Widget” in the text, or “Widget in panel” beside a paragraph."
      />

      <LoadingState v-if="catalogLoading" message="Loading widgets…" />
      <ErrorState
        v-else-if="catalogError"
        :message="catalogError"
        @retry="loadCatalog"
      />
      <template v-else>
        <p class="ws-summary">
          {{ counts.total }} widgets · {{ counts.used }} in a chapter ·
          {{ counts.original }} only as the author's original
          <span v-if="usageLoading"> · checking chapters…</span>
        </p>
        <p v-if="usageError" class="ws-warn" role="alert">{{ usageError }}</p>

        <div class="ws-tools">
          <SearchInput v-model="search" placeholder="Search widgets…" />
          <FilterChips v-model="filter" :options="filterOptions" />
        </div>

        <EmptyState
          v-if="!shown.length"
          title="No widgets match"
          message="Try another search or filter."
          action-label="Clear filters"
          @action="
            search = '';
            filter = 'all';
          "
        />
        <ul v-else class="ws-grid">
          <li v-for="w in shown" :key="w.id">
            <BaseCard class="ws-card">
              <div class="ws-head">
                <h3 class="ws-title">{{ w.title }}</h3>
                <span
                  class="ws-chip"
                  :class="w.builtIn ? 'is-built' : 'is-original'"
                  >{{ w.builtIn ? "Built in" : "Original only" }}</span
                >
              </div>
              <p class="ws-meta">{{ w.author }} · {{ w.chapter }}</p>
              <p class="ws-desc">{{ w.desc }}</p>

              <div class="ws-used">
                <span class="ws-label">Used in</span>
                <ul v-if="w.places.length" class="ws-places">
                  <li v-for="(p, i) in w.places" :key="i">
                    <a v-if="editHref(p)" :href="editHref(p)">{{
                      p.chapter
                    }}</a>
                    <span v-else>{{ p.chapter }}</span>
                    <template v-if="p.section"> · {{ p.section }}</template>
                    <span class="ws-where"> — {{ WHERE[p.where] }}</span>
                  </li>
                </ul>
                <p v-else class="ws-none">
                  {{
                    w.builtIn
                      ? "Not in a chapter yet."
                      : "Not in the reader yet: only the author's original HTML exists."
                  }}
                </p>
              </div>

              <div class="ws-actions">
                <a
                  v-if="w.vuePath"
                  :href="w.vuePath"
                  target="_blank"
                  rel="noopener"
                  class="ws-link"
                  >Open ↗</a
                >
                <a
                  href="/widgets"
                  target="_blank"
                  rel="noopener"
                  class="ws-link"
                  >Compare with the original ↗</a
                >
              </div>
            </BaseCard>
          </li>
        </ul>
      </template>
    </section>
  </div>
</template>

<style scoped>
.widgets-section {
  display: grid;
  gap: 1.5rem;
  grid-template-columns: minmax(0, 1fr);
}
.widgets-section > .segmented {
  justify-self: start;
}
.section {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}
.ws-summary,
.ws-warn {
  margin: 0;
  font-family: var(--font-ui);
  font-size: var(--ui-size-14);
  color: rgb(var(--color-mute));
}
/* Magenta text is 3.8–4.2 : 1 on the dashboard's grounds; deepened with ink it
   is over 7 : 1, as the filter chips and badges are (OPENBRAIN-72). */
.ws-warn {
  color: color-mix(
    in srgb,
    rgb(var(--color-accent)) 55%,
    rgb(var(--color-ink))
  );
}
.ws-tools {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
  margin-bottom: 16px;
}
.ws-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 340px), 1fr));
  gap: 16px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.ws-card {
  display: grid;
  gap: 8px;
  height: 100%;
  align-content: start;
  font-family: var(--font-ui);
}
.ws-head {
  display: flex;
  gap: 8px;
  align-items: flex-start;
  justify-content: space-between;
}
.ws-title {
  margin: 0;
  font-size: var(--ui-size-16);
  line-height: 1.3;
}
.ws-chip {
  flex: none;
  padding: 2px 8px;
  border-radius: var(--radius-control);
  font-family: var(--font-mono);
  font-size: var(--ui-size-10);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  white-space: nowrap;
}
.ws-chip.is-built {
  background: rgb(var(--color-complete) / 0.15);
  color: rgb(var(--color-ink));
}
.ws-chip.is-original {
  background: rgb(var(--color-warn) / 0.18);
  color: rgb(var(--color-ink));
}
.ws-meta {
  margin: 0;
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  letter-spacing: 0.04em;
  color: rgb(var(--color-mute));
}
.ws-desc {
  margin: 0;
  font-size: var(--ui-size-14);
  line-height: 1.45;
}
.ws-used {
  display: grid;
  gap: 4px;
  padding-top: 8px;
  border-top: 1px solid rgb(var(--color-line));
  font-size: var(--ui-size-13);
}
.ws-label {
  font-family: var(--font-mono);
  font-size: var(--ui-size-10);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: rgb(var(--color-mute));
}
.ws-places {
  display: grid;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.ws-places a {
  color: color-mix(
    in srgb,
    rgb(var(--color-accent)) 55%,
    rgb(var(--color-ink))
  );
  text-decoration: underline;
  text-decoration-color: rgb(var(--color-accent));
  text-underline-offset: 3px;
}
.ws-where,
.ws-none {
  color: rgb(var(--color-mute));
}
.ws-none {
  margin: 0;
}
.ws-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 4px;
}
.ws-link {
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: rgb(var(--color-ink));
}
/* Under a finger a card's links are 32px lines, not 26 (OPENBRAIN-72). */
@media (pointer: coarse) {
  .ws-link {
    display: inline-flex;
    align-items: center;
    min-height: 32px;
  }
}
</style>
