<script setup>
/*
 * UploadedWidgetEmbed — an uploaded widget in a chapter (OPENBRAIN-105):
 * what embeds.js renders for widgetId "upload:<slug>", in a breakout, an
 * inline stage or the figure panel. It loads the widget by slug and runs it
 * in a WidgetFrame, in the chapter's colour (the ramp on <html>, set by the
 * router), else the colour it was uploaded with. In the figure pane the
 * host provides the height to fit (WIDGET_FIT, OPENBRAIN-148); elsewhere
 * the frame grows with the widget. In the full-screen dialog the host says
 * so (WIDGET_FULLSCREEN, OPENBRAIN-178) and the widget hears it through the
 * bridge.
 */
import { computed, inject, onMounted, ref } from "vue";
import WidgetFrame from "./WidgetFrame.vue";
import { fetchUploadedWidget } from "./useUploadedWidgets";
import { useMediaQuery } from "@/composables/useMediaQuery";
import {
  WIDGET_FIT,
  WIDGET_FULLSCREEN,
  WIDGET_SCROLLABLE,
  WIDGET_PART,
  WIDGET_SELECT,
  WIDGET_PANE_GROUND,
  WIDGET_FIT_CONTENT,
  WIDGET_PHONE_FIT,
} from "./widgetHost";

const props = defineProps({
  slug: { type: String, required: true },
  eager: { type: Boolean, default: false },
});
const emit = defineEmits(["ready", "unavailable"]);

const fit = inject(WIDGET_FIT, null);
const scrollable = inject(WIDGET_SCROLLABLE, ref(false));
const fullScreen = inject(WIDGET_FULLSCREEN, ref(false));
const fitContent = inject(WIDGET_FIT_CONTENT, ref(false));
const phoneFit = inject(WIDGET_PHONE_FIT, ref(""));
const phone = useMediaQuery(
  "(max-width: 470px) and (max-device-width: 767px) and (pointer: coarse)"
);
// Read the host screen, never the fitter's virtual iframe viewport: widening
// that viewport can cross a widget's phone breakpoint and reverse its layout.
const nativePhone = computed(() => phone.value && phoneFit.value === "native");
const part = inject(WIDGET_PART, ref(""));
const select = inject(WIDGET_SELECT, ref(""));
const paneGround = inject(WIDGET_PANE_GROUND, ref(null));
const maxHeight = computed(() => (fit && fit.value > 0 ? fit.value : null));

const widget = ref(null);
const state = ref("loading"); // loading | ready | missing

onMounted(async () => {
  try {
    widget.value = await fetchUploadedWidget(props.slug);
    state.value = widget.value?.html ? "ready" : "missing";
    if (state.value === "missing") emit("unavailable");
  } catch (err) {
    console.warn(`[uploaded widget] ${props.slug} didn't load`, err);
    state.value = "missing";
    emit("unavailable");
  }
});

const ramp = computed(
  () =>
    (typeof document !== "undefined" &&
      document.documentElement.getAttribute("data-chapter")) ||
    widget.value?.ramp ||
    "fund"
);
</script>

<template>
  <div class="uw" :style="{ '--widget-ground': paneGround }">
    <WidgetFrame
      v-if="state === 'ready'"
      :html="widget.html"
      :ramp="ramp"
      :title="widget.title"
      :max-height="maxHeight"
      :shrink-to-fit="!scrollable && !nativePhone"
      :fit-content="fitContent && !nativePhone"
      :full-screen="fullScreen"
      :part="part"
      :initial-explanation="slug === 'retina-refraction-errors'"
      :select="select"
      :eager="eager"
      :pane-ground="paneGround"
      :wait-for-artwork="
        ['retina-retinal-cell-types', 'retina-center-surround'].includes(slug)
      "
      @report="(report) => report.ready && emit('ready', report)"
    />
    <p v-else-if="state === 'missing'" class="uw-note">
      This interactive isn't available yet.
    </p>
    <div v-else class="uw-wait" aria-hidden="true" />
  </div>
</template>

<style scoped>
.uw {
  width: 100%;
}
.uw-note {
  margin: 0;
  padding: 1.5rem;
  font-size: 0.95rem;
  color: rgb(var(--color-mute));
}
.uw-wait {
  min-height: 12rem;
  background: var(--widget-ground, #1c1c1c);
}
</style>
