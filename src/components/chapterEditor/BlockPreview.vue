<script setup>
import { publicAsset } from "@/helper/publicAsset.mjs";
/*
 * BlockPreview — one paragraph row drawn for the chapter block page
 * (OPENBRAIN-60). Text uses the reader's own HTML (contentBlocksToHTML), so
 * citations, figure refs, hover-image spans and bold look as they do in the
 * book; widgets mount through the reader's WidgetBreakout, so they run; the
 * paragraph's figure (animation_id) shows as a card with its title, when it
 * shows and how long it stays in the left pane (OPENBRAIN-131).
 */
import { computed, defineAsyncComponent } from "vue";
import { contentBlocksToHTML } from "@/composables/chapterTransform.mjs";
import { blockSegments, BLOCK_LABELS } from "@/editor/segments";
import { imageUrl } from "@/editor/media.mjs";
import VideoEmbed from "@/components/chapter/text/VideoEmbed.vue";
import {
  figureHoldLabel,
  figureRecordOfMedia,
  holdableFigure,
  resolveFigureHold,
} from "@/helper/historyFigureTiming";

const WidgetBreakout = defineAsyncComponent(
  () => import("@/components/chapter/text/WidgetBreakout.vue")
);

const props = defineProps({
  paragraph: { type: Object, required: true },
  /** Map of animation id → media row, for the figure card. */
  mediaById: { type: Object, default: () => new Map() },
  /**
   * Whether the paragraph's figure shows in the reader's left pane. False in
   * a breakout box, which draws its figures in the box: no "stays …" there.
   */
  inPane: { type: Boolean, default: true },
});

const blocks = computed(() => props.paragraph.content?.blocks || []);
const segments = computed(() => blockSegments(blocks.value));
const isHeader = computed(() => !!props.paragraph.is_subsection_header);
const figure = computed(() =>
  props.paragraph.animation_id
    ? props.mediaById.get(props.paragraph.animation_id) || {
        title: "Figure",
        media_type: "",
      }
    : null
);

// "shows when reached · stays until the next figure": the hold is the
// author's "Stays", else the figure kind's default. The rule is the
// reader's (figureEnd): by the figure, whatever the paragraph's
// trigger; scroll-scrubbed, full-screen and transition figures have none.
const triggerLabel = computed(() => {
  const trigger = props.paragraph.animation_trigger;
  const parts = trigger
    ? [`shows ${trigger === "scroll" ? "on scroll" : "when reached"}`]
    : [];
  const record = figureRecordOfMedia(
    props.mediaById.get(props.paragraph.animation_id)
  );
  if (figure.value && props.inPane && holdableFigure(record))
    parts.push(
      `stays ${figureHoldLabel(
        resolveFigureHold(record, props.paragraph.content?.animationFlags?.hold)
      )}`
    );
  return parts.join(" · ");
});

const inlineHtml = (seg) => contentBlocksToHTML(seg.blocks).text;
const headingLevel = (level) => Math.min(Math.max(level || 3, 2), 6);
const headingTag = (level) => `h${headingLevel(level)}`;
const plain = (html) => String(html || "").replace(/<[^>]*>/g, "");
</script>

<template>
  <div class="bp" :class="{ 'bp--header': isHeader }">
    <!-- Subsection header rows: the reader takes the title from content_text -->
    <component
      :is="headingTag((paragraph.subsection_level || 1) + 2)"
      v-if="isHeader"
      class="bp-subhead"
      >{{ paragraph.content_text }}</component
    >

    <template v-else>
      <template v-for="(seg, i) in segments" :key="i">
        <p
          v-if="seg.kind === 'inline'"
          class="bp-prose"
          v-html="inlineHtml(seg)"
        />

        <div
          v-else-if="seg.kind === 'heading'"
          class="bp-heading"
          :class="`is-h${headingLevel(seg.block.level)}`"
          role="heading"
          :aria-level="headingLevel(seg.block.level)"
          v-html="seg.block.content"
        />

        <component
          :is="seg.block.ordered ? 'ol' : 'ul'"
          v-else-if="seg.kind === 'list'"
          class="bp-list"
        >
          <li
            v-for="(item, j) in seg.block.items || []"
            :key="j"
            v-html="item"
          />
        </component>

        <blockquote
          v-else-if="seg.kind === 'blockquote'"
          class="bp-quote"
          v-html="seg.block.content"
        />

        <figure v-else-if="seg.kind === 'image'" class="bp-image">
          <img
            :src="publicAsset(imageUrl(seg.block.src))"
            :alt="seg.block.alt || ''"
            loading="lazy"
          />
          <figcaption v-if="seg.block.caption" v-html="seg.block.caption" />
        </figure>

        <div v-else-if="seg.kind === 'widget'" class="bp-widget">
          <WidgetBreakout :placement="seg.block" />
        </div>

        <VideoEmbed
          v-else-if="seg.kind === 'video' && seg.block.youtubeId"
          :video="seg.block"
        />

        <div v-else class="bp-card">
          <span class="bp-card-kind">{{
            BLOCK_LABELS[seg.kind] || seg.kind
          }}</span>
          <span
            v-if="seg.kind === 'footnote' || seg.kind === 'reference'"
            class="bp-card-body"
            ><b>{{ seg.block.number }}.</b> {{ plain(seg.block.content) }}</span
          >
          <span v-else-if="seg.block.title" class="bp-card-body">{{
            seg.block.title
          }}</span>
        </div>
      </template>
      <p v-if="!segments.length" class="bp-empty">Empty paragraph</p>
    </template>

    <div v-if="figure" class="bp-figure">
      <span class="bp-figure-kind"
        >Figure · {{ figure.media_type || "media" }}</span
      >
      <span class="bp-figure-title">{{ figure.title }}</span>
      <span v-if="triggerLabel" class="bp-figure-trigger">{{
        triggerLabel
      }}</span>
    </div>
  </div>
