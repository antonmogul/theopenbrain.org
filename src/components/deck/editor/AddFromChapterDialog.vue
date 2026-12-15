<script setup>
// "Add from chapter" (OPENBRAIN-58): build a lecture from the book. Choose a
// published chapter, tick whole sections or single paragraphs, figures and
// widgets, and the picker makes the slides (data/decks/lecture.js): a text
// slide per paragraph, an image slide per figure, a divider per section.
// Each slide remembers its paragraph, which is what later files a student's
// note in the chapter. Emits `add` with the new entries; the editor inserts
// them after the selected slide as one undoable step.
//
// `source` is useLectureChapter() by default; stories and tests pass their
// own so nothing asks the network.
import { computed, ref, watch } from "vue";
import { BaseModal, Button } from "@/components/dashboard/shared";
import { useLectureChapter } from "@/composables/useLectureChapter";
import { pickableKeys, slidesFromOutline } from "@/data/decks/lecture.js";
import { MAX_SLIDES } from "@/data/decks/validate.js";
import SlidePreview from "../SlidePreview.vue";
import { useDialogFocus } from "./editorA11y.js";
import "./deckEditor.css";

const props = defineProps({
  open: { type: Boolean, default: false },
  // The deck's slide ids, so new ids don't collide and the limit is known.
  existingIds: { type: Array, default: () => [] },
  // { chapters, loadChapters, status, error, outline, load }
  source: { type: Object, default: null },
});
const emit = defineEmits(["add", "close"]);

const chapterSource = props.source || useLectureChapter();
const { chapters, status, error, outline } = chapterSource;

const slug = ref("");
const picked = ref(new Set());
const dividers = ref(true);
const openSections = ref(new Set());
const chapterSelect = ref(null);

watch(
  () => props.open,
  async (open) => {
    if (!open) return;
    picked.value = new Set();
    await chapterSource.loadChapters();
    if (!slug.value && chapters.value.length)
      slug.value = chapters.value[0].slug;
    else if (slug.value) chapterSource.load(slug.value);
  },
  { immediate: true }
);
watch(slug, (next) => {
  picked.value = new Set();
  openSections.value = new Set();
  if (props.open) chapterSource.load(next);
});
// A chapter opens on its first section, so there is something to tick.
watch(outline, (next) => {
  const first = next?.sections?.[0];
  if (first && !openSections.value.size)
    openSections.value = new Set([first.id]);
});

const sections = computed(() => outline.value?.sections || []);

function stateOf(section) {
  const keys = pickableKeys(section);
  const n = keys.filter((k) => picked.value.has(k)).length;
  return { n, total: keys.length, all: n === keys.length && n > 0 };
}
function toggleSection(section) {
  const keys = pickableKeys(section);
  const next = new Set(picked.value);
  const { all } = stateOf(section);
  for (const key of keys) all ? next.delete(key) : next.add(key);
  picked.value = next;
}
function toggleItem(key) {
  const next = new Set(picked.value);
  next.has(key) ? next.delete(key) : next.add(key);
  picked.value = next;
}
function toggleOpen(id) {
  const next = new Set(openSections.value);
  next.has(id) ? next.delete(id) : next.add(id);
  openSections.value = next;
}

const KIND_LABEL = {
  image: "Figure",
  lottie: "Animated figure",
  widget: "Interactive",
  video: "Video",
};
const kindOf = (item) =>
  item.widgetId
    ? "Interactive figure (live)"
    : item.kind === "text"
      ? "Text"
      : KIND_LABEL[item.media] || "Figure";

const entries = computed(() =>
  outline.value && picked.value.size
    ? slidesFromOutline(outline.value, picked.value, {
        dividers: dividers.value,
        existingIds: props.existingIds,
      })
    : []
);
const PREVIEW_MAX = 12;
const previewed = computed(() => entries.value.slice(0, PREVIEW_MAX));
const room = computed(() => MAX_SLIDES - props.existingIds.length);
const overLimit = computed(() => entries.value.length > room.value);
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const addLabel = computed(() =>
  entries.value.length ? `Add ${plural(entries.value.length, "slide")}` : "Add"
);

const exporting = ref(false);
const notice = ref("");
watch([picked, dividers], () => (notice.value = ""));

async function download() {
  if (exporting.value || !entries.value.length) return;
  const chapter = outline.value;
  const selection = picked.value;
  const includeDividers = dividers.value;
  exporting.value = true;
  notice.value = "";
  try {
    const { chapterPowerPoint } = await import("@/data/decks/powerpoint.js");
    const { pptx, missing } = await chapterPowerPoint(
      chapter,
      selection,
      includeDividers,
      window.location.origin
    );
    await pptx.writeFile({ fileName: chapter.moduleSlug + ".pptx" });
    if (missing.length)
      notice.value = `No still available for ${plural(missing.length, "figure")} (${missing[0]}${missing.length > 1 ? "…" : ""}). Open the links in the slides to view them.`;
  } catch {
    notice.value =
      "PowerPoint export failed. Try again with a smaller selection.";
  } finally {
    exporting.value = false;
  }
}

