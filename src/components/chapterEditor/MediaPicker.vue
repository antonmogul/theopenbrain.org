<script setup>
import { publicAsset } from "@/helper/publicAsset.mjs";
/*
 * MediaPicker — pick an item from the media library (OPENBRAIN-61): an image
 * to insert as an image block, or a Lottie / video / YouTube item to use as a
 * paragraph's figure. `types` limits what's offered. Emits `pick` with the
 * media row, or `remove` when editing an existing figure.
 *
 * The library holds every chapter's media, so the picker narrows it
 * (OPENBRAIN-71): to this chapter first, when it is told which rows those
 * are (`chapterIds`, or the chapter editor's provided "chapterMediaIds"),
 * with "All chapters" one press away; by kind, when more than one is
 * offered; and by a search over title, key and caption.
 */
import { computed, inject, ref, unref, watch } from "vue";
import {
  BaseModal,
  Button,
  FilterChips,
  SearchInput,
  SegmentedControl,
} from "@/components/dashboard/shared";
import DashboardNavIcon from "@/components/dashboard/shared/DashboardNavIcon.vue";
import { imageUrl } from "@/editor/media.mjs";
import ImageUpload from "./ImageUpload.vue";
import LottieUpload from "./LottieUpload.vue";
import { parseYouTube } from "@/editor/video.mjs";

const props = defineProps({
  open: { type: Boolean, default: false },
  loading: Boolean,
  media: { type: Array, default: () => [] },
  types: { type: Array, default: () => ["image"] },
  title: { type: String, default: "Choose media" },
  /** Id of the current choice (a paragraph's figure), to mark and remove. */
  currentId: { type: String, default: null },
  /** Offer an upload above the library (images only), for this chapter. */
  uploadSlug: { type: String, default: null },
  /** Label of the button that clears the current choice. */
  removeLabel: { type: String, default: "Remove figure" },
  /** Offer "Add a YouTube video" (OPENBRAIN-70 D2); emits `youtube`. */
  allowYoutube: { type: Boolean, default: false },
  /** Offer a Lottie upload for this chapter (OPENBRAIN-70 B4). */
  lottieUploadSlug: { type: String, default: null },
  /**
   * Ids of the rows that belong to the chapter being edited (a Set or an
   * array). With it the picker opens on "This chapter". Without it, and
   * outside the chapter editor, there is no such filter.
   */
  chapterIds: { type: [Array, Set], default: null },
});
const emit = defineEmits(["pick", "uploaded", "remove", "close", "youtube"]);

const ytUrl = ref("");
const ytTitle = ref("");
const ytId = computed(() => parseYouTube(ytUrl.value));
function addYoutube() {
  if (!ytId.value) return;
  emit("youtube", { youtubeId: ytId.value, title: ytTitle.value.trim() });
  ytUrl.value = "";
  ytTitle.value = "";
}

// ---- narrowing the library (OPENBRAIN-71) ----
const KINDS = [
  { value: "image", label: "Images", types: ["image"] },
  { value: "animation", label: "Animations", types: ["lottie"] },
  { value: "video", label: "Videos", types: ["video", "youtube"] },
  { value: "widget", label: "Widgets", types: ["widget"] },
];
const KIND_NAMES = {
  image: "Image",
  lottie: "Animation",
  video: "Video",
  youtube: "YouTube video",
  widget: "Widget",
};
const kindName = (m) => KIND_NAMES[m.media_type] || m.media_type;

const providedIds = inject("chapterMediaIds", null);
const chapterSet = computed(() => {
  const ids = props.chapterIds ?? unref(providedIds);
  return ids ? new Set(ids) : null;
});
// The current choice is always "here", wherever it came from.
const inChapter = (m) =>
  !!chapterSet.value?.has(m.id) || m.id === props.currentId;

const offered = computed(() =>
  props.media.filter((m) => props.types.includes(m.media_type))
);
const hasScope = computed(
  () => !!chapterSet.value && offered.value.some(inChapter)
);

