<template>
  <!-- `wide` images span the whole reader at desktop sizes (OPENBRAIN-72). -->
  <FullBleed
    v-if="paragraph?.img"
    :key="paragraph.id + 'img'"
    :enabled="!!paragraph.imgWide"
    :viewport="!!paragraph.imgWide"
  >
    <!-- Below the two-column reader an image in the text is a figure like
         any other (OPENBRAIN-70): the figure shell, as wide as the page,
         its caption folded behind "Legend" under the picture. The desktop
         block below is as wide as the two-column text column (w-text),
         which a phone's column is not: it was cut off on the right. -->
    <figure
      v-if="asShell"
      class="ii-figure my-12"
      data-inline-image
      :data-figure-number="numbered ? paragraph.imgNumber : null"
    >
      <IllustrationPlaceholder
        :animation="shellRecord"
        inline
        :bare="!numbered"
      />
    </figure>
    <div
      v-else
      ref="block"
      class="no-select z-[60] mb-20 right-0 duration-100 border-y border-black flex flex-col justify-center items-center bg-white"
      :class="paragraph.imgWide ? 'w-full ii-wide' : 'w-text -ml-20'"
      :data-figure-number="numbered ? paragraph.imgNumber : null"
    >
      <figure class="overflow-hidden flex flex-col h-full w-full">
        <!-- A numbered image is one of the chapter's figures
             (OPENBRAIN-79): the pane's "FIG 06 · Title" row above it. -->
        <FigureHeading
          v-if="numbered"
          class="ii-heading"
          :record="shellRecord"
        />
        <!-- The picture is pressed to open it full screen (OPENBRAIN-82):
             a button over it, so the picture keeps its own description. -->
        <div
          class="ii-art"
          :class="{ 'ii-art--screen-fit': paragraph.imgScreenFit }"
        >
          <img
            class="imageH object-contain"
            :class="{ 'ii-screen-fit': paragraph.imgScreenFit }"
            :src="publicAsset(imageUrl(paragraph.img))"
            :alt="paragraph.imgAlt || paragraph.imgTitle || ''"
          />
          <button
            type="button"
            class="ii-zoom"
            :aria-label="openLabel"
            @pointerdown="onPressDown"
            @click="onPress"
          ></button>
        </div>
        <div
          v-if="paragraph?.imgCap"
          class="imgDesription text-justify break-before-all border-t border-black px-20 pr-28 py-4 pb-6 font-mono text-small w-full overflow-scroll"
        >
          {{ paragraph?.imgCap }}
        </div>
      </figure>
      <!-- Full screen: the book's viewer, on the ground the chapter's
           figure pane has, with the caption shown in full. -->
      <DemoModal
        :show="shown"
        :title="dialogTitle"
        wide
        :ground="ground"
        @close="shown = false"
      >
        <div class="ii-full">
          <FigureImages
            :images="shellRecord.images"
            :caption="shellRecord.caption"
            :label="label"
            :title="shellRecord.title"
            large
          />
        </div>
      </DemoModal>
    </div>
  </FullBleed>
</template>

<script setup>
import { publicAsset } from "@/helper/publicAsset.mjs";
import { computed, ref } from "vue";
import { imageUrl } from "@/editor/media.mjs";
import FullBleed from "@/components/chapter/FullBleed.vue";
import DemoModal from "@/components/chapter/demos/DemoModal.vue";
import FigureImages from "@/components/chapter/Illus/FigureImages.vue";
import IllustrationPlaceholder from "@/components/chapter/Illus/IllustrationPlaceholder.vue";
import FigureHeading from "@/components/chapter/Illus/FigureHeading.vue";
import { railFigureLabel } from "@/helper/railFigure";
import { useMediaQuery } from "@/composables/useMediaQuery";
import { READER_NARROW_QUERY } from "@/helper/readerLayout";

const props = defineProps({
  paragraph: Object,
});

