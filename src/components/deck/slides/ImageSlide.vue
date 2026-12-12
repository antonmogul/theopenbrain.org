<script setup>
// One picture shown whole (OPENBRAIN-58): a figure from the book beside its
// title and legend, or, with `full`, a picture that fills the slide, which is
// how a teacher's own slide comes in. The picture is never cropped: figures
// are data, and a cropped axis is a wrong figure.
import DeckSlide from "../DeckSlide.vue";
import DeckImage from "../DeckImage.vue";

defineProps({
  // The picture alone, filling the slide; the title is still its name.
  full: { type: Boolean, default: false },
  eyebrow: { type: String, default: "" },
  title: { type: String, required: true },
  caption: { type: String, default: "" },
  credit: { type: String, default: "" },
  image: { type: Object, default: () => ({ src: "", alt: "" }) },
});
</script>

<template>
  <DeckSlide tone="dark" class="image-slide" :class="{ 'is-full': full }">
    <div class="image-slide__image">
      <slot>
        <DeckImage
          :src="image.src"
          :alt="image.alt || title"
          :placeholder="image.placeholder || 'Image'"
          fit="contain"
        />
      </slot>
    </div>
    <div v-if="!full" class="image-slide__copy">
      <span class="deck-eyebrow image-slide__eyebrow">{{ eyebrow }}</span>
      <div class="image-slide__middle">
        <h2 class="image-slide__title">{{ title }}</h2>
        <p v-if="caption" class="image-slide__caption">{{ caption }}</p>
      </div>
      <span class="image-slide__credit">{{ credit }}</span>
    </div>
    <h2 v-else class="image-slide__name">{{ title }}</h2>
  </DeckSlide>
</template>

<style scoped>
.image-slide {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 600px;
}
.image-slide.is-full {
  grid-template-columns: minmax(0, 1fr);
}
.image-slide__image {
  position: relative;
  margin: 64px;
}
.image-slide.is-full .image-slide__image {
  margin: 0;
}
.image-slide__copy {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: 100px 80px 100px 16px;
}
.image-slide__eyebrow {
  color: rgb(var(--color-warn));
}
.image-slide__middle {
  display: flex;
  flex-direction: column;
  gap: 32px;
}
.image-slide__title {
  font-size: 56px;
  line-height: 1.15;
  font-weight: 500;
  text-wrap: balance;
}
.image-slide__caption {
  font-size: 28px;
  line-height: 1.5;
  color: rgb(var(--deck-body) / 0.8);
  text-wrap: pretty;
}
.image-slide__credit {
  font-family: "IBM Plex Mono", ui-monospace, monospace;
  font-size: 22px;
  color: rgb(var(--color-mute));
}
/* A full picture keeps its name for screen readers and the outline. */
.image-slide__name {
  position: absolute;
  width: 1px;
  height: 1px;
  /* Clip without a scroll box that SlidePreview would flag as overflow. */
  clip-path: inset(50%);
  white-space: nowrap;
}
</style>
