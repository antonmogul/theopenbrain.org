<script>
// One count for every BaseModal on the page, so title ids never repeat (even
// across separately mounted apps, which useId() would number alike).
let modalSeq = 0;
// A confirmation can open on top of a form. Each instance owns one entry.
// Closing the top one must leave the form open and the page locked.
const stack = [];
let modalLayer = 0;
let previousOverflow = "";
</script>

<script setup>
// Teleported scrim dialog. Logic (escape, backdrop, body-scroll-lock, transitions)
// preserved from the original; chrome rebuilt to tokens. v-model:open via modelValue.
import { watch, onMounted, onUnmounted, computed, nextTick, ref } from "vue";
const props = defineProps({
  modelValue: { type: Boolean, default: false },
  show: { type: Boolean, default: undefined }, // deprecated alias
  title: { type: String, default: "" },
  size: { type: String, default: "md" }, // sm | md | lg | xl | full
  closeOnBackdrop: { type: Boolean, default: true },
  closeOnEscape: { type: Boolean, default: true },
});
const emit = defineEmits(["update:modelValue", "close"]);
// The panel is a modal dialog named by its title, so assistive tech knows
// what opened (OPENBRAIN-129: the deck editor's dialogs are all BaseModals).
const titleId = `modal-title-${++modalSeq}`;
const open = computed(() =>
  props.show !== undefined ? props.show : props.modelValue
);
function close() {
  emit("update:modelValue", false);
  emit("close");
}
const isTop = () => stack.at(-1) === titleId;
function handleBackdropClick() {
  if (isTop() && props.closeOnBackdrop) close();
}
function handleEscape(e) {
  if (
    e.key !== "Escape" ||
    e.defaultPrevented ||
    e.isComposing ||
    !isTop() ||
    !open.value ||
    !props.closeOnEscape
  )
    return;
  e.preventDefault();
  close();
}
const layer = ref(0);
function release() {
  const i = stack.indexOf(titleId);
  if (i < 0) return;
  stack.splice(i, 1);
  if (!stack.length) document.body.style.overflow = previousOverflow;
}
watch(
  open,
  (v) => {
    if (typeof document === "undefined") return;
    if (!v) return release();
    if (!stack.length) {
      previousOverflow = document.body.style.overflow;
      modalLayer = 0;
    }
    stack.push(titleId);
    layer.value = ++modalLayer;
    document.body.style.overflow = "hidden";
  },
  { immediate: true }
);
// Focus (OPENBRAIN-67). A dialog that looks after its own focus
// (useDialogFocus: ConfirmDialog, the deck dialogs) is left alone: by the
// time this runs, focus is already in the panel. Any other dialog used to
// open with focus still on the page behind it, so Tab walked the page and
// Escape was the only key that worked. Now the panel takes focus when it
// opens and whatever opened it gets focus back when it closes.
const panel = ref(null);
let opener = null;
watch(
  open,
  async (isOpen) => {
    if (!isOpen) {
      const back = opener;
      opener = null;
      if (back?.isConnected) back.focus();
      return;
    }
    if (typeof document === "undefined") return;
    const before = document.activeElement;
    await nextTick();
    await nextTick();
    if (!open.value || !panel.value || !isTop()) return;
    if (panel.value.contains(document.activeElement)) return;
    opener = before && before !== document.body ? before : null;
    panel.value.focus();
  },
  { immediate: true }
);
// aria-modal says the page behind is inert, so Tab stays in the panel: past
// the last control it wraps to the first, and Shift+Tab the other way. The
// listener is on the panel, so a dialog stacked on another (a confirm over
// the deck's Share dialog) keeps Tab in its own panel only.
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
function onPanelKeydown(e) {
  if (e.key !== "Tab" || e.defaultPrevented) return;
  const panel = e.currentTarget;
  const items = [...panel.querySelectorAll(FOCUSABLE)].filter(
    (el) => !el.closest("[hidden], [inert], [aria-hidden='true']")
  );
  if (!items.length) return;
  const active = document.activeElement;
  if (e.shiftKey && (active === items[0] || active === panel)) {
    e.preventDefault();
    items.at(-1).focus();
  } else if (!e.shiftKey && active === items.at(-1)) {
    e.preventDefault();
    items[0].focus();
  }
}
onMounted(() => document.addEventListener("keydown", handleEscape));
onUnmounted(() => {
  document.removeEventListener("keydown", handleEscape);
  release();
});
</script>

