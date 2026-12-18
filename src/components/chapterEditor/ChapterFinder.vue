<script setup>
/* Search the saved chapter in reading order. Picking a result only moves
 * focus. The current editor, selection and its local copy stay intact. */
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  useId,
  watch,
} from "vue";
import { BaseModal } from "@/components/dashboard/shared";
import { useDialogFocus } from "@/composables/useDialogFocus";
import { paragraphText } from "@/editor/plainText";

const props = defineProps({
  sections: { type: Array, required: true },
  rows: { type: Map, required: true },
  media: { type: Map, required: true },
});
const emit = defineEmits(["jump"]);
const id = useId();
const input = ref(null);
const list = ref(null);
const open = ref(false);
const query = ref("");
const active = ref(0);
const shortcut = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform || "")
  ? "⌘ K"
  : "Ctrl K";

const focus = useDialogFocus(
  () => open.value,
  () => input.value
);
function show() {
  open.value = true;
  nextTick(() => {
    input.value?.select();
  });
}
function onKey(event) {
  if (
    open.value ||
    event.defaultPrevented ||
    event.isComposing ||
    !(event.ctrlKey || event.metaKey) ||
    event.altKey ||
    event.shiftKey ||
    event.key.toLowerCase() !== "k" ||
    event.target.closest?.(
      'input,textarea,select,[contenteditable]:not([contenteditable="false"])'
    ) ||
    document.querySelector('[role="dialog"]')
  )
    return;
  event.preventDefault();
  show();
}
onMounted(() => document.addEventListener("keydown", onKey));
onBeforeUnmount(() => document.removeEventListener("keydown", onKey));

const compact = (text) => text.replace(/\s+/g, " ").trim();
const needle = computed(() => compact(query.value).toLowerCase());
const index = computed(() =>
  props.sections.flatMap((section, i) => {
    const heading = {
      sectionId: section.id,
      label: `Section ${i + 1}`,
      text: section.title || "Untitled section",
    };
    const rows = props.rows.get(section.id) || [];
    return [
      heading,
      ...rows.map((row, j) => {
        const blocks = row.content?.blocks || [];
        const text = [
          paragraphText(row),
          props.media.get(row.animation_id)?.title,
          ...blocks.flatMap((b) => [
            b?.title,
            b?.alt,
            b?.caption,
            b?.blurb,
            b?.widgetId,
          ]),
        ]
          .filter(Boolean)
          .join(" ");
        return {
          sectionId: section.id,
          blockId: row.id,
          label: `${i + 1}. ${section.title} · Block ${j + 1}`,
          text: compact(text.replace(/<[^>]*>/g, " ")),
        };
      }),
    ];
  })
);
const hits = computed(() => {
  if (!open.value) return [];
  const term = needle.value;
  return index.value.flatMap((row) => {
    if (!term) return row.blockId ? [] : [{ ...row, before: row.text }];
    const at = row.text.toLowerCase().indexOf(term);
    if (at === -1) return [];
    const start = Math.max(at - 54, 0);
    const end = at + term.length;
    return [
      {
        ...row,
        before: (start ? "…" : "") + row.text.slice(start, at),
        match: row.text.slice(at, end),
        after:
          row.text.slice(end, end + 86) +
          (row.text.length > end + 86 ? "…" : ""),
      },
    ];
  });
});
const count = computed(() => {
  const n = hits.value.length;
  if (!needle.value) return "Jump to a section";
  return n
    ? `${n} ${n === 1 ? "result" : "results"}`
    : "No matches. Try a shorter phrase.";
});
function select(index) {
  const hit = hits.value[index];
  if (!hit) return;
  focus.forget();
  open.value = false;
  nextTick(() => emit("jump", hit.sectionId, hit.blockId));
}
function step(by) {
  const n = hits.value.length;
  if (!n) return;
  active.value = (active.value + by + n) % n;
  list.value?.children[active.value]?.scrollIntoView?.({ block: "nearest" });
}
watch([needle, open], () => {
  active.value = 0;
  if (list.value) list.value.scrollTop = 0;
});
</script>

