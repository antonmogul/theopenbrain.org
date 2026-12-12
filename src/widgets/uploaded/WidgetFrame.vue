<script setup>
/*
 * WidgetFrame — an uploaded widget running in the book (OPENBRAIN-105).
 *
 * A sandboxed iframe (scripts only: no same-origin, so the widget cannot
 * reach the reader's session, cookies or the page) whose document comes
 * from widgetHost.buildWidgetDoc: the book's policy, tokens and bridge
 * around the author's HTML. The frame is as tall as the widget says it is,
 * and it reports what the bridge sees (size, overflow, errors, blocked
 * requests) for the Studio's checks.
 *
 * With `maxHeight` (the figure pane, OPENBRAIN-148) the frame never grows
 * past that height, and tells the widget through the bridge so it can fit
 * its picture, caption and controls into the box instead of overflowing it.
 * A widget that stays taller anyway (uploaded before the kit had `fit`) is
 * shown shrunk to the box, whole, rather than cut off.
 *
 * A link pressed in the widget arrives as an `open` message and the host
 * opens it in a new tab (OPENBRAIN-79): the sandbox has no `allow-popups`,
 * so the frame cannot. `openLink` holds the rules.
 *
 * With `fullScreen` (the dialog the band's expand button opens,
 * OPENBRAIN-178) the document is built saying so, and the widget lays itself
 * out for a screen of its own.
 */
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from "vue";
import {
  buildWidgetDoc,
  fitHeight,
  fitMessage,
  fitScale,
  fitWidthPercent,
  scaleMessage,
  themeMessage,
  widgetLinkTarget,
  motionChoiceOf,
  safePaneGround,
  widenedFit,
} from "./widgetHost";

const props = defineProps({
  /** The widget's HTML (one self-contained file). */
  html: { type: String, required: true },
  /** Subject ramp for the accent: fund | perc | move | lear | deve. */
  ramp: { type: String, default: "fund" },
  /** Accessible name for the frame. */
  title: { type: String, default: "Interactive figure" },
  /** A fixed width in px (the Studio's previews); default: the container. */
  width: { type: Number, default: null },
  /** Starting height before the widget reports its own. */
  minHeight: { type: Number, default: 240 },
  /**
   * The height the frame must fit in px (the figure pane), or null to grow
   * with the widget (an inline band, a breakout, the Studio).
   */
  maxHeight: { type: Number, default: null },
  /** A full-width stage keeps its width; long content remains scrollable. */
  shrinkToFit: { type: Boolean, default: true },
  /** Rails include nested controls in the fit and expand the virtual stage. */
  fitContent: { type: Boolean, default: false },
  /** Open an explanation once through a compatible widget's own controller. */
  initialExplanation: { type: Boolean, default: false },
  /** The part of the drawing to start on, as a slug (initialSelectOf). */
  select: { type: String, default: "" },
  part: { type: String, default: "" },
  eager: { type: Boolean, default: false },
  waitForArtwork: { type: Boolean, default: false },
  paneGround: { type: String, default: null },
  /** The frame is the full-screen dialog's: the widget is told so. */
  fullScreen: { type: Boolean, default: false },
  /** Slides return keyboard focus without entering the widget's fullscreen UI. */
  step: { type: Object, default: null },
  escapeToHost: { type: Boolean, default: false },
});
const emit = defineEmits(["report", "escape", "step-ready", "navigate"]);

const frame = ref(null);
const sizing = () => ({
  minHeight: props.minHeight,
  maxHeight: props.maxHeight,
});
const height = ref(fitHeight(0, sizing()));
const report = ref({
  ready: false,
  height: 0,
  scrollWidth: 0,
  viewport: 0,
  errors: [],
  blocked: [],
});