function add() {
  if (!entries.value.length || overLimit.value) return;
  emit("add", entries.value);
}

useDialogFocus(
  () => props.open,
  () => chapterSelect.value
);
</script>

<template>
  <BaseModal
    :model-value="open"
    title="Add from chapter"
    size="full"
    @update:model-value="(v) => !v && emit('close')"
    @close="emit('close')"
  >
    <div class="afc">
      <div class="afc__bar">
        <div class="deck-ed-field afc__chapter">
          <label class="deck-ed-label" for="afc-chapter">Chapter</label>
          <select
            id="afc-chapter"
            ref="chapterSelect"
            v-model="slug"
            class="deck-ed-input"
          >
            <option v-if="!chapters.length" value="" disabled>
              No published chapters
            </option>
            <option v-for="c in chapters" :key="c.slug" :value="c.slug">
              {{ c.order_index }}. {{ c.title }}
            </option>
          </select>
        </div>
        <label class="afc__option">
          <input v-model="dividers" type="checkbox" />
          Start each section with a divider slide
        </label>
        <p class="afc__summary">
          PowerPoint uses stills and links to the chapter. Long text and
          galleries can add slides. If a still is unavailable, only the link and
          available text are included.
        </p>
      </div>

      <div class="afc__body">
        <div class="afc__pick" aria-label="Chapter content">
          <p v-if="status === 'loading'" class="afc__state" role="status">
            Loading the chapter…
          </p>
          <p v-else-if="status === 'error'" class="afc__state" role="alert">
            {{ error }}
            <button
              type="button"
              class="deck-ed-link"
              @click="chapterSource.load(slug)"
            >
              Retry
            </button>
          </p>
          <p
            v-else-if="status === 'ready' && !sections.length"
            class="afc__state"
          >
            This chapter has no content to pick yet.
          </p>

          <ul v-else class="afc__sections">
            <li
              v-for="section in sections"
              :key="section.id"
              class="afc__section"
              :data-section="section.slug"
            >
              <div class="afc__section-head">
                <input
                  :id="`afc-section-${section.id}`"
                  type="checkbox"
                  class="afc__check"
                  :checked="stateOf(section).all"
                  :indeterminate.prop="
                    stateOf(section).n > 0 && !stateOf(section).all
                  "
                  :aria-label="`All of ${section.title}`"
                  @change="toggleSection(section)"
                />
                <button
                  type="button"
                  class="afc__section-toggle deck-ed-focus"
                  :aria-expanded="
                    openSections.has(section.id) ? 'true' : 'false'
                  "
                  :aria-controls="`afc-items-${section.id}`"
                  @click="toggleOpen(section.id)"
                >
                  <span class="afc__section-title">
                    <span v-if="section.isBox" class="afc__tag">Box</span>
                    {{ section.title }}
                  </span>
                  <span class="afc__count">
                    {{ stateOf(section).n }} / {{ stateOf(section).total }}
                  </span>
                  <span class="afc__chevron" aria-hidden="true">{{
                    openSections.has(section.id) ? "−" : "+"
                  }}</span>
                </button>
              </div>

              <ul
                v-if="openSections.has(section.id)"
                :id="`afc-items-${section.id}`"
                class="afc__items"
              >
                <li
                  v-for="item in section.items"
                  :key="item.key"
                  :class="
                    item.kind === 'heading' ? 'afc__heading' : 'afc__item'
                  "
                >
                  <template v-if="item.kind === 'heading'">{{
                    item.title
                  }}</template>
                  <label v-else class="afc__item-label">
                    <input
                      type="checkbox"
                      class="afc__check"
                      :checked="picked.has(item.key)"
                      @change="toggleItem(item.key)"
                    />
                    <span class="afc__tag" :data-kind="item.kind">{{
                      kindOf(item)
                    }}</span>
                    <span class="afc__item-text">
                      <template v-if="item.kind === 'text'">{{
                        item.excerpt
                      }}</template>
                      <template v-else
                        ><span v-if="item.eyebrow" class="afc__fig"
                          >{{ item.eyebrow }} ·
                        </span>
                        {{ item.title }}</template
                      >
                    </span>
                  </label>
                </li>
              </ul>
            </li>
          </ul>
        </div>

        <aside class="afc__preview" aria-label="Slides this will add">
          <h4 class="deck-ed-heading">Slides this will add</h4>
          <p v-if="!entries.length" class="afc__state">
            Tick a section, or open one and tick the paragraphs and figures you
            want. Each becomes a slide you can edit, linked to its place in the
            chapter.
          </p>
          <template v-else>
            <ol class="afc__thumbs">
              <li v-for="(entry, i) in previewed" :key="entry.id">
                <SlidePreview :entry="entry" thumb />
                <span class="afc__thumb-name"
                  >{{ i + 1 }}. {{ entry.label }}</span
                >
              </li>
            </ol>
            <p v-if="entries.length > previewed.length" class="afc__more">
              and {{ entries.length - previewed.length }} more
            </p>
          </template>
        </aside>
      </div>
    </div>

    <template #footer>
      <div class="afc__actions">
        <p v-if="notice" role="alert" class="afc__limit">{{ notice }}</p>
        <p v-else-if="overLimit" class="afc__limit" role="alert">
          A deck holds {{ MAX_SLIDES }} slides; this one has room for
          {{ plural(Math.max(room, 0), "more slide") }}.
        </p>
        <p v-else class="afc__summary" role="status">
          {{
            entries.length
              ? `${plural(entries.length, "slide")} from ${outline?.moduleTitle || "the chapter"}`
              : "Nothing picked yet"
          }}
        </p>
        <Button
          variant="outline"
          size="sm"
          :disabled="!entries.length || exporting"
          data-testid="afc-download"
          @click="download"
        >
          {{ exporting ? "Preparing…" : "Download .pptx" }}
        </Button>
        <Button variant="ghost" size="sm" @click="emit('close')">Cancel</Button>
        <Button
          variant="solid"
          size="sm"
          :disabled="!entries.length || overLimit"
          data-testid="afc-add"
          @click="add"
          >{{ addLabel }}</Button
        >
      </div>
    </template>
  </BaseModal>
