<script setup>
import { publicAsset } from "@/helper/publicAsset.mjs";
import { ref } from "vue";
import ImageUpload from "@/components/chapterEditor/ImageUpload.vue";
import LottieUpload from "@/components/chapterEditor/LottieUpload.vue";
import { imageUrl } from "@/editor/media.mjs";
// Creator-dashboard "Media" library section (#11 split). Presentational: the
// parent owns the useDashboardMedia instance. The media *picker* modal stays in
// the view (it bridges to the chapters section and is opened from
// ChapterBlockEditor), so it is intentionally NOT here.
import {
  SectionHeader,
  BaseCard,
  DashboardNavIcon,
  EmptyState,
  LoadingState,
  ErrorState,
  BaseModal,
  Button,
  SearchInput,
  FilterChips,
  ConfirmDialog,
} from "@/components/dashboard/shared";

const mediaLabels = {
  lottie: "Lottie animations",
  video: "Videos",
  image: "Images",
  youtube: "YouTube",
  gsap: "GSAP animations",
  css: "CSS animations",
  widget: "Widgets",
  other: "Other assets",
};
defineProps({
  mediaFilter: { type: String, default: "all" },
  mediaFilterOptions: { type: Array, default: () => [] },
  mediaLoading: { type: Boolean, default: false },
  mediaError: { type: [String, null], default: null },
  filteredMedia: { type: Array, default: () => [] },
  mediaByType: { type: Object, default: () => ({}) },
  formatFileSize: { type: Function, required: true },
  // { places: [{ chapter, where }], states, variants, inUse } | { error } | null
  mediaUsage: { type: [Object, null], default: null },
  // A delete that failed, in plain words.
  notice: { type: String, default: "" },
});

const mediaSearch = defineModel("mediaSearch", { type: String, default: "" });
const selectedMedia = defineModel("selectedMedia", {
  type: [Object, null],
  default: null,
});

const emit = defineEmits(["fetch", "filter", "select", "delete", "uploaded"]);

// Deleting asks first, in the dashboard's own dialog.
const confirmingDelete = ref(false);
function confirmDelete() {
  confirmingDelete.value = false;
  emit("delete", selectedMedia.value.id);
}

// Upload an image straight into the library (OPENBRAIN-63).
const showUpload = ref(false);
function onUploaded(e) {
  showUpload.value = false;
  emit("uploaded", e.media);
}

// Upload a Lottie animation (OPENBRAIN-70 B4).
const showLottieUpload = ref(false);
function onLottieUploaded(e) {
  showLottieUpload.value = false;
  emit("uploaded", e.media);
}
</script>