const search = ref("");
const scope = ref("all"); // "chapter" | "all"
const kind = ref(""); // a KINDS value, or "" for every kind
watch(
  () => props.open && !props.loading,
  (open) => {
    if (!open) return;
    search.value = "";
    kind.value = "";
    scope.value = hasScope.value ? "chapter" : "all";
  },
  { immediate: true }
);

const matches = (m, q) =>
  !q ||
  [
    m.title,
    m.animation_key,
    m.config?.caption,
    ...(Array.isArray(m.config?.images)
      ? m.config.images.flatMap((frame) => [frame?.alt, frame?.caption])
      : []),
  ].some((text) => text && String(text).toLowerCase().includes(q));

// What the search finds, before the two filters.
const found = computed(() => {
  const q = search.value.trim().toLowerCase();
  return offered.value.filter((m) => matches(m, q));
});
const scoped = computed(() =>
  hasScope.value && scope.value === "chapter"
    ? found.value.filter(inChapter)
    : found.value
);
const ofKind = (list) => {
  const types = KINDS.find((k) => k.value === kind.value)?.types;
  return types ? list.filter((m) => types.includes(m.media_type)) : list;
};
const items = computed(() => ofKind(scoped.value));
// What the same search and kind would find in the other chapters.
const elsewhere = computed(() =>
  hasScope.value && scope.value === "chapter"
    ? ofKind(found.value).length - items.value.length
    : 0
);

const scopeOptions = computed(() => [
  {
    value: "chapter",
    label: `This chapter (${found.value.filter(inChapter).length})`,
  },
  { value: "all", label: `All chapters (${found.value.length})` },
]);
const kindOptions = computed(() => {
  const kinds = KINDS.filter((k) =>
    k.types.some((t) => props.types.includes(t))
  );
  if (kinds.length < 2) return [];
  return [
    { value: "", label: "All", count: scoped.value.length },
    ...kinds.map((k) => ({
      value: k.value,
      label: k.label,
      count: scoped.value.filter((m) => k.types.includes(m.media_type)).length,
    })),
  ];
});
const summary = computed(() => {
  const n = items.value.length;
  const narrowed = search.value.trim() || kind.value;
  const where =
    hasScope.value && scope.value === "chapter" ? " in this chapter" : "";
  return `${n} ${n === 1 ? "item" : "items"}${narrowed ? " found" : ""}${where}`;
});
const elsewhereLabel = computed(() =>
  elsewhere.value === 1
    ? "Show 1 more from other chapters"
    : `Show ${elsewhere.value} more from other chapters`
);

const unavailable = ref(new Set());
function thumb(m) {
  if (unavailable.value.has(m.id)) return "";
  if (m.media_type === "image") return imageUrl(m.image_file_url);
  if (m.media_type === "youtube" && m.youtube_id)
    return `https://i.ytimg.com/vi/${m.youtube_id}/mqdefault.jpg`;
  return "";
}
</script>

