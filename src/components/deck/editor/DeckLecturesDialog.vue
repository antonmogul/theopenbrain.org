<script setup>
// A deck's lectures (OPENBRAIN-58): each is a dated link to the deck's
// published slides. Students open it before, during and after class, take a
// note on each slide, and find those notes in the chapter at the paragraph
// the slide came from. The same lecture given twice is two links, so a
// student who comes twice keeps two sets of notes.
//
// From the day of its first lecture the deck is locked (OPENBRAIN-65), so a
// lecture always shows what was taught. The dialog says so before a lecture
// dated today or earlier is made; a locked deck still takes more lectures.
//
// A held lecture (dated today or earlier) is permanent: students' notes
// belong to it, so it has no Delete, and the database refuses one anyway
// (`lecture_held`). There is no date field on a lecture already made, held
// or not: a lecture still to come that is on the wrong day is deleted and
// made again.
//
// `source` is useLectureSessions() by default; stories and tests pass their
// own so nothing asks the network.
import { computed, ref, watch } from "vue";
import {
  BaseModal,
  Button,
  ConfirmDialog,
} from "@/components/dashboard/shared";
import {
  HELD_LECTURE_MESSAGE,
  formatLectureDate,
  lectureHeld,
  lectureUrl,
  todayIso,
  useLectureSessions,
} from "@/composables/useLectureSessions";
import { useDialogFocus } from "./editorA11y.js";
import "./deckEditor.css";

const props = defineProps({
  open: { type: Boolean, default: false },
  // The deck row: id, title, status, version, published_version.
  deck: { type: Object, required: true },
  // { sessions, status, error, busy, load, create, remove }
  source: { type: Object, default: null },
  // The day the deck was first taught (YYYY-MM-DD) when it is locked.
  lockedOn: { type: String, default: null },
});
const emit = defineEmits(["close", "copy", "copy-failed"]);

const api = props.source || useLectureSessions();
const { sessions, status, error, busy } = api;

const published = computed(() => props.deck.status === "published");
const unpublishedChanges = computed(
  () =>
    published.value &&
    Number(props.deck.version) > Number(props.deck.published_version)
);

const title = ref("");
const heldOn = ref(todayIso());
const titleInput = ref(null);
const doneButton = ref(null);
const copiedId = ref(null);
const deleting = ref(null);

watch(
  () => props.open,
  (open) => {
    if (!open) return;
    title.value = props.deck.published_title || props.deck.title || "";
    heldOn.value = todayIso();
    copiedId.value = null;
    api.load(props.deck.id);
  },
  { immediate: true }
);

// The day the deck was first taught: what the editor knew when the dialog
// opened, or a lecture made here since that has already been held.
const taughtOn = computed(() => {
  if (props.lockedOn) return props.lockedOn;
  const today = todayIso();
  const held = sessions.value
    .map((s) => String(s.held_on || "").slice(0, 10))
    .filter((day) => day && day <= today)
    .sort();
  return held[0] || null;
});

// Today or earlier: this lecture is held from the moment it is made. It
// can't be deleted or moved afterwards, and the first one locks the deck.
const heldAtOnce = computed(() => lectureHeld({ held_on: heldOn.value }));
const locksDeck = computed(() => !taughtOn.value && heldAtOnce.value);

const anyHeld = computed(() => sessions.value.some((s) => lectureHeld(s)));

const canCreate = computed(
  () =>
    published.value &&
    status.value === "ready" &&
    !busy.value &&
    title.value.trim() !== "" &&
    /^\d{4}-\d{2}-\d{2}$/.test(heldOn.value)
);

async function create() {
  if (!canCreate.value) return;
  const row = await api.create({
    deckId: props.deck.id,
    title: title.value.trim(),
    heldOn: heldOn.value,
  });
  if (row) copiedId.value = null;
}

async function copy(session, event) {
  const url = lectureUrl(session.share_token);
  try {
    await navigator.clipboard.writeText(url);
    copiedId.value = session.id;
    emit("copy", url);
  } catch {
    event?.currentTarget?.closest("li")?.querySelector("input")?.select();
    emit("copy-failed", url);
  }
}

async function confirmDelete() {
  const id = deleting.value?.id;
  if (id) await api.remove(id);
  deleting.value = null;
}

const elementOf = (r) => r.value?.$el ?? r.value;
useDialogFocus(
  () => props.open,
  () => (published.value ? titleInput.value : elementOf(doneButton))
);
</script>