<template>
  <section class="section">
    <SectionHeader eyebrow="Book" title="Media library">
      <template #actions>
        <Button variant="outline" size="sm" @click="showLottieUpload = true"
          >Upload animation</Button
        >
        <Button variant="solid" size="sm" @click="showUpload = true"
          >Upload image</Button
        >
      </template>
    </SectionHeader>

    <BaseModal
      :model-value="showUpload"
      title="Upload an image"
      size="md"
      @update:model-value="(v) => (showUpload = v)"
      @close="showUpload = false"
    >
      <ImageUpload
        slug="library"
        :with-caption="false"
        action-label="Upload"
        @uploaded="onUploaded"
      />
    </BaseModal>

    <BaseModal
      :model-value="showLottieUpload"
      title="Upload a Lottie animation"
      size="md"
      @update:model-value="(v) => (showLottieUpload = v)"
      @close="showLottieUpload = false"
    >
      <p class="upload-note">
        A .json animation exported from After Effects (Bodymovin) or
        LottieFiles. It plays on repeat when used as a figure.
      </p>
      <LottieUpload
        slug="library"
        action-label="Upload"
        @uploaded="onLottieUploaded"
      />
    </BaseModal>

    <div class="filters-bar">
      <FilterChips
        :options="mediaFilterOptions"
        :model-value="mediaFilter"
        @update:model-value="$emit('filter', $event)"
      />
      <SearchInput
        v-model="mediaSearch"
        placeholder="Search media…"
        class="search-grow"
      />
    </div>

    <LoadingState v-if="mediaLoading" message="Loading media…" />
    <ErrorState
      v-else-if="mediaError"
      :message="mediaError"
      @retry="$emit('fetch')"
    />
    <EmptyState
      v-else-if="filteredMedia.length === 0"
      title="No media found"
      :message="
        mediaSearch || mediaFilter !== 'all'
          ? 'Try a different name or media type.'
          : 'Upload an animation or image to use in your chapters.'
      "
      :action-label="
        mediaSearch || mediaFilter !== 'all' ? 'Clear filters' : ''
      "
      @action="
        mediaSearch = '';
        $emit('filter', 'all');
      "
    />

    <div v-else class="stack-lg">
      <template v-for="(label, kind) in mediaLabels" :key="kind">
        <div v-if="mediaByType[kind]?.length">
          <h3 class="card-title sm">
            {{ label }} ({{ mediaByType[kind].length }})
          </h3>
          <div class="media-grid mt-3">
            <BaseCard
              v-for="item in mediaByType[kind]"
              :key="item.id"
              padding="none"
              interactive
              class="media-card"
              :class="{ selected: selectedMedia?.id === item.id }"
              @click="$emit('select', item)"
            >
              <div class="media-thumb">
                <img
                  v-if="kind === 'image' && item.image_file_url"
                  :src="publicAsset(imageUrl(item.image_file_url))"
                  alt=""
                  loading="lazy"
                />
                <DashboardNavIcon
                  v-else
                  :name="
                    kind === 'image'
                      ? 'image'
                      : kind === 'youtube' || kind === 'video'
                        ? 'slides'
                        : 'layers'
                  "
                />
              </div>
              <div class="media-info">
                <span class="media-title">{{
                  item.title || item.animation_key || label
                }}</span>
                <span
                  v-if="item.youtube_id || item.file_size_bytes"
                  class="media-size"
                  >{{
                    item.youtube_id || formatFileSize(item.file_size_bytes)
                  }}</span
                >
              </div>
            </BaseCard>
          </div>
        </div>
      </template>
    </div>

    <!-- Media detail modal -->
    <BaseModal
      :model-value="!!selectedMedia"
      size="full"
      :title="
        selectedMedia ? selectedMedia.title || selectedMedia.animation_key : ''
      "
      @update:model-value="selectedMedia = null"
    >
      <template v-if="selectedMedia">
        <span class="muted-mono"
          >{{ selectedMedia.media_type }} ·
          {{ formatFileSize(selectedMedia.file_size_bytes) }}</span
        >
        <div class="media-modal-preview">
          <div
            v-if="selectedMedia.media_type === 'lottie'"
            :id="'lottie-preview-' + selectedMedia.id"
            class="media-modal-lottie"
          ></div>
          <img
            v-else-if="selectedMedia.media_type === 'image'"
            :src="publicAsset(imageUrl(selectedMedia.image_file_url))"
            :alt="selectedMedia.title || ''"
            class="media-modal-img"
          />
          <video
            v-else-if="selectedMedia.media_type === 'video'"
            :src="publicAsset(selectedMedia.video_file_url)"
            controls
            class="media-modal-video"
          ></video>
          <div v-else class="media-modal-placeholder">
            <span>{{ selectedMedia.media_type }}</span>
          </div>
        </div>
        <div class="kv-list">
          <div class="kv-row">
            <span class="kv-key">Animation key</span
            ><span class="kv-val">{{ selectedMedia.animation_key }}</span>
          </div>
          <div class="kv-row">
            <span class="kv-key">Interaction</span
            ><span class="kv-val">{{
              selectedMedia.interaction_type || "-"
            }}</span>
          </div>
          <div class="kv-row">
            <span class="kv-key">Component</span
            ><span class="kv-val">{{
              selectedMedia.component_name || "-"
            }}</span>
          </div>
          <div class="kv-row">
            <span class="kv-key">Priority</span
            ><span class="kv-val">{{
              selectedMedia.load_priority || "normal"
            }}</span>
          </div>
          <div class="kv-row">
            <span class="kv-key">Domain</span
            ><span class="kv-val">{{
              selectedMedia.scientific_domain || "-"
            }}</span>
          </div>
          <div class="kv-row kv-full usage">
            <span class="kv-key">Used in</span>
            <p v-if="!mediaUsage" class="kv-val muted">Checking…</p>
            <p v-else-if="mediaUsage.error" class="kv-val muted">
              {{ mediaUsage.error }}
            </p>
            <template v-else>
              <ul v-if="mediaUsage.places.length" class="usage-list">
                <li v-for="(p, i) in mediaUsage.places" :key="i">
                  <strong>{{ p.chapter }}</strong> · {{ p.where }}
                </li>
              </ul>
              <p v-else class="kv-val muted">
                No paragraph or section shows it directly.
                <template v-if="!mediaUsage.inUse">
                  Figures can still load it by its key ({{
                    selectedMedia.animation_key
                  }}) from code, for example as a transition, so check before
                  deleting.
                </template>
              </p>
              <p
                v-if="mediaUsage.states || mediaUsage.variants"
                class="kv-val muted"
              >
                Carries {{ mediaUsage.states }} figure state{{
                  mediaUsage.states === 1 ? "" : "s"
                }}<template v-if="mediaUsage.variants">
                  and {{ mediaUsage.variants }} variant{{
                    mediaUsage.variants === 1 ? "" : "s"
                  }}</template
                >, which would be deleted with it.
              </p>
            </template>
          </div>
          <div v-if="selectedMedia.description" class="kv-row kv-full">
            <span class="kv-key">Description</span>
            <p class="kv-val">{{ selectedMedia.description }}</p>
          </div>
        </div>
      </template>
      <template #footer>
        <p v-if="notice" class="section-notice in-footer" role="alert">
          {{ notice }}
        </p>
        <Button variant="ghost" size="sm" @click="selectedMedia = null"
          >Close</Button
        >
        <Button
          v-if="selectedMedia"
          variant="danger"
          size="sm"
          :disabled="!mediaUsage || !!mediaUsage.error || mediaUsage.inUse"
          :title="
            mediaUsage?.inUse
              ? 'In use: remove it from its figures first.'
              : 'Delete this unused asset'
          "
          @click="confirmingDelete = true"
          >Delete asset</Button
        >
      </template>
    </BaseModal>
    <ConfirmDialog
      v-model="confirmingDelete"
      title="Delete this asset?"
      confirm-label="Delete"
      @confirm="confirmDelete"
    >
      <strong>{{
        selectedMedia?.title || selectedMedia?.animation_key
      }}</strong>
      will be removed from the library. No chapter uses it. This can't be
      undone.
    </ConfirmDialog>
  </section>