// The reader's motion choice in the book wins over the device's
// (OPENBRAIN-192): "Turn animations on" must reach the widgets too. It is
// read from <html data-reduce-motion> and followed live; a change rebuilds
// the document, since the widget's own queries are answered in its text.
const motionChoice = ref(motionChoiceOf());
let motionObserver = null;
const reduceMotion = () =>
  motionChoice.value === "off" ||
  (motionChoice.value !== "on" &&
    typeof window !== "undefined" &&
    !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

// The box's height at creation goes into the document so the widget lays
// out for it from its first paint; later changes arrive as `fit` messages
// (a new srcdoc would reload the widget).
const initialFit = props.maxHeight;
const doc = computed(() =>
  buildWidgetDoc(props.html, {
    ramp: props.ramp,
    reduceMotion: reduceMotion(),
    maxHeight: initialFit,
    initialExplanation: props.initialExplanation,
    select: props.select,
    part: props.part,
    fitContent: props.fitContent,
    waitForArtwork: props.waitForArtwork,
    fullScreen: props.fullScreen,
    escapeToHost: props.escapeToHost,
    motionChoice: motionChoice.value,
    paneGround: props.paneGround,
  })
);

/*
 * Shrinking a widget that doesn't fit the box. The decision is made once,
 * from the size the widget reports while its viewport is the box (its
 * first paint, or after the box resized), and then held: a scaled frame is
 * laid out taller than the box, and a widget that fills its viewport would
 * report that taller size and shrink again, without end. The box resizing
 * starts a new decision; a report that doesn't come within a moment (a
 * widget whose content didn't change) is decided from the last one.
 *
 * The box of a shrunk frame never scrolls (the .widget-box--scaled rule
 * below): the frame is drawn at the box's height but laid out taller, and
 * that layout height made the box a scroller, so a wheel over a pinned
 * RetINaBox moved the tool half out of its own box (Stuart, 7 Dec,
 * OPENBRAIN-83).
 *
 * On a rail (`fitContent`) a shrunk frame is also laid out wider by the
 * same factor (`wide`, fitWidthPercent), so the picture spans the track
 * instead of standing in the middle of it. The first report at the new
 * width proves it (widenedFit): a widget that grew taller with the room
 * goes back to the box's width and is not tried again until the box
 * resizes.
 */
const scale = ref(1);
const frameHeight = ref(0); // the layout height while scaled
const wide = ref(false);
let widening = null; // { before, whole } until the wider layout is proven
let deciding = !!(props.maxHeight > 0);
let decideTimer = null;

function decide() {
  clearTimeout(decideTimer);
  decideTimer = null;
  deciding = false;
  const contentHeight = props.fitContent
    ? Math.max(report.value.height, report.value.contentHeight || 0)
    : report.value.height;
  const s = props.shrinkToFit ? fitScale(contentHeight, props.maxHeight) : 1;
  scale.value = s;
  frameHeight.value =
    s < 1
      ? (props.fitContent ? Math.ceil : Math.round)(
          fitHeight(contentHeight, sizing()) / s
        )
      : 0;
  wide.value = props.fitContent && s < 1;
  widening = wide.value
    ? {
        before: report.value.viewport,
        // The shrink shows all of the widget (it did not stop at its floor).
        whole: contentHeight * s <= props.maxHeight + 2,
      }
    : null;
  if (props.fitContent) nextTick(sendFit);
  sendScale();
}

function proveWide(m) {
  const verdict = widenedFit({
    viewport: m.viewport,
    before: widening.before,
    scale: scale.value,
    content: Math.max(m.height, m.contentHeight || 0),
    frameHeight: frameHeight.value,
    whole: widening.whole,
  });
  if (verdict === "wait") return;
  widening = null;
  if (verdict === "refuse") wide.value = false;
}

function redecide() {
  clearTimeout(decideTimer);
  scale.value = 1;
  frameHeight.value = 0;
  wide.value = false;
  widening = null;
  deciding = !!(props.maxHeight > 0);
  if (deciding && report.value.height) decideTimer = setTimeout(decide, 300);
  sendScale();
}

function sendTheme() {
  frame.value?.contentWindow?.postMessage(
    themeMessage(props.ramp, reduceMotion()),
    "*"
  );
  sendFit();
  sendScale();
}

function sendFit() {
  frame.value?.contentWindow?.postMessage(
    fitMessage(
      props.fitContent && frameHeight.value
        ? frameHeight.value
        : props.maxHeight
    ),
    "*"
  );
}

// The scale the frame is drawn at, so its canvases can be drawn with
// pixels to spare while it is shrunk (widgetHost's bridge).
function sendScale() {
  frame.value?.contentWindow?.postMessage(scaleMessage(scale.value), "*");
}

/*
 * A link out of the widget. The frame's sandbox opens nothing, so the host
 * opens the tab, on its own terms: a full https address, only while the
 * reader's press is still live (a widget cannot open a tab by itself; where
 * the browser cannot say, its own pop-up blocker decides), one a second,
 * and the new page gets no handle on the book (noopener) and no referrer.
 */
let lastOpened = 0;
function openLink(url) {
  const href = widgetLinkTarget(url);
  const now = Date.now();
  if (!href || now - lastOpened < 1000) return;
  if (navigator.userActivation?.isActive === false) return;
  lastOpened = now;
  window.open(href, "_blank", "noopener,noreferrer");
}

// Stage changes are messages, never srcdoc changes (which restart the widget).
let stepping = false;
function sendStep() {
  if (!stepping || !props.step) return;
  const { index, name, count } = props.step;
  frame.value?.contentWindow?.postMessage(
    { __ob: 1, type: "step", index, name, count },
    "*"
  );
}
watch(() => props.step, sendStep);
watch(doc, () => {
  if (stepping) emit("step-ready", false);
  stepping = false;
});

function onMessage(e) {
  if (!frame.value || e.source !== frame.value.contentWindow) return;
  const m = e.data;
  if (!m || !m.__ob) return;
  if (m.type === "steps-ready" && props.step) {
    stepping = true;
    emit("step-ready", true);
    sendStep();
    return;
  }
  if (m.type === "navigate") {
    if (
      stepping &&
      props.step &&
      document.activeElement === frame.value &&
      (m.delta === -1 || m.delta === 1)
    )
      emit("navigate", m.delta);
    return;
  }
  const r = { ...report.value };
  if (m.artwork && props.waitForArtwork) {
    const { x, y, width, height, viewBox } = m.artwork;
    const box = String(viewBox || "")
      .trim()
      .split(/\s+/)
      .map(Number);
    if (
      [x, y, width, height, ...box].every(Number.isFinite) &&
      width > 0 &&
      height > 0 &&
      box.length === 4 &&
      box[2] > 0 &&
      box[3] > 0
    ) {
      const host = frame.value.getBoundingClientRect();
      const scale = host.width / frame.value.clientWidth;
      r.artwork = {
        x: host.x + x * scale,
        y: host.y + y * scale,
        width: width * scale,
        height: height * scale,
        viewBox: box,
      };
    }
  }
  if (m.type === "size") {
    r.height = m.height;
    r.contentHeight = m.contentHeight || m.height;
    r.scrollWidth = m.scrollWidth;
    r.viewport = m.viewport;
    height.value = fitHeight(m.height, sizing());
    report.value = r;
    if (deciding) decide();
    else if (widening) proveWide(m);
  } else if (m.type === "ready") {
    r.ready = true;
    sendTheme();
  } else if (m.type === "error") {
    r.errors = [...r.errors, m.message].slice(-20);
  } else if (m.type === "blocked") {
    if (!r.blocked.includes(m.url)) r.blocked = [...r.blocked, m.url];
  } else if (m.type === "open") {
    openLink(m.url);
    return;
  } else if (m.type === "escape") {
    emit("escape");
    // Escape pressed in the full-screen frame: the page never saw it. Hand
    // it on as the key press it was, from the frame (a key press has an
    // element for its target, and listeners read it), so the dialog closes
    // as it does from its own controls.
    if (props.fullScreen)
      frame.value.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Escape",
          bubbles: true,
          cancelable: true,
        })
      );
    return;
  } else return;
  report.value = r;
  emit("report", r);
}

