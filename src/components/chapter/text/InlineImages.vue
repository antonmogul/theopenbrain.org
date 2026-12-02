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
        <img
          class="imageH object-contain"
          :class="{ 'ii-screen-fit': paragraph.imgScreenFit }"
          :src="imageUrl(paragraph.img)"
          :alt="paragraph.imgAlt || paragraph.imgTitle || ''"
        />
        <div
          v-if="paragraph?.imgCap"
          class="imgDesription text-justify break-before-all border-t border-black px-20 pr-28 py-4 pb-6 font-mono text-small w-full overflow-scroll"
        >
          {{ paragraph?.imgCap }}
        </div>
      </figure>
    </div>
  </FullBleed>
</template>

<script setup>
import { computed } from "vue";
import { imageUrl } from "@/editor/media.mjs";
import FullBleed from "@/components/chapter/FullBleed.vue";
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
const numbered = computed(() => railFigureLabel(shellRecord.value) !== "");
</script>

<style scoped>
.ii-figure {
  width: 100%;
}
.ii-screen-fit {
  width: 100%;
  max-height: calc(100svh - 12rem);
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