</template>

<style scoped>
/* Must stay the first rule: CSS drops an @import that follows any other
   rule, which unstyled this section in production (OPENBRAIN-57). */
@import "@/styles/dashboard-sections.css";

.media-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 13rem), 1fr));
  gap: 12px;
}
@media (max-width: 1023px) {
  .media-grid {
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 8.5rem), 1fr));
  }
}
.media-card.selected {
  border-color: rgb(var(--color-accent));
}
.media-thumb {
  /* The image is pinned inside, so a tall one can't stretch the card. */
  position: relative;
  overflow: hidden;
  aspect-ratio: 16 / 10;
  display: grid;
  place-items: center;
  color: rgb(var(--color-mute));
  background: rgb(var(--color-ink) / 0.04);
  border-bottom: 1px solid rgb(var(--color-line));
}
.media-thumb img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.media-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px 12px;
}
.media-title {
  font-weight: 500;
  font-family: var(--font-body);
  font-size: var(--ui-size-15);
  color: rgb(var(--color-ink));
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.media-size {
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  color: rgb(var(--color-mute));
}

.media-modal-preview {
  margin: 16px 0;
  min-height: 280px;
  display: grid;
  place-items: center;
  background: rgb(var(--color-ink) / 0.04);
  border: 1px solid rgb(var(--color-line));
  border-radius: var(--radius-control);
  overflow: hidden;
}
.media-modal-lottie {
  width: 100%;
  max-width: 480px;
  height: 320px;
}
.media-modal-img {
  max-width: 100%;
  max-height: 420px;
  object-fit: contain;
}
.media-modal-video {
  max-width: 100%;
  max-height: 420px;
}
.media-modal-placeholder {
  font-family: var(--font-mono);
  font-size: 0.875rem;
  color: rgb(var(--color-mute));
  text-transform: uppercase;
  letter-spacing: 0.08em;
}

/* Lottie SVG fill inside the media modal preview (scoped :deep). */
.media-modal-lottie :deep(svg) {
  width: 100%;
  height: 100%;
}

.upload-note {
  margin: 0 0 12px;
  font-family: var(--font-ui);
  font-size: var(--ui-size-14);
  color: rgb(var(--color-mute));
}

.usage-list {
  margin: 4px 0 0;
  padding-left: 18px;
  display: grid;
  gap: 2px;
  font-size: var(--ui-size-13);
}
.usage .muted {
  color: rgb(var(--color-mute));
}
.media-card:focus-visible {
  outline: 2px solid rgb(var(--color-accent));
  outline-offset: 2px;
}
</style>