<template>
  <Teleport to="body">
    <Transition name="modal-fade">
      <div v-if="open" class="modal-root" :style="{ '--modal-layer': layer }">
        <div class="modal-backdrop" @click="handleBackdropClick" />
        <div class="modal-wrap">
          <div
            ref="panel"
            class="modal-panel"
            :class="`sz-${size}`"
            tabindex="-1"
            role="dialog"
            aria-modal="true"
            :aria-labelledby="title && !$slots.header ? titleId : undefined"
            :aria-label="title && $slots.header ? title : undefined"
            @click.stop
            @keydown="onPanelKeydown"
          >
            <div v-if="title || $slots.header" class="modal-header">
              <slot name="header"
                ><h3 :id="titleId" class="modal-title">{{ title }}</h3></slot
              >
              <button
                type="button"
                class="modal-close"
                aria-label="Close"
                @click="close"
              >
                ✕
              </button>
            </div>
            <div class="modal-body"><slot /></div>
            <div v-if="$slots.footer" class="modal-footer">
              <slot name="footer" />
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.modal-root {
  position: fixed;
  inset: 0;
  /* Above the site-wide feedback tools, in opening order. */
  z-index: calc(9000 + var(--modal-layer));
  overflow-y: auto;
}
.modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgb(var(--color-ink) / 0.4);
}
.modal-wrap {
  position: relative;
  display: flex;
  min-height: 100%;
  align-items: center;
  justify-content: center;
  padding: 16px;
}
.modal-panel {
  position: relative;
  width: 100%;
  min-width: 0;
  /* Dialogs teleport to body, whose legacy type size is 6.25px. Supply
     readable defaults even for an unstyled paragraph or form control. */
  color: rgb(var(--color-ink));
  font: 1rem/1.45 var(--font-ui);
  background: rgb(var(--color-paper));
  border: 1px solid rgb(var(--color-line));
  border-radius: var(--radius-control);
  box-shadow: 0 20px 60px rgb(var(--color-ink) / 0.18);
}
.sz-sm {
  max-width: 17.5rem;
}
.sz-md {
  max-width: 22.5rem;
}
.sz-lg {
  max-width: 32.5rem;
}
.sz-xl {
  max-width: 45rem;
}
.sz-full {
  max-width: 60rem;
}
.modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 22px;
  border-bottom: 1px solid rgb(var(--color-line));
}
.modal-title {
  padding: 0;
  overflow-wrap: anywhere;
  font-family: var(--font-body);
  font-size: var(--ui-size-20);
  font-weight: 500;
  color: rgb(var(--color-ink));
  margin: 0;
}
/* 32px square: the glyph alone was a 12 × 16px target. */
.modal-close {
  flex: none;
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  margin: -6px -8px -6px 0;
  border: 0;
  border-radius: var(--radius-control);
  background: transparent;
  color: rgb(var(--color-mute));
  font-size: var(--ui-size-16);
  cursor: pointer;
  line-height: 1;
}
.modal-panel:focus {
  outline: none;
}
.modal-close:hover {
  color: rgb(var(--color-ink));
}
.modal-body {
  padding: 22px;
}
.modal-footer {
  padding: 16px 22px;
  border-top: 1px solid rgb(var(--color-line));
  display: flex;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 8px;
}
@media (max-width: 480px) {
  .modal-wrap {
    padding: 12px;
  }
  .modal-body,
  .modal-footer,
  .modal-header {
    padding: 16px;
  }
}
@media (prefers-reduced-motion: no-preference) {
  .modal-fade-enter-active,
  .modal-fade-leave-active {
    transition: opacity 0.18s ease;
  }
  .modal-fade-enter-from,
  .modal-fade-leave-to {
    opacity: 0;
  }
}
</style>