<template>
  <BaseModal
    :model-value="open"
    :title="title"
    size="xl"
    @close="emit('close')"
  >
    <section v-if="uploadSlug !== null" class="mp-upload" aria-label="Upload">
      <h3 class="mp-h">Upload a new image</h3>
      <ImageUpload
        :slug="uploadSlug"
        action-label="Upload and add"
        @uploaded="(e) => emit('uploaded', e)"
      />
      <h3 class="mp-h">Or choose from the library</h3>
    </section>
    <section
      v-if="lottieUploadSlug !== null"
      class="mp-upload"
      aria-label="Upload an animation"
    >
      <h3 class="mp-h">Upload a Lottie animation</h3>
      <LottieUpload
        :slug="lottieUploadSlug"
        action-label="Upload and use"
        @uploaded="(e) => emit('uploaded', e)"
      />
    </section>
    <section v-if="allowYoutube" class="mp-upload" aria-label="YouTube">
      <h3 class="mp-h">Add a YouTube video</h3>
      <form class="mp-yt" @submit.prevent="addYoutube">
        <input
          v-model="ytUrl"
          type="url"
          placeholder="https://www.youtube.com/watch?v=…"
          aria-label="YouTube link"
        />
        <input
          v-model="ytTitle"
          type="text"
          placeholder="Title"
          aria-label="Video title"
        />
        <Button
          variant="outline"
          size="sm"
          :disabled="!ytId"
          @click="addYoutube"
          >Add</Button
        >
      </form>
      <p v-if="ytUrl && !ytId" class="mp-yt-error" role="alert">
        That isn't a YouTube video link.
      </p>
    </section>
    <p v-if="loading" class="mp-empty" role="status">Loading figures…</p>
    <template v-else>
      <div class="mp-filters">
        <SearchInput
          v-model="search"
          class="mp-search"
          :debounce="0"
          placeholder="Search by title or caption…"
          aria-label="Search the library"
        />
        <SegmentedControl
          v-if="hasScope"
          v-model="scope"
          :options="scopeOptions"
          aria-label="Which chapters"
        />
        <FilterChips
          v-if="kindOptions.length"
          v-model="kind"
          class="mp-kinds"
          :options="kindOptions"
          show-counts
          role="group"
          aria-label="Kind of media"
        />
      </div>
      <p class="mp-summary" role="status">
        {{ summary }}.
        <button
          v-if="elsewhere"
          type="button"
          class="mp-more"
          @click="scope = 'all'"
        >
          {{ elsewhereLabel }}
        </button>
      </p>
      <ul v-if="items.length" class="mp-grid">
        <li v-for="m in items" :key="m.id">
          <button
            type="button"
            class="mp-item"
            :class="{ 'is-current': m.id === currentId }"
            :aria-current="m.id === currentId ? 'true' : undefined"
            @click="emit('pick', m)"
          >
            <span class="mp-thumb" :data-kind="m.media_type" aria-hidden="true">
              <img
                v-if="thumb(m)"
                :src="publicAsset(thumb(m))"
                alt=""
                loading="lazy"
                @error="unavailable.add(m.id)"
              />
              <svg
                v-else-if="['video', 'youtube'].includes(m.media_type)"
                viewBox="0 0 24 24"
                width="26"
                height="26"
                fill="none"
                stroke="currentColor"
                stroke-width="1.7"
                stroke-linejoin="round"
              >
                <circle cx="12" cy="12" r="9.5" />
                <path d="M10 8 16 12 10 16Z" />
              </svg>
              <DashboardNavIcon
                v-else
                :name="m.media_type === 'lottie' ? 'layers' : m.media_type"
              />
              <svg
                v-if="m.id === currentId"
                class="mp-check"
                width="24"
                height="24"
                viewBox="0 0 24 24"
              >
                <path
                  d="m6 12 4 4 8-9"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                />
              </svg>
            </span>
            <span class="mp-title">{{ m.title || m.animation_key }}</span>
            <span class="mp-meta"
              >{{ kindName(m)
              }}<template v-if="m.id === currentId"> · current</template
              ><template v-if="hasScope && scope === 'all' && inChapter(m)">
                · this chapter</template
              ></span
            >
          </button>
        </li>
      </ul>
      <p v-else class="mp-empty">
        {{
          elsewhere
            ? "Nothing in this chapter matches."
            : "Nothing in the library matches."
        }}
      </p>
    </template>
    <template #footer>
      <Button
        v-if="currentId && !loading"
        variant="danger"
        size="sm"
        @click="emit('remove')"
        >{{ removeLabel }}</Button
      >
      <Button variant="ghost" size="sm" @click="emit('close')">Close</Button>
    </template>
  </BaseModal>
</template>