</template>

<style scoped>
.afc__actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  width: 100%;
}
.afc {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-height: 0;
}
.afc__bar {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  gap: 16px 24px;
}
.afc__chapter {
  flex: 0 1 360px;
}
.afc__option {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 36px;
  font-family: var(--font-ui);
  font-size: var(--ui-size-14);
  color: rgb(var(--color-ink));
}
.afc__body {
  display: grid;
  grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
  gap: 24px;
  align-items: start;
}
.afc__state {
  margin: 0;
  padding: 16px 0;
  font-family: var(--font-ui);
  font-size: var(--ui-size-14);
  line-height: 1.5;
  color: rgb(var(--color-mute));
}
.afc__sections,
.afc__items,
.afc__thumbs {
  list-style: none;
  margin: 0;
  padding: 0;
}
.afc__section {
  border-top: 1px solid rgb(var(--color-line));
}
.afc__section:last-child {
  border-bottom: 1px solid rgb(var(--color-line));
}
.afc__section-head {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  gap: 12px;
}
.afc__check {
  width: 16px;
  height: 16px;
  margin: 0;
  accent-color: rgb(var(--color-accent));
  flex: none;
}
.afc__section-toggle {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 12px;
  min-height: 44px;
  padding: 0;
  border: 0;
  background: none;
  color: rgb(var(--color-ink));
  font-family: var(--font-ui);
  font-size: var(--ui-size-15);
  text-align: left;
  cursor: pointer;
}
.afc__section-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.afc__count,
.afc__chevron {
  font-family: var(--font-mono);
  font-size: var(--ui-size-12);
  color: rgb(var(--color-mute));
}
.afc__chevron {
  width: 16px;
  text-align: center;
  font-size: var(--ui-size-16);
}
.afc__items {
  padding: 0 0 12px 28px;
}
.afc__heading {
  padding: 10px 0 4px;
  font-family: var(--font-mono);
  font-size: var(--ui-size-10);
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: rgb(var(--color-mute));
}
.afc__item-label {
  display: grid;
  grid-template-columns: auto auto minmax(0, 1fr);
  align-items: baseline;
  gap: 10px;
  padding: 6px 0;
  cursor: pointer;
}
.afc__item-label .afc__check {
  align-self: center;
}
.afc__item-text {
  font-family: var(--font-body);
  font-size: var(--ui-size-14);
  line-height: 1.45;
  color: rgb(var(--color-ink));
}
.afc__fig {
  color: rgb(var(--color-mute));
}
.afc__tag {
  display: inline-block;
  padding: 2px 6px;
  border: 1px solid rgb(var(--color-line));
  border-radius: var(--radius-control);
  font-family: var(--font-mono);
  font-size: var(--ui-size-10);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  white-space: nowrap;
  color: rgb(var(--color-mute));
}
.afc__tag[data-kind="figure"] {
  border-color: rgb(var(--color-accent) / 0.5);
  color: color-mix(
    in srgb,
    rgb(var(--color-accent)) 55%,
    rgb(var(--color-ink))
  );
}
.afc__preview {
  position: sticky;
  top: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}
.afc__thumbs {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 12px;
}
.afc__thumbs li {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
.afc__thumb-name,
.afc__more {
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--font-ui);
  font-size: var(--ui-size-12);
  color: rgb(var(--color-mute));
}
.afc__summary,
.afc__limit {
  margin: 0 auto 0 0;
  font-family: var(--font-ui);
  font-size: var(--ui-size-13);
  color: rgb(var(--color-mute));
}
.afc__limit {
  color: color-mix(
    in srgb,
    rgb(var(--color-accent)) 55%,
    rgb(var(--color-ink))
  );
}

@media (max-width: 899px) {
  .afc__actions p {
    flex-basis: 100%;
  }
  .afc__body {
    grid-template-columns: minmax(0, 1fr);
  }
  .afc__preview {
    position: static;
  }
}
</style>
