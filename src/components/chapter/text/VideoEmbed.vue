<script setup>
import { publicAsset } from "@/helper/publicAsset.mjs";
/*
 * VideoEmbed — a YouTube video placed in the prose by a `{ type: "video" }`
 * block (OPENBRAIN-70 D2). Nothing loads from YouTube until the reader
 * presses play: the card is local, then a youtube-nocookie player replaces
 * it (allowed by the CSP in index.html).
 *
 * The poster fills the frame (OPENBRAIN-87; Maura, 25 Nov: "fill the whole
 * container, even if they get cropped, as long as no faces get cut off"):
 * it is cropped to the frame's 16:9 around `video.focus`, a focal point
 * like "50% 0%" (across, down), the centre without one. The play control is
 * the reader's one play mark (PlayMark), in the top left corner on a
 * designer's poster and in the middle of a plain card.
 */
import { computed, ref, watch } from "vue";
import { youTubeEmbedUrl } from "@/editor/video.mjs";
import { figureFocus } from "@/helper/figureCycle";
import { useReaderEvents } from "@/composables/useReaderEvents";
import PlayMark from "../PlayMark.vue";

const props = defineProps({
  /** { youtubeId?, src?, poster?, posterPlay?: "corner" | "chapter", focus?, title?, caption?, start? } */
  video: { type: Object, required: true },
  showCaption: { type: Boolean, default: true },
});

const playing = ref(false);
const recordEvent = useReaderEvents();
const recordPlay = () =>
  recordEvent(
    "video_play",
    props.video.youtubeId || props.video.src || props.video.title
  );
watch(
  // Watch the source values individually. FigureImages supplies a fresh
  // object on redraw (including fullscreen/visibility changes); that is
  // still the same film, and must not send its iframe back to the poster.
  [() => props.video.youtubeId, () => props.video.src, () => props.video.start],
  () => {
    playing.value = false;
  }
);
const src = computed(() =>
  youTubeEmbedUrl(props.video.youtubeId, props.video.start || 0)
);
const title = computed(() => props.video.title || "Video");
const caption = computed(() => props.video.caption || props.video.title || "");
const focus = computed(() => figureFocus(props.video.focus));
// The reader pressed Play: start this local film in the same user gesture,
// keeping autoplay reserved for the book's muted ambient loops.
const primedPlayers = new WeakSet();
function playLocal(el) {
  if (!el || !playing.value || primedPlayers.has(el)) return;
  primedPlayers.add(el);
  // WebKit can leave a newly mounted <source> idle with preload="none".
  // Select its source before Play, once per element so redraws keep position.
  el.load();
  el.play()?.catch(() => {});
}
</script>

<template>
  <figure
    class="ve noHighlight"
    :class="{ 've--chapter': video.posterPlay === 'chapter' }"
  >
    <div class="ve-frame">
      <video
        v-if="video.src && (video.posterPlay !== 'chapter' || playing)"
        :key="video.src"
        controls
        :ref="playLocal"
        @play="recordPlay"
        playsinline
        webkit-playsinline
        preload="none"
        :poster="publicAsset(video.poster)"
        :aria-label="title"
      >
        <source :src="publicAsset(video.src)" type="video/mp4" />
        Your browser does not support this video.
      </video>
      <iframe
        v-else-if="playing"
        :src="src"
        :title="title"
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
        allowfullscreen
        referrerpolicy="strict-origin-when-cross-origin"
      />
      <button
        v-else
        type="button"
        class="ve-poster"
        :class="{
          've-poster--corner': video.poster && video.posterPlay === 'corner',
          've-poster--chapter': video.posterPlay === 'chapter',
        }"
        :aria-label="`Play video: ${title}`"
        @click="
          playing = true;
          recordPlay();
        "
      >
        <img
          v-if="video.poster"
          class="ve-poster-image"
          :style="{ objectPosition: focus }"
          :src="publicAsset(video.poster)"
          alt=""
        />
        <PlayMark class="ve-play" />
        <span class="ve-title">{{ title }}</span>
        <span class="ve-note"
          >{{ video.src ? "Video" : "YouTube" }} · plays here</span
        >
      </button>
    </div>
    <figcaption v-if="showCaption && caption" class="ve-caption">
      <span v-if="video.posterPlay === 'chapter'" class="ve-label">Video</span>
      <span>{{ caption }}</span>
    </figcaption>
  </figure>