const narrow = useMediaQuery(READER_NARROW_QUERY);
// A wide image keeps its own full-width block at every size.
const asShell = computed(() => narrow.value && !props.paragraph?.imgWide);
// The image as a figure record. Its image block may carry a figureNumber
// and a title (OPENBRAIN-79: the Retina's are numbered with the chapter's
// other figures); without a number the shell is `bare`.
const shellRecord = computed(() => ({
  id: `inline-image-${props.paragraph.id}`,
  title: props.paragraph.imgTitle || "",
  figureNumber: props.paragraph.imgNumber,
  caption: props.paragraph.imgCap || "",
  images: [
    {
      src: imageUrl(props.paragraph.img),
      alt: props.paragraph.imgAlt || props.paragraph.imgTitle || "",
    },
  ],
}));
const label = computed(() => railFigureLabel(shellRecord.value));
const numbered = computed(() => label.value !== "");

/* ── The desktop block's picture as the way to full screen (OPENBRAIN-82;
   Maura, 8 Dec: "make the image itself clickable to go full screen").
   Below 1024px the figure shell does this itself. ───────────────────── */
/* "FIG 09" as it is said: "Figure 9". */
const spokenLabel = computed(() => {
  const [, n] = /^FIG\s+0*(\w+)$/i.exec(label.value.trim()) || [];
  return n ? `Figure ${n}` : "";
});
const openLabel = computed(
  () =>
    `Open ${spokenLabel.value || props.paragraph.imgTitle || "the image"} full screen`
);
const dialogTitle = computed(
  () =>
    [label.value, props.paragraph.imgTitle].filter(Boolean).join(": ") ||
    props.paragraph.imgAlt ||
    "Image"
);
const block = ref(null);
const shown = ref(false);
const ground = ref("dark");
/* A drag that ends on the picture (a text selection that ran over it) is
   not a press. */
let press = null;
function onPressDown(e) {
  press = { x: e.clientX, y: e.clientY };
}
function onPress(e) {
  const from = press;
  press = null;
  // A keyboard press has no pointer and no place (detail 0).
  if (from && e?.detail > 0) {
    if (Math.hypot(e.clientX - from.x, e.clientY - from.y) > 8) return;
  }
  const pane = block.value
    ?.closest?.(".chapter-reader")
    ?.querySelector?.(".figure-pane");
  ground.value = pane?.dataset?.ground === "paper" ? "paper" : "dark";
  shown.value = true;
}
</script>

<style scoped>
.ii-figure {
  width: 100%;
}
.ii-screen-fit {
  width: 100%;
  max-height: calc(100svh - 12rem);
}
/* The picture's box, laid out as the picture was when it was the figure's
   own child (a column whose one item it is), so nothing moves; it is there
   to place the button over the picture. */
.ii-art {
  position: relative;
  display: flex;
  flex-direction: column;
  min-height: 0;
}
/* The picture's own cap, on its box too: a wide image's box takes the
   room that is left, and must not take more than the picture can. */
.ii-art--screen-fit {
  max-height: calc(100svh - 12rem);
}
.ii-zoom {
  position: absolute;
  inset: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  cursor: zoom-in;
}
.ii-zoom:focus-visible {
  outline: 3px solid rgb(var(--color-chapter, var(--color-accent)));
  outline-offset: -3px;
}
.ii-full {
  display: flex;
  flex-direction: column;
  height: 100%;
  padding: 1.25rem;
  box-sizing: border-box;
}
/* The heading starts on the caption's left edge, in the block's own rules. */
.ii-heading.figure-heading {
  padding: 0.875rem 1.75rem 0.875rem 3.125rem;
  border-bottom: 1px solid #000;
  background: transparent;
}
.ii-wide {
  margin-bottom: 0;
}
.ii-wide .ii-art {
  flex: 1;
  height: 0;
}
/* A full-width image keeps a readable height and centres in the reader. */
.ii-wide :deep(.imageH) {
  min-height: 0;
  flex: 1;
  height: 0;
  width: auto;
  max-width: 100%;
  margin: 0 auto;
}
.ii-wide :deep(.imgDesription) {
  max-width: 1100px;
  margin: 0 auto;
}
</style>
