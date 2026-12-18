<script setup>
import { publicAsset } from "@/helper/publicAsset.mjs";
// Node view for imageBlock / widgetBlock / blockAtom in the chapter editor
// (OPENBRAIN-60). While a paragraph is being edited its images and widgets
// show as cards (the live widget runs in the preview, outside edit mode);
// they can be selected, dragged by the handle, or deleted. A widget can be
// switched between sitting on the page and opening from a card
// (OPENBRAIN-87).
import { computed } from "vue";
import { NodeViewWrapper, nodeViewProps } from "@tiptap/vue-3";
import { BLOCK_LABELS } from "@/editor/segments";
import { imageUrl } from "@/editor/media.mjs";

const props = defineProps(nodeViewProps);
const type = computed(() => props.node.type.name);
const block = computed(() => props.node.attrs.block || {});
const kind = computed(() =>
  type.value === "imageBlock"
    ? "Image"
    : type.value === "widgetBlock"
      ? "Widget"
      : BLOCK_LABELS[block.value.type] || block.value.type || "Block"
);
const title = computed(() => {
  const a = props.node.attrs;
  if (type.value === "imageBlock") return a.caption || a.alt || a.src || "";
  if (type.value === "widgetBlock") return a.title || a.widgetId || "";
  const b = block.value;
  if (b.type === "footnote" || b.type === "reference")
    return `${b.number}. ${String(b.content || "").replace(/<[^>]*>/g, "")}`;
  return b.title || "";
});
const onPage = computed(() => props.node.attrs.kind === "inline");
// Change only named copy fields; the rest of the block stays opaque data.
const fields = computed(() => {
  const a = type.value === "blockAtom" ? block.value : props.node.attrs;
  const keys =
    type.value === "imageBlock"
      ? ["title", "caption", "alt"]
      : type.value === "widgetBlock"
        ? ["title", "blurb", "credit"]
        : a.type === "break_section"
          ? ["title"]
          : a.type === "break_video"
            ? ["title", "text", "speaker"]
            : a.type === "further_reading"
              ? ["title"]
              : [];
  return keys
    .filter((key) => typeof a[key] === "string")
    .map((key) => ({
      key,
      value: a[key],
      label:
        { alt: "Image description", blurb: "Description", text: "Description" }[
          key
        ] || key[0].toUpperCase() + key.slice(1),
    }));
});
function setField(key, value) {
  props.updateAttributes(
    type.value === "blockAtom"
      ? { block: { ...block.value, [key]: value } }
      : { [key]: value }
  );
}
function setStep(index, value) {
  const steps = block.value.steps.slice();
  steps[index] = value;
  setField("steps", steps);
}
function setLinkText(index, value) {
  const links = block.value.links.map((link, i) =>
    i === index ? { ...link, text: value } : link
  );
  setField("links", links);
}
function setOnPage(on) {
  props.updateAttributes({ kind: on ? "inline" : "breakout" });
}
</script>

<template>
  <NodeViewWrapper
    class="card"
    :class="{ 'is-selected': selected }"
    contenteditable="false"
  >
    <span class="handle" data-drag-handle aria-hidden="true">⋮⋮</span>
    <img
      v-if="type === 'imageBlock' && node.attrs.src"
      :src="publicAsset(imageUrl(node.attrs.src))"
      alt=""
      class="thumb"
    />
    <span class="kind">{{ kind }}</span>
    <span class="title">{{ title }}</span>
    <label v-if="type === 'widgetBlock' && editor.isEditable" class="place">
      <input
        type="checkbox"
        :checked="onPage"
        @change="setOnPage($event.target.checked)"
      />
      On the page
    </label>
    <div
      v-if="editor.isEditable && fields.length"
      class="copy-fields"
      @mousedown.stop
    >
      <label v-for="field in fields" :key="field.key">
        {{ field.label }}
        <textarea
          :value="field.value"
          rows="2"
          @input="setField(field.key, $event.target.value)"
        />
      </label>
      <label v-for="(step, i) in block.steps || []" :key="`step-${i}`">
        Step {{ i + 1 }}
        <textarea
          :value="step"
          rows="3"
          @input="setStep(i, $event.target.value)"
        />
      </label>
      <label v-for="(link, i) in block.links || []" :key="`link-${i}`">
        Link {{ i + 1 }} label
        <textarea
          :value="link.text"
          rows="2"
          @input="setLinkText(i, $event.target.value)"
        />
      </label>
    </div>
    <p
      v-else-if="editor.isEditable && type === 'blockAtom'"
      class="copy-fields"
    >
      This block is kept unchanged. Its contents cannot be edited here.
    </p>
  </NodeViewWrapper>
</template>

<style scoped>
.card {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 8px 0;
  padding: 8px 12px;
  border: 1px solid rgb(var(--color-line));
  border-radius: 6px;
  background: rgb(var(--color-bg));
  font-family: var(--font-ui);
  font-size: var(--ui-size-14);
  user-select: none;
  flex-wrap: wrap;
}
.copy-fields {
  flex-basis: 100%;
  display: grid;
  gap: 10px;
  min-width: 0;
}
.copy-fields label {
  display: grid;
  gap: 4px;
}
.copy-fields textarea {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  padding: 8px;
  border: 1px solid rgb(var(--color-line));
  border-radius: var(--radius-control);
  color: rgb(var(--color-ink));
  background: rgb(var(--color-bg));
  font: inherit;
  resize: vertical;
}
.copy-fields textarea:focus-visible {
  outline: 2px solid rgb(var(--color-accent));
  outline-offset: 2px;
}
.card.is-selected {
  outline: 2px solid rgb(var(--color-accent));
}
.handle {
  cursor: grab;
  color: rgb(var(--color-mute));
  letter-spacing: -2px;
}
.thumb {
  width: 48px;
  height: 36px;
  object-fit: cover;
  border-radius: 4px;
}
.kind {
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: color-mix(
    in srgb,
    rgb(var(--color-accent)) 50%,
    rgb(var(--color-ink))
  );
}
.title {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: rgb(var(--color-ink));
}
.place {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 6px;
  color: rgb(var(--color-mute));
  font-size: var(--ui-size-13);
  cursor: pointer;
}
</style>
