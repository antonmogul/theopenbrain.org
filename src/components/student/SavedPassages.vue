<script setup>
import { computed, onScopeDispose, ref, watch } from "vue";
import { useAuth } from "@/composables/useAuth";
import { useCrudResource } from "@/composables/useCrudResource";
import { readDashboardRows } from "@/composables/dashboardReadRows";
import { HIGHLIGHT_HEX } from "@/composables/useHighlights";
import {
  trendingPassageRoute,
  trendingPassageChapter,
} from "@/composables/useTrendingHighlights";
import { authedRequest } from "@/services/api/client";
import { relativeShort } from "@/utils/format";
import {
  BaseCard,
  Button,
  EmptyState,
  ErrorState,
  LoadingState,
  SearchInput,
} from "@/components/dashboard/shared";

const props = defineProps({
  notes: Boolean,
  preview: Boolean,
});
const { user } = useAuth();
const kind = computed(() => (props.notes ? "notes" : "highlights"));
const term = ref("");
const pageSize = 12;
const shown = ref(pageSize);
let requestId = 0;
onScopeDispose(() => requestId++);
const { list, loading, error, runFetch } = useCrudResource({
  request: (endpoint) => {
    if (props.preview) return authedRequest(endpoint + "&limit=3");
    const current = requestId;
    return readDashboardRows(endpoint, () => current === requestId);
  },
  logLabel: "SavedPassages",
});

// Notes can be attached directly to a paragraph or via the original highlight.
// The explicit sections FK disambiguates the section's anchor paragraph.
const passage =
  "paragraph_id,paragraph:paragraphs(section:sections!section_id(module:modules(slug,order_index,title)))";
function load() {
  const current = ++requestId;
  const owner = user.value?.id;
  if (!owner) return;
  const fields = props.notes
    ? `content,highlight:highlights(selected_text,color,${passage})`
    : "selected_text,color,tags";
  const until = encodeURIComponent(new Date().toISOString());
  return runFetch(
    `${kind.value}?user_id=eq.${owner}&select=id,created_at,${passage},${fields}&created_at=lte.${until}&order=created_at.desc,id.desc`,
    { shouldCommit: () => current === requestId && owner === user.value?.id }
  );
}
watch(
  [() => user.value?.id, kind, () => props.preview],
  () => {
    list.value = [];
    term.value = "";
    shown.value = pageSize;
    load();
  },
  { immediate: true }
);
watch(term, () => (shown.value = pageSize));
const entries = computed(() =>
  list.value.map((row) => {
    const source = trendingPassageRoute(row) ? row : row.highlight;
    return {
      id: row.id,
      content: row.content,
      quote: row.selected_text || row.highlight?.selected_text,
      tags: Array.isArray(row.tags) ? row.tags : [],
      color:
        HIGHLIGHT_HEX[row.color || row.highlight?.color] ||
        HIGHLIGHT_HEX.yellow,
      date: relativeShort(row.created_at),
      to: trendingPassageRoute(source),
      chapter: trendingPassageChapter(source),
    };
  })
);
const matches = computed(() => {
  const query = term.value.trim().toLowerCase();
  return query
    ? entries.value.filter((row) =>
        [row.content, row.quote, row.chapter, ...row.tags].some((value) =>
          String(value ?? "")
            .toLowerCase()
            .includes(query)
        )
      )
    : entries.value;
});
</script>

<template>
  <div class="saved">
    <LoadingState v-if="loading" :message="'Loading ' + kind + '…'" />
    <ErrorState
      v-else-if="error"
      :title="'Couldn’t load your ' + kind"
      message="Check your connection and try again."
      @retry="load"
    />
    <EmptyState
      v-else-if="!entries.length"
      :title="'No ' + kind + ' yet'"
      :message="
        notes
          ? 'Write a note while reading to save it here.'
          : 'Select a passage in a chapter and choose a highlight colour to save it here.'
      "
    />
    <template v-else>
      <div v-if="!preview" class="search-bar">
        <SearchInput
          v-model="term"
          :placeholder="
            notes
              ? 'Search notes, quotes or chapters'
              : 'Search highlights, tags or chapters'
          "
          :debounce="100"
        />
        <span role="status"
          >{{ matches.length }} of {{ entries.length }} {{ kind }}</span
        >
      </div>
      <EmptyState
        v-if="!matches.length"
        :title="'No matching ' + kind"
        message="Try a shorter phrase or a different chapter."
        action-label="Clear search"
        @action="term = ''"
      />
      <div v-else class="entries" :class="{ preview }">
        <BaseCard
          v-for="entry in matches.slice(0, shown)"
          :key="entry.id"
          as="article"
        >
          <blockquote v-if="entry.quote" :style="{ '--mark': entry.color }">
            <span>{{ entry.quote }}</span>
          </blockquote>
          <p v-if="entry.content" class="note">{{ entry.content }}</p>
          <p v-if="entry.tags.length" class="tags">
            {{ entry.tags.join(" · ") }}
          </p>
          <footer>
            <router-link v-if="entry.to" :to="entry.to"
              >{{ entry.chapter || "Open passage" }} →</router-link
            ><span>{{ entry.date }}</span>
          </footer>
        </BaseCard>
      </div>
      <Button
        v-if="matches.length > shown"
        variant="outline"
        @click="shown += pageSize"
        >Show more {{ kind }}</Button
      >
    </template>
  </div>
</template>

<style scoped>
.saved,
.entries {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 1rem;
}
.entries:not(.preview) {
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 20rem), 1fr));
  align-items: start;
}
.search-bar,
footer {
  display: flex;
  gap: 0.75rem;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  font-size: var(--ui-size-13);
  color: rgb(var(--color-mute));
}
.search-bar .search {
  flex: 1 1 20rem;
  max-width: 34rem;
}
blockquote,
.note,
.tags {
  margin: 0 0 0.875rem;
  line-height: 1.65;
  white-space: pre-wrap;
}
blockquote span {
  background: color-mix(in srgb, var(--mark) 32%, transparent);
  box-decoration-break: clone;
  padding: 0.1rem;
}
.preview blockquote {
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.tags {
  color: rgb(var(--color-mute));
  font-size: var(--ui-size-14);
}
footer a {
  color: rgb(var(--color-ink));
  font-weight: 500;
  text-decoration: underline;
  text-underline-offset: 0.2em;
  padding: 0.5rem 0;
}
footer a:hover {
  text-decoration-thickness: 2px;
}
</style>
