<script setup>
import { computed, inject, onBeforeUnmount, onMounted, ref } from "vue";
import ImageSlide from "./ImageSlide.vue";
import DeckImage from "../DeckImage.vue";
import WidgetFrame from "@/widgets/uploaded/WidgetFrame.vue";
import { fetchUploadedWidget } from "@/widgets/uploaded/useUploadedWidgets";
import { useChapterCatalog } from "@/composables/useChapterCatalog";
import { rampForModule } from "@/helper/chapterTheme";
import { DECK_WIDGET, isSlideWidget } from "@/data/decks/widget";

const props = defineProps({
  widgetId: { type: String, required: true, validator: isSlideWidget },
  full: { type: Boolean, default: false },
  eyebrow: { type: String, default: "" },
  title: { type: String, required: true },
  caption: { type: String, default: "" },
  credit: { type: String, default: "" },
  stages: { type: Array, default: () => [] },
  select: { type: String, default: "" },
  still: { type: Object, default: () => ({ src: "", alt: "" }) },
});
const stage = inject(DECK_WIDGET, null);
const catalog = useChapterCatalog();
const widget = ref(null);
const box = ref(null);
const height = ref(0);
const live = computed(() => stage?.value.active && widget.value?.html);
const ramp = computed(() => {
  const slug = stage?.value.source?.moduleSlug;
  return (
    rampForModule(catalog.findBySlug(slug) || { slug }) ||
    widget.value?.ramp ||
    "fund"
  );
});
let observer;
onMounted(async () => {
  if (!stage || !isSlideWidget(props.widgetId)) return;
  observer = new ResizeObserver(([e]) => (height.value = e.contentRect.height));
  observer.observe(box.value);
  try {
    const [row] = await Promise.all([
      fetchUploadedWidget(props.widgetId.slice(7)),
      stage.value.source?.moduleSlug ? catalog.fetchCatalog() : null,
    ]);
    if (row?.status === "published") widget.value = row;
  } catch {
    /* Missing uploads keep their still, including for creators. */
  }
});
onBeforeUnmount(() => observer?.disconnect());
</script>

<template>
  <ImageSlide v-bind="props" class="widget-slide">
    <div ref="box" class="widget-slide__box" data-deck-interactive>
      <div class="widget-slide__still" :class="{ 'is-live': live }">
        <DeckImage
          :src="still.src"
          :alt="still.alt || title"
          placeholder="Interactive figure unavailable"
          fit="contain"
        />
      </div>
      <WidgetFrame
        v-if="live && height"
        :html="widget.html"
        :title="title"
        :ramp="ramp"
        :select="select"
        :step="stage.step"
        @step-ready="stage.setStepReady($event)"
        @navigate="stage.move($event)"
        :max-height="height"
        shrink-to-fit
        fit-content
        eager
        escape-to-host
        @escape="stage.returnFocus()"
      />
    </div>
    <p v-if="!stage" class="widget-slide__note">Runs live when presented</p>
  </ImageSlide>
</template>

<style scoped>
.widget-slide__box {
  position: absolute;
  inset: 0;
  overflow: hidden;
  overflow: clip;
}
.widget-slide__still {
  position: absolute;
  inset: 0;
}
.widget-slide__still.is-live {
  display: none;
}
.widget-slide__note {
  position: absolute;
  bottom: 12px;
  left: 24px;
  font-size: 22px;
  color: rgb(var(--color-mute));
}
@media print {
  .widget-slide__box :deep(.widget-box),
  .widget-slide__note {
    display: none;
  }
  .widget-slide__still.is-live {
    display: block;
  }
}
</style>
