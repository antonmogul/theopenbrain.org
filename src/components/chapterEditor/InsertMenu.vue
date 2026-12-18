<script setup>
/*
 * InsertMenu — the "+" between blocks on the chapter block page
 * (OPENBRAIN-61). Opens a small menu of block types and emits `choose` with
 * one of: text, heading, subsection, quote, list, image, widget, video.
 */
import { nextTick, onBeforeUnmount, ref } from "vue";

defineProps({ label: { type: String, default: "Add a block here" } });
const emit = defineEmits(["choose"]);

const open = ref(false);
const root = ref(null);

const OPTIONS = [
  { type: "text", label: "Text", hint: "A paragraph" },
  {
    type: "subsection",
    label: "Subsection",
    hint: "A heading in the contents; the blocks below join it",
  },
  {
    type: "heading",
    label: "Heading",
    hint: "Heading text, not in the contents",
  },
  { type: "image", label: "Image", hint: "Upload or pick from the library" },
  { type: "widget", label: "Widget", hint: "An interactive" },
  { type: "video", label: "Video", hint: "A YouTube video, from its link" },
  { type: "quote", label: "Quote", hint: "A quotation" },
  { type: "list", label: "List", hint: "Bulleted points" },
];

function onDocClick(e) {
  if (root.value && !root.value.contains(e.target)) close();
}
async function toggle() {
  open.value = !open.value;
  if (open.value) {
    document.addEventListener("mousedown", onDocClick);
    await nextTick();
    root.value?.querySelector(".im-item")?.focus({ preventScroll: true });
    root.value
      ?.querySelector(".im-menu")
      ?.scrollIntoView?.({ block: "nearest" });
  } else close();
}
function close() {
  open.value = false;
  document.removeEventListener("mousedown", onDocClick);
}
function choose(type) {
  close();
  emit("choose", type);
}
// A menu is worked with the arrow keys (OPENBRAIN-71): they go round its
// items in reading order, Home and End to the ends; Esc closes it and hands
// the focus back to "+"; Tab leaves it and closes it.
function onMenuKey(event) {
  const items = [...(root.value?.querySelectorAll(".im-item") || [])];
  const at = items.indexOf(document.activeElement);
  const next = (at + 1) % items.length;
  const previous = (at - 1 + items.length) % items.length;
  const to = {
    ArrowDown: next,
    ArrowRight: next,
    ArrowUp: previous,
    ArrowLeft: previous,
    Home: 0,
    End: items.length - 1,
  }[event.key];
  if (to === undefined) return;
  event.preventDefault();
  items[to]?.focus();
}
function onEscape(event) {
  if (!open.value) return;
  // This key press closed the menu: it is not also for the page.
  event.stopPropagation();
  close();
  root.value?.querySelector(".im-plus")?.focus();
}
// Only when the focus went to something else on the page. A press on an
// item in Safari takes the focus from the menu to nowhere before the click
// arrives, and closing then would lose the choice.
function onFocusOut(event) {
  const to = event.relatedTarget;
  if (open.value && to && !root.value?.contains(to)) close();
}
onBeforeUnmount(close);
</script>

<template>
  <div
    ref="root"
    class="im"
    :class="{ 'is-open': open }"
    @keydown.esc="onEscape"
    @focusout="onFocusOut"
  >
    <button
      type="button"
      class="im-plus"
      aria-haspopup="menu"
      :aria-expanded="open"
      :aria-label="label"
      @click="toggle"
    >
      <span aria-hidden="true">+</span>
    </button>
    <!-- In WebKit a press can move focus to the containing section before
         click. Keep the menu mounted until the choice has been delivered. -->
    <div
      v-if="open"
      class="im-menu"
      role="menu"
      :aria-label="label"
      @keydown="onMenuKey"
    >
      <button
        v-for="o in OPTIONS"
        :key="o.type"
        type="button"
        role="menuitem"
        class="im-item"
        @mousedown.prevent
        @click="choose(o.type)"
      >
        <span class="im-label">{{ o.label }}</span>
        <span class="im-hint">{{ o.hint }}</span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.im {
  position: relative;
  display: flex;
  align-items: center;
  height: 18px;
  margin: 2px 0;
}
.im::before {
  content: "";
  position: absolute;
  inset: 50% 0 auto 28px;
  height: 1px;
  background: rgb(var(--color-accent) / 0.35);
  opacity: 0;
  transition: opacity 0.12s ease;
}
.im:hover::before,
.im.is-open::before,
.im:focus-within::before {
  opacity: 1;
}
.im-plus {
  position: relative;
  z-index: 1;
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  margin-left: -4px;
  border: 1px solid rgb(var(--color-line));
  border-radius: 50%;
  background: rgb(var(--color-paper));
  color: rgb(var(--color-mute));
  font-size: var(--ui-size-15);
  line-height: 1;
  cursor: pointer;
  opacity: 1;
  transition: opacity 0.12s ease;
}
.im:hover .im-plus,
.im.is-open .im-plus,
.im-plus:focus-visible {
  opacity: 1;
  border-color: rgb(var(--color-accent));
  color: rgb(var(--color-accent));
}
.im-plus:focus-visible {
  outline: 2px solid rgb(var(--color-accent));
  outline-offset: 2px;
}
/* Under a finger the plus answers to presses around it; the circle
   keeps its size between the blocks (OPENBRAIN-74). */
@media (pointer: coarse) {
  .im-plus::after {
    content: "";
    position: absolute;
    inset: -6px;
  }
}
.im-menu {
  position: absolute;
  top: 24px;
  scroll-margin-block: calc(var(--editor-bar-height, 0px) + 44px) 16px;
  max-height: max(140px, calc(100dvh - var(--editor-bar-height, 0px) - 72px));
  overflow: auto;
  left: 0;
  z-index: 30;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 2px;
  width: min(360px, calc(100vw - 48px));
  padding: 6px;
  border: 1px solid rgb(var(--color-line));
  border-radius: var(--radius-control);
  background: rgb(var(--color-paper));
  box-shadow: 0 12px 32px rgb(0 0 0 / 0.12);
}
.im-item {
  display: grid;
  gap: 1px;
  padding: 8px 10px;
  border: 0;
  border-radius: var(--radius-control);
  background: transparent;
  text-align: left;
  cursor: pointer;
  font-family: var(--font-ui);
}
.im-item:hover,
.im-item:focus-visible {
  background: rgb(var(--color-accent) / 0.08);
  outline: none;
}
.im-item:focus-visible {
  outline: 2px solid rgb(var(--color-accent));
  outline-offset: -2px;
}
.im-label {
  font-size: var(--ui-size-14);
  font-weight: 600;
  color: rgb(var(--color-ink));
}
.im-hint {
  font-size: var(--ui-size-12);
  color: rgb(var(--color-mute));
}
</style>
