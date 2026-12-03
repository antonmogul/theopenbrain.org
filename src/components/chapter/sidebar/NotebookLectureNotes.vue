<script setup>
// The Notebook's "Lecture notes" layer (OPENBRAIN-59): the notes the reader
// took on lecture slides made from this chapter, one labelled set per
// lecture session, under their own chapter notes. A note opens the place in
// the chapter its slide came from; the slide itself is one link away.
//
// It is given the layers (helper/lectureNotes.js, lectureLayers) and says
// which note was pressed; where that goes is the reader's business.
defineProps({
  // [{ sessionId, label, title, heldOn, lecturePath, notes: [placed note] }]
  layers: { type: Array, default: () => [] },
});
const emit = defineEmits(["open"]);

const where = (note) =>
  note.anchor?.kind === "paragraph"
    ? "Show in the chapter"
    : note.anchor?.kind === "section"
      ? "Show the section"
      : "";
</script>

<template>
  <!-- A div, not a <section>: inside .chapter-reader a global rule gives
       every <section> a screen of height. -->
  <div
    v-if="layers.length"
    class="nln"
    role="region"
    aria-labelledby="nln-heading"
    data-testid="notebook-lecture-notes"
  >
    <h3 id="nln-heading" class="nln__heading">Lecture notes</h3>
    <div
      v-for="layer in layers"
      :key="layer.sessionId || layer.label"
      class="nln__layer"
      data-testid="lecture-layer"
    >
      <div class="nln__layer-head">
        <span class="nln__label">{{ layer.label }}</span>
        <router-link
          v-if="layer.lecturePath"
          :to="layer.lecturePath"
          class="nln__link"
          >Open lecture</router-link
        >
      </div>
      <ul class="nln__notes">
        <li v-for="note in layer.notes" :key="note.id" class="nln__note">
          <p class="nln__slide">
            Slide {{ note.slide_number || "" }}
            <template v-if="note.slide_label">
              · {{ note.slide_label }}</template
            >
          </p>
          <p class="nln__content">{{ note.content }}</p>
          <div class="nln__actions">
            <button
              v-if="where(note)"
              type="button"
              class="nln__action"
              @click="emit('open', note)"
            >
              {{ where(note) }}
            </button>
            <router-link
              v-if="note.slidePath"
              :to="note.slidePath"
              class="nln__action"
              >Open slide</router-link
            >
          </div>
        </li>
      </ul>
    </div>
  </div>
</template>

<style scoped>
.nln {
  margin-top: 8px;
  padding: 16px 0 0;
  border-top: 1px solid rgb(var(--color-line));
}
.nln__heading {
  margin: 0 0 4px;
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  font-weight: 400;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: rgb(var(--color-mute));
}
.nln__layer {
  padding: 10px 0 4px;
}
.nln__layer-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px 12px;
  padding-left: 10px;
  border-left: 3px solid rgb(var(--color-accent));
}
.nln__label {
  font-family: var(--font-ui);
  font-size: var(--ui-size-13);
  font-weight: 500;
  color: rgb(var(--color-ink));
}
.nln__notes {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
}
.nln__note {
  padding: 12px 0;
  border-bottom: 1px solid rgb(var(--color-line));
}
.nln__slide {
  margin: 0 0 4px;
  font-family: var(--font-mono);
  font-size: var(--ui-size-10);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: rgb(var(--color-mute));
}
.nln__content {
  margin: 0;
  font-size: var(--ui-size-14);
  line-height: 1.55;
  color: rgb(var(--color-ink));
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.nln__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
  margin-top: 8px;
}
.nln__action,
.nln__link {
  padding: 0;
  border: 0;
  background: none;
  font-family: var(--font-mono);
  font-size: var(--ui-size-10);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: rgb(var(--color-mute));
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
}
.nln__action:hover,
.nln__link:hover {
  color: rgb(var(--color-ink));
}
.nln__action:focus-visible,
.nln__link:focus-visible {
  outline: 2px solid rgb(var(--color-accent));
  outline-offset: 2px;
}
</style>