</template>

<style scoped>
.bp {
  display: grid;
  gap: 0.75rem;
  --preview-accent: color-mix(
    in srgb,
    rgb(var(--color-accent)) 55%,
    rgb(var(--color-ink))
  );
}
.bp-prose,
.bp-list,
.bp-quote {
  margin: 0;
  font-family: var(--font-body);
  font-size: 1.0625rem;
  line-height: 1.65;
  color: rgb(var(--color-ink));
}
.bp-prose :deep(.citation-ref),
.bp-prose :deep(sup) {
  font-size: 0.7em;
  color: var(--preview-accent);
  margin-left: 1px;
}
/* In the reader a citation number opens its reference. Here it is part of
   the preview and opens nothing, so it must not show the hand or the
   reader's hover, which the global `sup` and `.citation-ref` rules give it
   (OPENBRAIN-74: 159 of them on one screen). The colour is restated because
   the global hover turns the number white. */
.bp-prose :deep(.citation-ref),
.bp-prose :deep(sup),
.bp-prose :deep(.citation-ref:hover),
.bp-prose :deep(sup:hover) {
  cursor: inherit;
  background: none;
  color: var(--preview-accent);
  text-decoration: none;
}
.bp-prose :deep(.figure-ref) {
  font-family: var(--font-mono);
  font-size: 0.8em;
  padding: 0 4px;
  border-radius: 3px;
  background: rgb(var(--color-accent) / 0.1);
  color: var(--preview-accent);
}
.bp-prose :deep(.hoverImg) {
  border-bottom: 1px dotted rgb(var(--color-mute));
}
.bp-heading,
.bp-subhead {
  margin: 0;
  font-family: var(--font-ui);
  font-weight: 600;
  line-height: 1.3;
  color: rgb(var(--color-ink));
}
.bp-heading.is-h2,
.bp-heading.is-h3,
h3.bp-subhead {
  font-size: var(--ui-size-20);
}
.bp-heading.is-h4,
.bp-heading.is-h5,
.bp-heading.is-h6,
h4.bp-subhead {
  font-size: 1.0625rem;
}
.bp-quote {
  padding-left: 1rem;
  border-left: 3px solid rgb(var(--color-line));
  font-style: italic;
}
.bp-list {
  padding-left: 1.25rem;
}
.bp-image {
  margin: 0;
  display: grid;
  gap: 0.5rem;
}
.bp-image img {
  max-width: 100%;
  max-height: 420px;
  object-fit: contain;
  border-radius: var(--radius-control);
  background: rgb(var(--color-bg));
}
.bp-image figcaption {
  font-family: var(--font-ui);
  font-size: var(--ui-size-13);
  color: rgb(var(--color-mute));
}
.bp-widget {
  min-width: 0;
}
.bp-card,
.bp-figure {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 10px;
  padding: 10px 12px;
  border: 1px dashed rgb(var(--color-line));
  border-radius: var(--radius-control);
  background: rgb(var(--color-bg));
  font-family: var(--font-ui);
  font-size: var(--ui-size-14);
}
.bp-figure {
  border-style: solid;
  border-color: rgb(var(--color-accent) / 0.35);
  background: rgb(var(--color-accent) / 0.05);
}
.bp-card-kind,
.bp-figure-kind {
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: rgb(var(--color-mute));
}
.bp-figure-kind {
  color: var(--preview-accent);
}
.bp-figure-title {
  font-weight: 500;
}
.bp-figure-trigger {
  color: color-mix(in srgb, rgb(var(--color-ink)) 74%, transparent);
  font-size: var(--ui-size-13);
}
.bp-card-body {
  color: rgb(var(--color-ink));
}
.bp-empty {
  margin: 0;
  color: rgb(var(--color-mute));
  font-style: italic;
}
</style>