<template>
  <button
    type="button"
    class="cf-trigger"
    aria-label="Find in chapter"
    aria-haspopup="dialog"
    aria-keyshortcuts="Control+k Meta+k"
    @click="show"
  >
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      aria-hidden="true"
    >
      <circle cx="10" cy="10" r="7" />
      <path d="m15 15 6 6" />
    </svg>
    Find <kbd>{{ shortcut }}</kbd>
  </button>
  <BaseModal v-model="open" title="Find in chapter" size="lg">
    <div class="cf">
      <input
        ref="input"
        v-model="query"
        type="search"
        role="combobox"
        aria-label="Search chapter text, sections and figures"
        placeholder="Search text, sections and figures"
        autocomplete="off"
        aria-autocomplete="list"
        :aria-expanded="!!hits.length"
        :aria-controls="id"
        :aria-activedescendant="hits.length ? id + '-' + active : undefined"
        @keydown.down.prevent="step(1)"
        @keydown.up.prevent="step(-1)"
        @keydown.enter.prevent="!$event.isComposing && select(active)"
      />
      <p class="cf-count" role="status">{{ count }}</p>
      <ul
        :id="id"
        ref="list"
        class="cf-list"
        role="listbox"
        aria-label="Chapter results"
      >
        <li
          v-for="(hit, i) in hits"
          :id="id + '-' + i"
          :key="hit.blockId || hit.sectionId"
          role="option"
          :aria-selected="i === active"
          @mousedown.prevent
          @click="select(i)"
        >
          <span class="cf-label">{{ hit.label }}</span>
          <span
            >{{ hit.before }}<mark v-if="hit.match">{{ hit.match }}</mark
            >{{ hit.after }}</span
          >
        </li>
      </ul>
    </div>
  </BaseModal>
</template>

<style scoped>
.cf-trigger {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-height: 38px;
  padding: 5px 10px;
  border: 1px solid rgb(var(--color-line));
  background: rgb(var(--color-paper));
  color: rgb(var(--color-ink));
  cursor: pointer;
  font: 500 0.875rem/1.2 var(--font-ui);
}
.cf-trigger:hover {
  border-color: rgb(var(--color-ink));
}
.cf-trigger kbd {
  font: 0.75rem/1.3 var(--font-mono);
  color: rgb(var(--color-mute));
  border-left: 1px solid rgb(var(--color-line));
  padding-left: 8px;
}
.cf {
  font: 1rem/1.45 var(--font-ui);
  color: rgb(var(--color-ink));
}
.cf input {
  width: 100%;
  padding: 12px 14px;
  font: inherit;
  color: inherit;
  background: rgb(var(--color-paper));
  border: 1px solid rgb(var(--color-mute));
}
.cf input:focus,
.cf-trigger:focus-visible {
  outline: 2px solid rgb(var(--color-accent));
  outline-offset: 2px;
}
.cf-count,
.cf-label {
  font: 500 0.75rem/1.45 var(--font-mono);
  letter-spacing: 0.04em;
}
.cf-count {
  margin: 18px 0 10px;
}
.cf-label {
  font-size: 0.71875rem;
}
.cf-list {
  list-style: none;
  margin: 0;
  padding: 0;
  max-height: min(25rem, 48dvh);
  overflow-y: auto;
  overscroll-behavior: contain;
}
.cf-list li {
  cursor: pointer;
  padding: 12px 14px;
  display: grid;
  gap: 4px;
  border-top: 1px solid rgb(var(--color-line));
  overflow-wrap: anywhere;
}
.cf-list li:hover {
  background: rgb(var(--color-bg));
}
.cf-list li[aria-selected="true"] {
  background: rgb(var(--color-accent) / 0.075);
  box-shadow: inset 3px 0 rgb(var(--color-accent));
}
.cf-list mark {
  color: inherit;
  background: rgb(var(--color-complete) / 0.35);
  font-weight: 600;
}
@media (max-width: 900px) {
  .cf-trigger kbd {
    display: none;
  }
  .cf-trigger {
    padding: 7px 8px;
    gap: 5px;
    min-height: 40px;
  }
}
</style>