<style scoped>
.mp-upload {
  display: grid;
  gap: 10px;
  margin-bottom: 12px;
}
.mp-yt {
  display: grid;
  grid-template-columns: 2fr 1fr auto;
  gap: 8px;
}
.mp-yt input {
  min-width: 0;
  padding: 6px 8px;
  border: 1px solid rgb(var(--color-line));
  border-radius: 6px;
  font: inherit;
  font-size: var(--ui-size-14);
}
.mp-yt-error {
  margin: 0;
  font-family: var(--font-ui);
  font-size: var(--ui-size-13);
  color: rgb(var(--color-accent));
}
@media (max-width: 640px) {
  .mp-yt {
    grid-template-columns: 1fr;
  }
}
.mp-h {
  margin: 0;
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: rgb(var(--color-mute));
}
.mp-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 12px;
}
.mp-search {
  flex: 1 1 16rem;
  min-width: 0;
}
.mp-kinds {
  flex-basis: 100%;
}
.mp-summary {
  margin: 10px 0 0;
  font-family: var(--font-ui);
  font-size: var(--ui-size-13);
  color: rgb(var(--color-ink));
}
.mp-more {
  margin-left: 6px;
  padding: 0;
  border: 0;
  background: none;
  color: rgb(var(--color-ink));
  font: inherit;
  text-decoration: underline;
  text-decoration-color: rgb(var(--color-accent));
  text-underline-offset: 2px;
  cursor: pointer;
}
.mp-more:focus-visible {
  outline: 2px solid rgb(var(--color-accent));
  outline-offset: 2px;
}
/* A 20px line of text under a finger (OPENBRAIN-74). */
@media (pointer: coarse) {
  .mp-more {
    min-height: 32px;
  }
}
.mp-grid {
  list-style: none;
  margin: 10px 0 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(146px, 100%), 1fr));
  gap: 10px;
  max-height: clamp(12rem, calc(100dvh - 25rem), 28rem);
  padding: 3px;
  overscroll-behavior: contain;
  overflow-y: auto;
}
.mp-item {
  display: grid;
  grid-template-rows: auto 1fr auto;
  height: 100%;
  min-width: 0;
  overflow-wrap: anywhere;
  color: rgb(var(--color-ink));
  gap: 4px;
  width: 100%;
  padding: 6px;
  border: 1px solid rgb(var(--color-line));
  border-radius: var(--radius-control);
  background: rgb(var(--color-paper));
  text-align: left;
  cursor: pointer;
  font-family: var(--font-ui);
}
.mp-item:hover,
.mp-item:focus-visible {
  border-color: rgb(var(--color-accent) / 0.6);
  outline: none;
}
.mp-item:focus-visible {
  outline: 2px solid rgb(var(--color-accent));
  outline-offset: 1px;
}
.mp-item.is-current {
  border-color: rgb(var(--color-accent));
  background: rgb(var(--color-accent) / 0.06);
}
.mp-thumb {
  position: relative;
  display: grid;
  place-items: center;
  aspect-ratio: 16/10;
  width: 100%;
  overflow: hidden;
  background: rgb(var(--color-bg));
  color: color-mix(in srgb, rgb(var(--color-ink)) 75%, rgb(var(--color-mute)));
}
.mp-thumb[data-kind="lottie"] {
  background: rgb(var(--color-complete) / 0.11);
  color: color-mix(
    in srgb,
    rgb(var(--color-complete)) 52%,
    rgb(var(--color-ink))
  );
}
.mp-thumb[data-kind="widget"] {
  background: rgb(var(--color-accent) / 0.075);
  color: color-mix(
    in srgb,
    rgb(var(--color-accent)) 62%,
    rgb(var(--color-ink))
  );
}
.mp-thumb :deep(.nav-icon) {
  width: 26px;
  height: 26px;
  stroke-width: 1.65;
}
.mp-thumb img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  min-width: 0;
  min-height: 0;
}
.mp-check {
  position: absolute;
  top: 5px;
  right: 5px;
  background: rgb(var(--color-ink));
  color: rgb(var(--color-paper));
  border-radius: 50%;
}
.mp-meta {
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  letter-spacing: 0.035em;
  text-transform: uppercase;
  color: color-mix(in srgb, rgb(var(--color-ink)) 70%, rgb(var(--color-paper)));
}
.mp-title {
  margin-block: 4px;
  font-size: var(--ui-size-14);
  line-height: 1.3;
  font-weight: 500;
}
@media (max-width: 480px) {
  .mp-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    max-height: clamp(9rem, calc(100dvh - 31rem), 22rem);
    gap: 8px;
  }
  .mp-filters {
    gap: 8px;
  }
  .mp-search :deep(input) {
    font-size: 1rem;
  }
}
.mp-empty {
  margin: 12px 0 0;
  font-family: var(--font-ui);
  color: rgb(var(--color-mute));
}
</style>