</template>

<style scoped>
.ve {
  margin: 1.5rem 0 2rem;
}
.ve-frame {
  position: relative;
  /* The play mark is sized from the frame's width (cqi). */
  container-type: inline-size;
  aspect-ratio: 16 / 9;
  border: 1px solid rgb(var(--color-ink));
  background: rgb(var(--color-dark-surface, 28 28 28));
  overflow: hidden;
}
.ve-frame iframe,
.ve-frame video {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border: 0;
}
/* Fullscreen the existing frame, without moving/reloading its iframe. */
.ve-frame:fullscreen {
  width: 100%;
  height: 100%;
  aspect-ratio: auto;
  border: 0;
}
.ve-poster {
  position: absolute;
  inset: 0;
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 10px;
  width: 100%;
  padding: 16px;
  border: 0;
  background: transparent;
  color: #fff;
  cursor: pointer;
  font-family: var(--font-ui);
  text-align: center;
}
.ve-poster-image {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  /* Fill the frame, cropped around the focal point (objectPosition). */
  object-fit: cover;
  opacity: 0.4;
}
.ve-poster > span {
  position: relative;
}
/* Maura's History JPGs are clean photographs; only her reference sheet
   includes an icon. Draw exactly one control, in the thumbnail's corner,
   and leave the photograph undimmed and clear of text. The corner is the
   top left (Maura, 2 Dec, OPENBRAIN-79: "can we move the play icon to the
   top left corner? also on the thumbnail"; it was the bottom right). */
.ve-poster--corner .ve-poster-image {
  opacity: 1;
}
.ve-poster--corner .ve-play,
.ve-poster--chapter .ve-play {
  position: absolute;
  top: 3cqi;
  left: 3cqi;
}
.ve-poster--corner .ve-title,
.ve-poster--corner .ve-note {
  display: none;
}
/* The same clean corner control and record row as History's films, with
   the Retina's chapter-colour poster treatment. Playback is never tinted. */
.ve-poster--chapter {
  background: rgb(var(--color-chapter));
}
.ve-poster--chapter .ve-poster-image {
  opacity: 1;
  filter: grayscale(1);
  mix-blend-mode: multiply;
}
.ve-poster--chapter .ve-title,
.ve-poster--chapter .ve-note {
  display: none;
}
.ve--chapter .ve-caption {
  display: flex;
  gap: 1rem;
  align-items: baseline;
  padding: 1.5rem 1rem;
  border-bottom: 1px solid rgb(var(--color-line));
  font-size: var(--ui-size-12);
  color: rgb(var(--color-ink));
}
.ve-label {
  color: rgb(var(--color-chapter-deep));
  text-transform: uppercase;
  font-size: var(--ui-size-11);
  letter-spacing: 0.1em;
}
/* The one play mark, a seventh or so of the frame across: 64px in the
   figure pane, down to 36px on a small frame (a breakout box's column). */
.ve-play {
  --play-mark-size: clamp(36px, 13cqi, 64px);
}
.ve-poster:hover .ve-play,
.ve-poster:focus-visible .ve-play {
  transform: scale(1.08);
}
.ve-poster:focus-visible {
  outline: 2px solid #fff;
  outline-offset: -4px;
}
.ve-title {
  max-width: 36ch;
  font-size: var(--ui-size-16);
  line-height: 1.35;
}
.ve-note {
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  opacity: 0.7;
}
.ve-caption {
  padding: 6px 0 0;
  font-family: var(--font-mono);
  font-size: var(--ui-size-12);
  color: rgb(var(--color-mute));
}
@media (prefers-reduced-motion: reduce) {
  :root:not([data-reduce-motion="0"]) .ve-play {
    transition: none;
  }
  :root:not([data-reduce-motion="0"]) .ve-poster:hover .ve-play,
  :root:not([data-reduce-motion="0"]) .ve-poster:focus-visible .ve-play {
    transform: none;
  }
}
:global([data-reduce-motion="1"]) .ve-play {
  transition: none;
  transform: none;
}
</style>