// A new file or colour starts a fresh report.
watch(
  () => [props.html, props.ramp],
  () => {
    report.value = {
      ready: false,
      height: 0,
      scrollWidth: 0,
      viewport: 0,
      errors: [],
      blocked: [],
    };
    height.value = fitHeight(0, sizing());
    redecide();
  }
);

// The pane resized: clamp again, tell the widget, and decide afresh.
watch(
  () => props.maxHeight,
  () => {
    height.value = fitHeight(report.value.height, sizing());
    redecide();
    sendFit();
  }
);

onMounted(() => {
  window.addEventListener("message", onMessage);
  if (typeof MutationObserver !== "undefined") {
    motionObserver = new MutationObserver(() => {
      motionChoice.value = motionChoiceOf();
    });
    motionObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-reduce-motion"],
    });
  }
});
onBeforeUnmount(() => {
  motionObserver?.disconnect();
  window.removeEventListener("message", onMessage);
  clearTimeout(decideTimer);
});
</script>

<template>
  <div
    class="widget-box"
    :class="{ 'widget-box--scaled': scale < 1, 'widget-box--wide': wide }"
    :style="{
      height: `${height}px`,
      width: width ? `${width}px` : '100%',
      '--widget-ground': safePaneGround(paneGround),
    }"
    :data-widget-scale="scale < 1 ? scale : undefined"
  >
    <iframe
      ref="frame"
      class="widget-frame"
      :srcdoc="doc"
      sandbox="allow-scripts"
      :title="title"
      :loading="eager ? 'eager' : 'lazy'"
      referrerpolicy="no-referrer"
      :style="{
        width: wide ? `${fitWidthPercent(scale)}%` : undefined,
        height: `${scale < 1 ? frameHeight : height}px`,
        transform: scale < 1 ? `scale(${scale})` : undefined,
      }"
      @load="sendTheme"
    />
  </div>
</template>

<style scoped>
.widget-box {
  display: block;
  max-width: 100%;
  overflow-x: hidden;
  overflow-y: auto;
  background: var(--widget-ground, #1c1c1c);
}
.widget-frame {
  display: block;
  width: 100%;
  border: 0;
  background: var(--widget-ground, #1c1c1c);
}
/* A shrunk frame is drawn at the box's height but laid out taller, and a
   box that could scroll would scroll over that layout height: clip, which
   is no scroll container at all (hidden for engines without it). */
.widget-box--scaled {
  overflow: hidden;
  overflow: clip;
}
.widget-box--scaled .widget-frame {
  transform-origin: top center;
}
/* Laid out wider than the box and drawn from its left edge: the picture is
   the box's width. */
.widget-box--wide .widget-frame {
  transform-origin: top left;
}
</style>