<template>
  <BaseModal
    :model-value="open"
    title="Lectures"
    size="lg"
    :close-on-escape="!deleting"
    @update:model-value="(v) => !v && emit('close')"
    @close="emit('close')"
  >
    <div class="lec">
      <p class="lec__intro">
        A lecture is a dated link to this deck's published slides. Students open
        it, take notes on each slide, and find those notes in the chapter
        afterwards. From the day of its first lecture the deck is locked, so a
        lecture always shows what was taught: to change the slides after that,
        duplicate the deck and give the next lectures from the copy.
      </p>
      <p v-if="taughtOn" class="lec__note" data-testid="lec-locked">
        Taught on {{ formatLectureDate(taughtOn) }}: this deck is locked. It can
        still take more lectures.
      </p>

      <p v-if="status === 'missing-table'" class="lec__note" role="alert">
        {{ error }}
      </p>

      <form
        v-else
        class="lec__form"
        :class="{ 'is-off': !published }"
        @submit.prevent="create"
      >
        <!-- Button is always type="button": the click and Enter in the title
             create the lecture; the form is here for its semantics. -->
        <div class="deck-ed-field lec__title">
          <label class="deck-ed-label" for="lec-title">Lecture title</label>
          <input
            id="lec-title"
            ref="titleInput"
            v-model="title"
            class="deck-ed-input"
            type="text"
            maxlength="200"
            :disabled="!published"
            @keydown.enter.prevent="create"
          />
        </div>
        <div class="deck-ed-field">
          <label class="deck-ed-label" for="lec-date">Date</label>
          <input
            id="lec-date"
            v-model="heldOn"
            class="deck-ed-input"
            type="date"
            :disabled="!published"
          />
        </div>
        <Button
          variant="solid"
          size="sm"
          :disabled="!canCreate"
          data-testid="lec-create"
          @click="create"
          >Create lecture link</Button
        >
        <p v-if="!published" class="deck-ed-desc lec__hint">
          Publish the deck first: a lecture shows the published slides.
        </p>
        <p v-else-if="unpublishedChanges" class="deck-ed-desc lec__hint">
          This deck has unpublished changes. A lecture shows the published
          version; publish first to include them.
        </p>
        <p
          v-if="published && locksDeck"
          class="deck-ed-desc lec__hint"
          data-testid="lec-locks"
        >
          This date is today or earlier, so creating the lecture locks the deck:
          its slides can't be edited, published or deleted after that, and the
          lecture itself can't be deleted or moved.
        </p>
        <p
          v-else-if="published && heldAtOnce"
          class="deck-ed-desc lec__hint"
          data-testid="lec-permanent"
        >
          This date is today or earlier: once created, the lecture can't be
          deleted or moved.
        </p>
      </form>

      <p
        v-if="error && status !== 'missing-table'"
        class="lec__note"
        role="alert"
      >
        {{ error }}
      </p>

      <section
        v-if="status !== 'missing-table'"
        class="lec__list"
        aria-label="Lectures of this deck"
      >
        <h4 class="deck-ed-heading">Lectures of this deck</h4>
        <p v-if="status === 'loading'" class="deck-ed-desc" role="status">
          Loading…
        </p>
        <p
          v-else-if="status === 'ready' && !sessions.length"
          class="deck-ed-desc"
        >
          None yet. Give the lecture a title and a date above.
        </p>
        <ul v-else class="lec__sessions">
          <li
            v-for="s in sessions"
            :key="s.id"
            class="lec__session"
            :data-held="lectureHeld(s) ? '' : undefined"
          >
            <div class="lec__session-head">
              <span class="lec__session-title">{{ s.title }}</span>
              <span class="lec__session-date">{{
                formatLectureDate(s.held_on)
              }}</span>
            </div>
            <div class="lec__link">
              <input
                class="deck-ed-input"
                type="text"
                readonly
                :value="lectureUrl(s.share_token)"
                :aria-label="`Link for ${s.title}, ${formatLectureDate(s.held_on)}`"
                @focus="$event.target.select()"
              />
              <Button variant="outline" size="sm" @click="copy(s, $event)">{{
                copiedId === s.id ? "Copied" : "Copy"
              }}</Button>
              <a
                class="deck-ed-link lec__open"
                :href="lectureUrl(s.share_token)"
                target="_blank"
                rel="noopener"
                >Open</a
              >
              <Button
                v-if="!lectureHeld(s)"
                variant="ghost"
                size="sm"
                :disabled="busy"
                :aria-label="`Delete ${s.title}, ${formatLectureDate(s.held_on)}`"
                @click="deleting = s"
                >Delete</Button
              >
            </div>
          </li>
        </ul>
        <p v-if="anyHeld" class="deck-ed-desc lec__held" data-testid="lec-held">
          {{ HELD_LECTURE_MESSAGE }}
        </p>
      </section>
    </div>

    <template #footer>
      <Button ref="doneButton" size="sm" @click="emit('close')">Done</Button>
    </template>
  </BaseModal>

  <ConfirmDialog
    :model-value="!!deleting"
    title="Delete this lecture?"
    confirm-label="Delete lecture"
    variant="danger"
    :loading="busy"
    @confirm="confirmDelete"
    @cancel="deleting = null"
  >
    The link stops working, and any notes students have already taken on
    {{ deleting?.title }} ({{ formatLectureDate(deleting?.held_on) }}) are
    deleted with it, in the chapter too. This can't be undone.
  </ConfirmDialog>
</template>

<style scoped>
.lec {
  display: flex;
  flex-direction: column;
  gap: 20px;
}
.lec__intro {
  margin: 0;
  font-family: var(--font-ui);
  font-size: var(--ui-size-14);
  line-height: 1.5;
  color: rgb(var(--color-ink));
}
.lec__form {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  align-items: end;
  gap: 12px;
}
.lec__hint {
  grid-column: 1 / -1;
  margin: 0;
}
.lec__form.is-off .deck-ed-input {
  background: rgb(var(--color-bg));
  color: rgb(var(--color-mute));
}
.lec__note {
  margin: 0;
  padding: 8px 10px;
  border-left: 3px solid rgb(var(--color-accent));
  background: rgb(var(--color-accent) / 0.06);
  font-family: var(--font-ui);
  font-size: var(--ui-size-13);
  color: rgb(var(--color-ink));
}
.lec__list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-top: 16px;
  border-top: 1px solid rgb(var(--color-line));
}
.lec__sessions {
  display: flex;
  flex-direction: column;
  gap: 16px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.lec__session {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.lec__session-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 12px;
  font-family: var(--font-ui);
}
.lec__session-title {
  font-size: var(--ui-size-15);
  color: rgb(var(--color-ink));
}
.lec__session-date {
  font-family: var(--font-mono);
  font-size: var(--ui-size-12);
  color: rgb(var(--color-mute));
}
.lec__link {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.lec__link .deck-ed-input {
  flex: 1 1 240px;
  width: auto;
}
.lec__open {
  font-size: var(--ui-size-13);
}
.lec__held {
  margin: 0;
}

@media (max-width: 639px) {
  .lec__form {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
