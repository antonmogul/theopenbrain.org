<script setup>
/* Keep scroll-driven updates in the outline. The 200+ block chapter does
 * not need to re-render every time the reader passes a section heading. */
import { onMounted, onBeforeUnmount, ref, watch, nextTick } from "vue";

const props = defineProps({
  sections: { type: Array, required: true },
  stats: { type: Object, required: true },
});
defineEmits(["jump", "add"]);
const nav = ref(null);
const active = ref("");
let frame;
function measure() {
  frame = undefined;
  const outline = nav.value;
  if (!outline?.offsetWidth) return;
  const line =
    outline.getBoundingClientRect().top +
    Math.min(120, window.innerHeight * 0.2);
  let current = "";
  for (const section of props.sections) {
    const target = document.getElementById(`sec-${section.id}`);
    if (!target) continue;
    if (target.getBoundingClientRect().top > line) break;
    current = section.id;
  }
  if (
    window.scrollY + window.innerHeight >=
    document.documentElement.scrollHeight - 1
  )
    current = props.sections.at(-1)?.id || "";
  active.value = current;
}
function schedule() {
  if (frame === undefined) frame = window.requestAnimationFrame(measure);
}
watch(active, async () => {
  await nextTick();
  const list = nav.value?.querySelector(".co-list");
  const item = list?.querySelector("[aria-current]");
  if (!list || list.matches(":focus-within")) return;
  if (!item) {
    list.scrollTop = 0;
    return;
  }
  const diff =
    item.getBoundingClientRect().top - list.getBoundingClientRect().top;
  if (diff < 0 || diff + item.offsetHeight > list.clientHeight)
    list.scrollTop += diff - 60;
});
watch(() => props.sections, schedule, { flush: "post" });
let observer;
onMounted(() => {
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule);
  const chapter = document.getElementById("chapter-details");
  if (chapter && typeof ResizeObserver !== "undefined") {
    observer = new ResizeObserver(schedule);
    observer.observe(chapter);
  }
  schedule();
});
onBeforeUnmount(() => {
  window.removeEventListener("scroll", schedule);
  window.removeEventListener("resize", schedule);
  if (frame !== undefined) window.cancelAnimationFrame(frame);
  observer?.disconnect();
});
</script>

<template>
  <nav ref="nav" class="co" aria-label="Sections">
    <header>
      <h2>Chapter outline</h2>
      <p>
        {{ stats.words.toLocaleString() }} words · {{ stats.minutes }} min read
      </p>
    </header>
    <button
      class="co-item co-details"
      type="button"
      :aria-current="!active ? 'location' : undefined"
      @click="$emit('jump', '')"
    >
      <svg
        viewBox="0 0 20 20"
        width="16"
        height="16"
        fill="none"
        stroke="currentColor"
        stroke-width="1.5"
        aria-hidden="true"
      >
        <path d="M4 16V3h12v12H6a2 2 0 0 0 0 4h10M7 7h6" />
      </svg>
      Chapter details
    </button>
    <div class="co-list">
      <button
        v-for="(s, i) in sections"
        :key="s.id"
        class="co-item"
        type="button"
        :aria-current="active === s.id ? 'location' : undefined"
        @click="$emit('jump', s.id)"
      >
        <span class="co-number">{{ String(i + 1).padStart(2, "0") }}</span>
        <span>{{ s.title }}</span>
      </button>
    </div>
    <button class="co-item co-add" type="button" @click="$emit('add')">
      <span aria-hidden="true">+</span> Add section
    </button>
  </nav>
</template>

<style scoped>
.co {
  position: sticky;
  top: calc(var(--editor-bar-height, 72px) + 26px);
  align-self: start;
  display: flex;
  flex-direction: column;
  max-height: calc(100dvh - var(--editor-bar-height, 72px) - 50px);
  min-width: 0;
  font: 0.9375rem/1.4 var(--font-ui);
  color: rgb(var(--color-ink));
}
.co header {
  padding: 0 0 18px;
}
.co h2 {
  padding: 0;
  font-size: 1.2rem;
  line-height: 1.35;
  font-weight: 600;
  margin: 0;
}
.co p {
  font-size: 0.875rem;
  color: rgb(var(--color-mute));
  margin: 4px 0 0;
}
.co-list {
  overflow-y: auto;
  scrollbar-width: thin;
  padding-block: 6px;
  overscroll-behavior: contain;
}
.co-item {
  display: grid;
  grid-template-columns: 1.5rem minmax(0, 1fr);
  align-items: baseline;
  gap: 9px;
  width: 100%;
  text-align: left;
  padding: 9px 10px;
  background: transparent;
  color: inherit;
  font: inherit;
  line-height: 1.34;
  cursor: pointer;
  border: 0;
  overflow-wrap: anywhere;
}
.co-number {
  font: 0.75rem/1.25 var(--font-mono);
  color: rgb(var(--color-mute));
}
.co-item:hover {
  background: rgb(var(--color-ink) / 0.045);
}
.co-item:focus-visible {
  outline: 2px solid rgb(var(--color-accent));
  outline-offset: -2px;
}
.co-item[aria-current] {
  background: rgb(var(--color-accent) / 0.085);
  box-shadow: inset 3px 0 rgb(var(--color-accent));
  font-weight: 600;
}
.co-item[aria-current] .co-number {
  color: inherit;
}
.co-details,
.co-add {
  align-items: center;
  border-top: 1px solid rgb(var(--color-line));
  font-weight: 500;
  padding-block: 12px;
}
.co-add span {
  font-size: 1.25rem;
  line-height: 1;
}
@media (max-width: 900px) {
  .co {
    display: none;
  }
}
@media (max-height: 440px) {
  .co header {
    display: none;
  }
}
</style>
