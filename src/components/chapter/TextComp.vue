<script setup>
import {
  computed,
  watch,
  inject,
  onMounted,
  onBeforeUnmount,
  ref,
  provide,
  defineAsyncComponent,
} from "vue";
import { useRoute } from "vue-router";
import { gsap } from "gsap";
import ScrollTrigger from "gsap/ScrollTrigger";
import { STAGE_LAYER_ID } from "@/helper/stageLayer";
import { toSlug, addH, removeH } from "@/helper/general";
import { READER_WIDE_QUERY } from "@/helper/readerLayout";
import { markersEnabled } from "@/helper/debugFlags";
import { sectionLabelMap } from "@/composables/useChapterOutline";
import { authorCardsForModule } from "@/helper/chapterAuthors";
import { creditsForModule } from "@/helper/chapterCredits";

import { useText, useGeneral } from "@/stores";
import { useAuth } from "@/composables/useAuth";
import { saveInlineEdit, undoInlineEdit } from "@/editor/inlineSave";
import { askToConfirm } from "@/composables/useConfirm";
import { figureBinding, matchFigure } from "@/editor/saveConditions";
import { blocksToPlainText } from "@/editor/plainText";
import {
  transformParagraph,
  figureFor,
} from "@/composables/chapterTransform.mjs";

import Section from "./text/SectionComp.vue";
import IllustrationInline from "@/components/chapter/Illus/IllustrationInline.vue";
import { useInlineFigureFor } from "@/composables/useInlineFigures";
import Points from "@/components/UI/PointsComp.vue";
import HoverImg from "@/components/chapter/text/HoverImg.vue";
import ReadingRail from "@/components/chapter/ReadingRail.vue";
import FurtherReading from "./text/FurtherReading.vue";
import ChapterReferences from "./text/ChapterReferences.vue";
import ChapterAuthors from "./text/ChapterAuthors.vue";
import ChapterFunding from "./text/ChapterFunding.vue";
import ChapterAcknowledgements from "./text/ChapterAcknowledgements.vue";
import { chapterBackReferences } from "@/helper/chapterReferences";
// The editor (TipTap, ~400 KB) loads only when a creator edits: readers
// never render it (OPENBRAIN-166).
const EditableBlock = defineAsyncComponent(
  () => import("./text/EditableBlock.vue")
);

import FootNotes from "./text/FootNotes.vue";

import Perlin from "@/helper/perlin.ts";
import MediaPicker from "@/components/chapterEditor/MediaPicker.vue";

// Seed value is optional, default is 0.
const seed = Math.random();
const noise = new Perlin(seed);

gsap.registerPlugin(ScrollTrigger);

const route = useRoute();
// Scroll-trigger markers render only with ?markers=1 (OPENBRAIN-31).
const showMarkers = markersEnabled();
const store = useGeneral();
const textStore = useText();

// Get auth state
const { isCreator, session } = useAuth();

const triggers = ref(null);
// The references' wrapper in the back matter: a section's trigger too, so
// the top bar names it while it is being read.
const backTrigger = ref(null);
const ownedScrollTriggers = [];
const markerListeners = [];
let waitInterval = null;
let triggerSetupTimeout = null;

// The module row (authors, slug) — every chapter is a Supabase chapter now;
// the old `isChapter1` route check is gone (OPENBRAIN-33).
const props = defineProps({
  module: { type: Object, default: null },
});
// A paragraph's figure changed: ChapterView remounts the figure pane so it
// wires a scroll trigger for a paragraph that had none.
const emit = defineEmits(["figure-changed"]);
const authors = computed(() => authorCardsForModule(props.module));
const credits = computed(() => creditsForModule(props.module));

// An intro paragraph with a figure of its own gets the scroll trigger the
// pinned pane listens for, `triggerAnimation` + the figure's name, exactly
// as SectionComp gives one to a section's paragraphs (OPENBRAIN-131), with
// the figure's authored hold (data-figure-hold, historyFigureTiming). Without
// a figure the wrapper is a bare span, as there.
const paragraphTrigger = (paragraph) => {
  const name = paragraph?.animation?.name;
  return name
    ? {
        id: `triggerAnimation${name}`,
        class: "animationTrigger block noHighlight",
        "data-figure-hold": paragraph.animation.hold,
        "data-figure-room": paragraph.animation.room,
      }
    : // Reading room below a paragraph without a figure (OPENBRAIN-78).
      paragraph?.room
      ? { "data-figure-room": paragraph.room }
      : {};
};
// Below 1024px there is no pane: the figure is drawn in the text, at its
// first paragraph (useInlineFigures).
const inlineFigureFor = useInlineFigureFor();

// Use computed property for reactivity - this will update when store changes
const source = computed(() => {
  return textStore.text;
});

/*
 * Section badge labels. Main sections count 1, 2, 3 … ; breakout boxes
 * (sections the transform marked kind: "box", i.e. slugged box-*) letter
 * A, B, C … so the History chapter reads as five sections plus asides rather
 * than fourteen numbered chapters. Keyed by section id (falls back to title
 * for fixture data without ids).
 */
// One source for section numbering/lettering, shared with the opener's TOC
// (useChapterOutline, OPENBRAIN-32) so the prose and the contents agree.
const sectionLabels = computed(() => sectionLabelMap(source.value?.sections));

// The chapter's references, full width in the back matter below the text
// (OPENBRAIN-179): its References section, enriched by references-table rows.
// While a creator edits, a References section stays in the text column,
// where its own text is edited (SectionComp).
const refsCtx = inject("references", null);
const backReferences = computed(() => {
  const back = chapterBackReferences(
    source.value,
    refsCtx?.references?.value || []
  );
  return back && !(back.section && canEdit.value) ? back : null;
});

// Boxes anchored to a paragraph render inside their section, right after it
// (OPENBRAIN-70 A4); the references go to the back matter; the rest render
// in order.
const topSections = computed(() =>
  (source.value?.sections || []).filter(
    (s) => !s.anchored && s !== backReferences.value?.section
  )
);
const anchoredBoxes = computed(() => {
  const map = new Map();
  for (const s of source.value?.sections || []) {
    if (!s.anchored) continue;
    if (!map.has(s.anchorParagraphId)) map.set(s.anchorParagraphId, []);
    map.get(s.anchorParagraphId).push(s);
  }
  return map;
});
provide(
  "boxesAfter",
  (paragraphId) => anchoredBoxes.value.get(paragraphId) || []
);
provide("sectionLabels", sectionLabels);
// The module's slug, for data keyed by chapter: a breakout box picks its
// treatment (helper/breakoutTreatment.js, OPENBRAIN-153) by chapter then
// box slug, since box slugs are only unique within a module.
provide(
  "chapterSlug",
  computed(() => props.module?.slug || null)
);

// ---- Edit mode (OPENBRAIN-58, 64) ----
// Off until a creator switches it on (or opens ?edit=1), so reading a
// chapter can't change it.
const editMode = ref(route.query.edit === "1");
const canEdit = computed(() => isCreator.value && editMode.value);
const lastSavedAt = ref(null);
const readerEdits = inject("readerEdits", null);
const dirtyCount = readerEdits?.count ?? ref(0);
const saving = readerEdits?.saving ?? ref(false);
async function finishEditing() {
  if (saving.value) return;
  if (!readerEdits || (await readerEdits.canLeave())) editMode.value = false;
}
const editUndo = ref([]); // [{ label, run }]
const editNote = ref(null);
let editNoteTimer = null;
function note(message, error = false, compact = false) {
  clearTimeout(editNoteTimer);
  editNote.value = { message, error, compact };
  editNoteTimer = setTimeout(() => (editNote.value = null), 6000);
}
watch(
  () => props.module?.id,
  () => {
    clearTimeout(editNoteTimer);
    editNote.value = null;
    lastSavedAt.value = null;
    editUndo.value = [];
    figureTarget.value = null;
  }
);
const savedLabel = computed(() =>
  saving.value
    ? "Saving…"
    : lastSavedAt.value
      ? `Saved ${lastSavedAt.value.toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        })}`
      : "Click a paragraph to edit"
);
const blockPageHref = computed(() =>
  props.module?.slug ? `/dashboard/chapters/${props.module.slug}` : null
);

// Walk the transformed chapter (intro, sections, subsections, sub-sub…) and
// visit every object that has an id; used for the lock map and local updates.
function eachNode(node, visit) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    node.forEach((n) => eachNode(n, visit));
    return;
  }
  if (node.id) visit(node);
  for (const key of [
    "intro",
    "sections",
    "paragraphs",
    "subSection",
    "subSubSection",
  ]) {
    if (node[key]) eachNode(node[key], visit);
  }
}

// paragraph id → its stored blocks (chapterTransform keeps them on every
// paragraph and subsection header), so EditableBlock edits them losslessly.
const blocksMap = computed(() => {
  const map = new Map();
  eachNode(source.value, (n) => {
    if (Array.isArray(n.blocks)) map.set(n.id, n.blocks);
  });
  return map;
});
provide("blocksFor", (id) => blocksMap.value.get(id) || null);

const stripTags = (html) => html.replace(/<[^>]*>/g, "");

async function rest(path, init = {}) {
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
  const supabaseKey =
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    import.meta.env.VITE_SUPABASE_ANON_KEY;
  const accessToken = session.value?.access_token;
  if (!accessToken)
    throw new Error("Your session has expired. Sign in again to save.");
  const res = await fetch(`${supabaseUrl}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: supabaseKey,
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      ...(init.method && init.method !== "GET"
        ? { Prefer: "return=representation" }
        : {}),
    },
  });
  if (!res.ok)
    throw new Error(`Couldn't save (error ${res.status}). Try again.`);
  return res.json();
}

// The one save path for inline edits: children call it through inject and
// no longer re-emit (which PATCHed the same row two or three times). The
// checks and the merge live in src/editor/inlineSave.js.
const saveContent = async (edit) => {
  if (saving.value)
    throw new Error(
      "Wait for the other change to finish saving and try again."
    );
  saving.value = true;
  try {
    const result = await saveInlineEdit(rest, edit);
    if (edit.blocks) {
      const savedBlocks = result.content?.blocks ?? edit.blocks;
      updateLocalBlocks(edit.paragraphId, savedBlocks, edit.type);
      const before = result?.previous;
      if (before)
        editUndo.value = [
          ...editUndo.value.slice(-19),
          {
            label: "Edit",
            // Only the blocks go back: a hold set meanwhile is kept.
            run: async () => {
              await undoInlineEdit(rest, edit.paragraphId, before, savedBlocks);
              updateLocalBlocks(
                edit.paragraphId,
                before.content?.blocks || [],
                edit.type
              );
            },
          },
        ];
    } else {
      updateLocalContent(
        edit.paragraphId,
        result?.title ?? edit.content,
        edit.type
      );
      if (result?.previousTitle != null) {
        editUndo.value = [
          ...editUndo.value.slice(-19),
          {
            label: "Rename section",
            run: async () => {
              const reverted = await saveInlineEdit(rest, {
                paragraphId: edit.paragraphId,
                type: edit.type,
                content: result.previousTitle,
                originalTitle: result.title,
              });
              updateLocalContent(edit.paragraphId, reverted.title, edit.type);
            },
          },
        ];
      }
    }
    lastSavedAt.value = new Date();
    note("Saved", false, true);
  } finally {
    saving.value = false;
  }
};

async function undoLastEdit() {
  if (saving.value || dirtyCount.value) return;
  const last = editUndo.value[editUndo.value.length - 1];
  if (!last) return;
  saving.value = true;
  try {
    await last.run();
    editUndo.value = editUndo.value.slice(0, -1);
    lastSavedAt.value = new Date();
    note("Undone", false, true);
  } catch (err) {
    note(`Couldn't undo: ${err.message}`, true);
  } finally {
    saving.value = false;
  }
}

// After a blocks save: re-render that paragraph from its new blocks.
function updateLocalBlocks(id, blocks, type) {
  if (!source.value) return;
  eachNode(source.value, (n) => {
    if (n.id !== id) return;
    n.blocks = blocks;
    if (type === "subsection-title" && "title" in n)
      n.title = blocksToPlainText(blocks);
    else {
      // The final image belongs to InlineImages. Use the same split as
      // the initial load so a save/undo does not duplicate that image.
      const rendered = transformParagraph({ id, content: { blocks } });
      n.text = rendered.text;
      n.hasHeading = rendered.hasHeading;
      if (n.img || rendered.img) n.img = rendered.img;
    }
  });
}

// Update content in the local store so the edit shows without a reload
// (subsections are arrays, which the old lookup missed).
const updateLocalContent = (id, content, type) => {
  if (!source.value) return;
  if (type === "section-title" || type === "intro-title") {
    const plain = content;
    for (const section of source.value.sections || []) {
      if (section.id === id) section.title = plain;
    }
    // The intro keeps its own title in sectionTitle (title is the module
    // name for legacy consumers).
    for (const intro of source.value.intro || []) {
      if (intro.id === id) intro.sectionTitle = plain;
    }
    return;
  }
  eachNode(source.value, (n) => {
    if (n.id !== id) return;
    if (type === "subsection-title" && "title" in n)
      n.title = stripTags(content);
    else n.text = content;
  });
};

// ---- Change figure (OPENBRAIN-65) ----
// "Figure…" on a paragraph opens the media library (image, Lottie, video,
// YouTube; images since OPENBRAIN-70 B1); the pick is PATCHed onto the row
// and shown in place, with Undo.
const FIGURE_TYPES = ["image", "lottie", "video", "youtube", "widget"];
const figureMedia = ref([]);
const figureLoading = ref(false);
const chapterFigures = computed(() => {
  if (!figureTarget.value || !figureMedia.value.length) return null;
  const used = new Set();
  eachNode(source.value, (node) => {
    if (node.animation?.id) used.add(node.animation.id);
  });
  return figureMedia.value
    .filter((m) => used.has(m.animation_key))
    .map((m) => m.id);
});
const figureTarget = ref(null); // paragraph node being changed
const figureCurrentId = computed(() => {
  const key = figureTarget.value?.animation?.id;
  return (
    (key && figureMedia.value.find((m) => m.animation_key === key)?.id) || null
  );
});

async function openFigurePicker(paragraphId) {
  if (saving.value || !canEdit.value) return;
  let node = null;
  eachNode(source.value, (n) => n.id === paragraphId && (node = n));
  if (!node) return;
  figureTarget.value = node;
  if (figureMedia.value.length || figureLoading.value) return;
  figureLoading.value = true;
  try {
    figureMedia.value = await rest(
      `animations?select=id,title,animation_key,media_type,image_file_url,youtube_id,config&media_type=in.(${FIGURE_TYPES.join(",")})&order=title.asc`
    );
  } catch (err) {
    figureTarget.value = null;
    note(`Couldn't load the media library: ${err.message}`, true);
  } finally {
    figureLoading.value = false;
  }
}

function showFigure(node, row, media) {
  if (media?.animation_key)
    node.animation = figureFor({
      ...row,
      animation_key: media.animation_key,
      animation_title: media.title,
    });
  else delete node.animation;
  emit("figure-changed");
}

async function patchFigure(id, patch, expected) {
  const rows = await rest(`paragraphs?id=eq.${id}${matchFigure(expected)}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
  if (!rows?.length)
    throw new Error(
      "The figure or your access changed. Reload to check the latest figure."
    );
  return rows[0];
}

async function setFigure(media) {
  const node = figureTarget.value;
  if (!node || saving.value || figureLoading.value) return;
  const previousId = figureCurrentId.value;
  if (media?.id && media.id === previousId) {
    figureTarget.value = null;
    return;
  }
  const label = media?.title || media?.animation_key;
  const live = props.module?.status === "published";
  const confirmed = await askToConfirm({
    title: media ? "Use this figure?" : "Remove this figure?",
    message: [
      media
        ? `Use “${label}” for this paragraph?`
        : "The figure will stay in the library.",
      live ? "Readers will see the change immediately." : "",
      dirtyCount.value ? "Your unsaved text will stay open." : "",
    ]
      .filter(Boolean)
      .join(" "),
    variant: media ? "info" : "warn",
    confirmLabel: media ? "Use figure" : "Remove figure",
    cancelLabel: "Back to library",
  });
  if (
    !confirmed ||
    figureTarget.value !== node ||
    !canEdit.value ||
    saving.value
  )
    return;
  figureTarget.value = null;
  saving.value = true;
  try {
    const [before] = await rest(
      `paragraphs?id=eq.${node.id}&select=animation_id,animation_trigger`
    );
    if (!before) throw new Error("That paragraph no longer exists.");
    if (
      (before.animation_id ?? null) !== previousId ||
      (node.animation?.id && !previousId)
    )
      throw new Error(
        "The figure changed elsewhere. Reload to check the latest figure."
      );
    const previousFigure = node.animation
      ? { animation_key: node.animation.id, title: node.animation.title }
      : null;
    const row = await patchFigure(
      node.id,
      {
        animation_id: media?.id || null,
        animation_trigger: media ? before.animation_trigger || "auto" : null,
      },
      before
    );
    showFigure(node, row, media);
    editUndo.value = [
      ...editUndo.value.slice(-19),
      {
        label: media ? "Change figure" : "Remove figure",
        run: async () =>
          showFigure(
            node,
            await patchFigure(
              node.id,
              figureBinding(before),
              figureBinding(row)
            ),
            previousFigure
          ),
      },
    ];
    lastSavedAt.value = new Date();
    note(
      media
        ? `Figure set to “${media.title || media.animation_key}”.`
        : "Figure removed."
    );
  } catch (err) {
    note(`Couldn't change the figure: ${err.message}`, true);
  } finally {
    saving.value = false;
  }
}

// Provide save handler to child components
provide("changeFigure", openFigurePicker);
provide("saveContent", saveContent);
provide("isCreator", canEdit);

const posAugeX = ref(0);
const posAugeY = ref(0);
let intervalRandom;

onMounted(() => {
  waitInterval = setInterval(() => {
    const _text = document.getElementById("text");
    if (_text) {
      clearInterval(waitInterval);
      waitInterval = null;
      const illuHighlights = document.getElementsByClassName("animationMarker");

      for (const highlight of illuHighlights) {
        // Words light the pane's figure. Below the two-column reader the
        // figure is elsewhere on the page and has its own chips, so the
        // word does nothing there (a tap fires mouseover too).
        const beside = () => window.matchMedia(READER_WIDE_QUERY).matches;
        const onMouseOver = (event) => beside() && addH(event);
        const onMouseLeave = (event) => beside() && removeH(event);
        highlight.addEventListener("mouseover", onMouseOver);
        highlight.addEventListener("mouseleave", onMouseLeave);
        markerListeners.push({ highlight, onMouseOver, onMouseLeave });
      }

      triggerSetupTimeout = setTimeout(() => {
        const sectionTriggers = [
          ...(Array.isArray(triggers.value)
            ? triggers.value
            : triggers.value
              ? [triggers.value]
              : []),
          ...(backTrigger.value ? [backTrigger.value] : []),
        ];

        for (const [index, trigger] of sectionTriggers.entries()) {
          ownedScrollTriggers.push(
            ScrollTrigger.create({
              id: `scrollTriggerText-${route.params.slug || "chapter"}-${index}`,
              trigger: trigger,
              start: "top top",
              end: "bottom top",
              srub: 0,
              markers: false,
              onToggle: (self) => {
                if (
                  self.trigger.id == "the-eye-and-retina-1" &&
                  !self.isActive &&
                  self.direction === -1
                ) {
                  store.currentSubChapter = null;
                }
                if (!self.isActive) return;
                store.currentSubChapter = self.trigger.id;
              },
              onUpdate: (self) => {
                store.progress = self.progress;
              },
            })
          );
        }
        // The reading line shows only while the text crosses mid-screen:
        // not over the dark opener, not past the end (OPENBRAIN-91).
        ownedScrollTriggers.push(
          ScrollTrigger.create({
            trigger: "#text",
            start: "top center",
            end: "bottom center",
            toggleClass: { targets: ".reading-line", className: "is-on" },
          })
        );
        ownedScrollTriggers.push(
          ScrollTrigger.create({
            id: `scrollTriggerAll-${route.params.slug || "chapter"}`,
            trigger: "#scroller",
            start: "-=" + (window.innerHeight / 3) * 2 + " +=0",
            end: "bottom top",
            srub: 0,
            markers: false,
            onUpdate: () => {
              // Opening the modal drawer changes scroll/layout state and can
              // update this trigger. The drawer owns dismissal on navigation,
              // backdrop and Escape; a layout update must not close it again.
              store.superScriptActive = false;
            },
          })
        );
      }, 10);
    }
  }, 10);
  let timer = 0;
  intervalRandom = setInterval(() => {
    timer = timer + 15;
    let speedX = 0.00006;
    let speedY = 0.00005;
    let x = noise.simplex2(timer * speedX, timer * speedX);
    let y = noise.simplex2(timer * speedY, timer * speedY);
    posAugeX.value = x * 20;
    posAugeY.value = y * 15;
  }, 15);
});

onBeforeUnmount(() => {
  clearTimeout(editNoteTimer);
  if (waitInterval !== null) clearInterval(waitInterval);
  if (triggerSetupTimeout !== null) clearTimeout(triggerSetupTimeout);
  clearInterval(intervalRandom);
  for (const trigger of ownedScrollTriggers.splice(0)) trigger.kill();
  for (const { highlight, onMouseOver, onMouseLeave } of markerListeners.splice(
    0
  )) {
    highlight.removeEventListener("mouseover", onMouseOver);
    highlight.removeEventListener("mouseleave", onMouseLeave);
  }
});
</script>

<template>
  <div
    id="container"
    class="absolute left-0 top-start z-40 w-full pointer-events-none font-sans"
  >
    <!-- Edit mode (OPENBRAIN-58, 64): off until a creator turns it on. -->
    <button
      v-if="isCreator && !editMode"
      type="button"
      class="edit-toggle"
      @click="editMode = true"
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
        <path
          d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"
        ></path>
        <path
          d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"
        ></path>
      </svg>
      Edit chapter
    </button>
    <div
      v-if="isCreator && editMode"
      class="edit-bar"
      role="region"
      aria-label="Editing"
    >
      <div class="edit-bar-info">
        <span class="edit-bar-title">
          <template v-if="editNote?.compact && !dirtyCount && !saving">
            <span class="edit-small">{{ editNote.message }}</span>
            <span class="edit-wide">Editing</span>
          </template>
          <template v-else>Editing</template>
          <span v-if="module?.title" class="edit-wide">
            · {{ module.title }}</span
          ></span
        >
        <span v-if="module?.status === 'published'" class="edit-live"
          >Saves go live<span class="edit-wide">
            · Undo until you leave</span
          ></span
        >
      </div>
      <span
        role="status"
        class="edit-bar-status"
        :class="{ 'is-saving': saving, 'is-dirty': dirtyCount }"
      >
        <template v-if="dirtyCount && !saving"
          >{{ dirtyCount }} unsaved<span class="edit-wide">{{
            dirtyCount === 1 ? " edit" : " edits"
          }}</span></template
        >
        <template v-else>{{ savedLabel }}</template>
      </span>
      <button
        v-if="editUndo.length"
        type="button"
        class="edit-bar-btn"
        :disabled="!!dirtyCount || saving"
        @click="undoLastEdit"
      >
        Undo
      </button>
      <a
        v-if="blockPageHref"
        :href="blockPageHref"
        class="edit-bar-btn"
        title="Add, move and delete blocks, images and widgets"
        target="_blank"
        rel="noopener"
        aria-label="Blocks and widgets (opens in a new tab)"
        >Blocks<span class="edit-wide">&nbsp;&amp; widgets</span> ↗</a
      >
      <button
        type="button"
        class="edit-bar-btn edit-bar-done"
        :disabled="saving"
        @click="finishEditing"
      >
        Done
      </button>
      <span
        v-if="editNote && !editNote.compact"
        class="edit-bar-note"
        :class="{ 'is-error': editNote.error }"
        role="status"
        >{{ editNote.message }}</span
      >
    </div>
    <MediaPicker
      v-if="canEdit"
      :open="!!figureTarget"
      :media="figureMedia"
      :loading="figureLoading"
      :chapter-ids="chapterFigures"
      :types="FIGURE_TYPES"
      :current-id="figureCurrentId"
      title="Choose this paragraph's figure"
      @pick="setFigure"
      @remove="setFigure(null)"
      @close="figureTarget = null"
    />

    <HoverImg />
    <!-- Viewport-centre trigger line: dev chrome behind ?markers=1 (OPENBRAIN-31) -->
    <div v-if="showMarkers" class="marker-center" />
    <!-- The figures' marks on the divider (OPENBRAIN-175), then the reading
         line on it, where figures switch (OPENBRAIN-91) -->
    <ReadingRail />
    <div class="reading-line" aria-hidden="true" />
    <!-- Full-bleed stage layer: inline widget stages teleport here at desktop
         widths because main#text clips its horizontal overflow (OPENBRAIN-37).
         Zero height; each stage is absolutely positioned at its slot's offset. -->
    <div :id="STAGE_LAYER_ID" class="reader-stage-layer" />
    <div id="scroller" class="pointer-events-none w-full">
      <main
        id="text"
        class="text pointer-events-auto w-full text-left pt-[calc(var(--reader-topbar-h)+1.25rem)] ml-text z-30 reader:border-l bg-white border-black tracking-wide duration-300 text-black"
      >
        <!-- intro -->
        <section
          v-for="section in source['intro']"
          :key="section.id"
          :id="section.id"
          class="reader-section overflow-y-visible prose-measure"
        >
          <!-- The 2023 eye on the divider. Not where the authors and funding
               open the chapter: it sat beside them, out of place (Stuart,
               18 Nov, OPENBRAIN-202). -->
          <div
            v-if="!(authors.length || credits.funding)"
            class="TN shadow-md border border-black bg-white rounded-full absolute -translate-x-[5.375rem] -translate-y-[0.5625rem] w-28 h-28 flex items-center justify-center"
          >
            <!--
              Runtime-computed rem for the moving dot. Constants are at the
              16px root base (post-62.5%-removal): 1.5625 = 2.5/1.6 and the
              /32 divisor = /20 × 1.6, so newRem × 16px == oldRem × 10px — the
              dot stays the exact same pixel size. This expression builds the
              rem via string concat, so the Phase-1 ÷1.6 codemod could not match
              it (no `Nrem` literal); it is rebased by hand. See
              docs/font-refactor/PLAN.md §Phase 2.
            -->
            <div
              :style="
                'transform: translate(' +
                posAugeX +
                'px, ' +
                posAugeY / 2 +
                'px);' +
                'height: ' +
                (1.5625 - Math.abs(posAugeX.toFixed(2)) / 32) +
                'rem; width: ' +
                (1.5625 - Math.abs(posAugeX.toFixed(2)) / 32) +
                'rem;'
              "
              class="bg-black h-14 w-14 rounded-full translate-x-2"
            />
          </div>

          <!-- Authors: chapter data (modules.authors / slug map), not a
               Retina-only block (OPENBRAIN-33). Each with a face and a link
               to their lab (OPENBRAIN-197). Under the contents and above
               "Introduction", with who funded the chapter under them
               (OPENBRAIN-200). -->
          <div
            v-if="authors.length || credits.funding"
            class="chapter-front-credits"
          >
            <ChapterAuthors v-if="authors.length" :authors="authors" />
            <ChapterFunding v-if="credits.funding" :funding="credits.funding" />
          </div>

          <!-- Intro title - editable for creators -->
          <EditableBlock
            v-if="canEdit"
            plain-title
            :content="section.sectionTitle ?? section.title"
            :paragraph-id="`intro-title-${section.id}`"
            :is-creator="canEdit"
            tag="h1"
            :class-name="
              store.imgActive
                ? 'opacity-0 z-40 text-black opacity-100 capitalize'
                : 'z-40 text-black opacity-100 capitalize'
            "
            @save="
              (edit) =>
                saveContent({
                  ...edit,
                  paragraphId: section.id,
                  type: 'intro-title',
                })
            "
          />
          <!-- The chapter title now lives in the opener (OPENBRAIN-32), so
               the intro prints its own section heading ("Introduction"). -->
          <h1
            v-else
            :id="`${section.id}-heading`"
            :class="store.imgActive ? 'opacity-0' : ''"
            class="z-40 text-black opacity-100 capitalize"
          >
            {{ section.sectionTitle || section.title }}
          </h1>

          <!-- Intro figures use the same paragraph placements as every section. -->
          <span class="block noHighlight">
            <template
              v-for="paragraph in section.paragraphs"
              :key="paragraph.id"
            >
              <span v-bind="paragraphTrigger(paragraph)">
                <!-- If paragraph contains a heading, render it without wrapping in <p> -->
                <template v-if="canEdit">
                  <EditableBlock
                    v-if="!paragraph.hasHeading"
                    :content="paragraph.text"
                    :paragraph-id="paragraph.id"
                    :is-creator="canEdit"
                    tag="p"
                    class-name="P text-black"
                    @save="(edit) => saveContent({ ...edit, type: 'intro' })"
                  />
                  <EditableBlock
                    v-else
                    :content="paragraph.text"
                    :paragraph-id="paragraph.id"
                    :is-creator="canEdit"
                    tag="div"
                    class-name=""
                    @save="(edit) => saveContent({ ...edit, type: 'intro' })"
                  />
                </template>
                <template v-else>
                  <div
                    v-if="paragraph.hasHeading"
                    :id="paragraph.id"
                    :data-paragraph-id="paragraph.id"
                    v-html="paragraph.text"
                  />
                  <div
                    v-else
                    :id="paragraph.id"
                    :data-paragraph-id="paragraph.id"
                    class="P text-black"
                    v-html="paragraph.text"
                  />
                </template>
                <IllustrationInline
                  v-if="inlineFigureFor(paragraph)"
                  :key="'inline' + paragraph.id"
                  :animation-id="inlineFigureFor(paragraph)"
                />
              </span>
            </template>
          </span>
        </section>

        <!-- text sections -->
        <div
          v-for="(section, index) in topSections"
          :id="toSlug(section.title)"
          :key="section.id || toSlug(section.title)"
          ref="triggers"
          class="trigger prose-measure"
        >
          <Section
            :section="section"
            :index="index"
            :label="sectionLabels[section.id || section.title]"
            :is-creator="canEdit"
          />
        </div>

        <!-- A chapter's explanatory footnotes stay with its text. -->
        <div
          v-if="source['footNotes']?.notes?.length"
          class="chapter-end-blocks"
        >
          <FootNotes :content="source['footNotes']" />
        </div>
      </main>

      <!-- Where the two-column reader ends (OPENBRAIN-179): the chapter's
           close and its back matter run the full width, over the figure
           pane, below the text column. [data-reader-end] is that boundary
           for anything that belongs to the two columns (the divider's
           marks stop at #text's bottom, which is this element's top). -->
      <div id="chapter-back" class="chapter-back" data-reader-end>
        <!-- The close: ChapterView fills this with EndOfChapterCallout.
             Inside TextComp so it sits in the document's flow, below the
             text (#container is positioned). -->
        <slot name="end-of-chapter" />
        <!-- Back matter, on paper: what to read first, then every source.
             Downloads is off until there are real files (its links were
             2023 placeholders). -->
        <div
          v-if="
            backReferences ||
            credits.acknowledgements.length ||
            source['furtherReading']?.paragraphs?.length
          "
          class="chapter-back__matter"
        >
          <FurtherReading
            v-if="source['furtherReading']?.paragraphs?.length"
            :content="source['furtherReading']"
          />
          <!-- Above the references (OPENBRAIN-200). -->
          <ChapterAcknowledgements
            v-if="credits.acknowledgements.length"
            :paragraphs="credits.acknowledgements"
          />
          <div
            v-if="backReferences"
            :id="toSlug(backReferences.title)"
            ref="backTrigger"
            class="trigger"
          >
            <ChapterReferences
              :references="backReferences.entries"
              :title="backReferences.title"
              :label="
                backReferences.section
                  ? sectionLabels[
                      backReferences.section.id || backReferences.section.title
                    ]
                  : ''
              "
              :section-id="backReferences.section?.id"
              :section-slug="backReferences.section?.slug"
            />
          </div>
          <!-- The page's last line: ChapterView's way on, below a list
               several screens long. -->
          <slot name="chapter-foot" />
        </div>
      </div>
      <Points />
    </div>
  </div>
</template>

<style scoped>
.edit-toggle {
  position: fixed;
  top: calc(var(--reader-topbar-h, 3rem) + 0.75rem);
  left: 50%;
  transform: translateX(-50%);
  z-index: 200;
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.5rem 1rem;
  border: 1px solid rgb(var(--color-line));
  border-radius: var(--radius-control);
  background: rgb(var(--color-paper));
  color: rgb(var(--color-ink));
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  box-shadow: 0 2px 10px rgb(0 0 0 / 0.1);
  cursor: pointer;
  pointer-events: auto;
}
.edit-bar {
  position: fixed;
  top: calc(var(--reader-topbar-h, 3rem) + 8px);
  left: 50%;
  transform: translateX(-50%);
  z-index: 200;
  display: flex;
  align-items: center;
  gap: 10px;
  width: max-content;
  max-width: calc(100vw - 28px);
  padding: 8px 10px 8px 16px;
  background: rgb(14 19 19);
  color: rgb(243 239 230);
  border: 1px solid rgb(255 255 255 / 0.16);
  font: 500 0.875rem/1.3 var(--font-ui);
  letter-spacing: 0;
  box-shadow: 0 6px 24px rgb(0 0 0 / 0.16);
  pointer-events: auto;
}
.edit-small {
  display: none;
}
.edit-bar-info {
  display: grid;
  gap: 2px;
  min-width: 0;
  margin-right: auto;
}
.edit-bar-title {
  white-space: nowrap;
  text-overflow: ellipsis;
  overflow: hidden;
  max-width: 30vw;
  font-weight: 600;
}
.edit-live {
  font-size: 0.75rem;
  color: rgb(103 233 205);
}
.edit-bar-status {
  font-size: 0.8125rem;
  margin-inline: 16px;
  white-space: nowrap;
  color: rgb(243 239 230 / 0.87);
}
.edit-bar-status.is-saving,
.edit-bar-status.is-dirty {
  color: rgb(255 201 108);
}
.edit-bar-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 38px;
  padding: 6px 12px;
  border: 1px solid rgb(243 239 230 / 0.3);
  background: none;
  color: inherit;
  font: inherit;
  white-space: nowrap;
  cursor: pointer;
  text-decoration: none;
}
.edit-bar-btn:hover:not(:disabled),
.edit-bar-btn:focus-visible {
  background: rgb(243 239 230/0.12);
}
.edit-bar-btn:focus-visible {
  outline: 2px solid rgb(var(--color-complete));
  outline-offset: 2px;
}
.edit-bar-btn:disabled {
  cursor: default;
  opacity: 0.5;
}
.edit-bar .edit-bar-done {
  background: rgb(243 239 230);
  color: rgb(14 19 19);
}
.edit-bar .edit-bar-done:hover:not(:disabled),
.edit-bar .edit-bar-done:focus-visible {
  background: rgb(var(--color-complete));
}
@media (max-width: 860px) {
  .edit-small {
    display: inline;
  }
  .edit-wide {
    display: none;
  }
  .edit-bar {
    gap: 6px;
    padding: 6px 8px;
    width: max-content;
    max-width: calc(100vw - 16px);
  }
  .edit-bar-status {
    margin-inline: 4px;
  }
}
@media (max-width: 620px) {
  .edit-bar {
    top: var(--reader-topbar-h, 3rem);
    min-height: 3.5rem;
    width: 100%;
    max-width: none;
    gap: 4px;
  }
  .edit-bar-title {
    font-size: 0.875rem;
  }
  .edit-bar-status:not(.is-dirty, .is-saving) {
    position: absolute;
    clip-path: inset(50%);
    width: 1px;
    height: 1px;
    overflow: hidden;
  }
  .edit-bar-status {
    font-size: 0.75rem;
  }
  .edit-bar-btn {
    padding: 6px 8px;
    min-height: 40px;
    font-size: 0.8125rem;
  }
  .edit-bar .edit-bar-btn:disabled:not(.edit-bar-done) {
    display: none;
  }
  .edit-live {
    white-space: nowrap;
    font-size: 0.75rem;
  }
}
@media (max-width: 360px) {
  .edit-bar-btn {
    padding-inline: 6px;
  }
  .edit-bar-status {
    margin: 0;
  }
}
.edit-bar-note {
  position: absolute;
  top: 100%;
  left: 0;
  right: 0;
  padding: 8px 12px;
  background: rgb(14 19 19);
  text-align: center;
  text-transform: none;
  letter-spacing: 0;
  font-family: var(--font-ui);
  font-size: var(--ui-size-13);
}
.edit-bar-note.is-error {
  color: rgb(255 201 108);
}
.edit-toggle:focus-visible {
  outline: 2px solid rgb(var(--color-accent));
  outline-offset: 2px;
}
.top-start {
  /* Start below the chapter opener (hero + title/TOC). ChapterOpener
     publishes its measured height as --opener-h (OPENBRAIN-32); the
     fallback is the old hero-only height. */
  top: var(--opener-h, 100vh);
}

.ml-text {
  /* Full-bleed blocks inside the prose column deliberately break out of it
     with -ml-20 / -translate-x-custom. Individually each is fine; collectively
     they extended the document ~145px and gave every chapter a horizontal
     scrollbar. Clip that overhang at the column instead of letting it grow the
     page.

     `clip`, not `hidden`: `hidden` would make this a scroll container and break
     `position: sticky` on the figure pane and the scroll-linked animations.
     See OPENBRAIN-4. */
  overflow-x: clip;
  width: 100%;
  margin-left: 0;
  padding-left: 0.9375rem;
  padding-right: 0.9375rem;
}

.chapter-end-blocks {
  width: 100%;
  margin-left: 0;
}

/* The full-width end of the chapter (OPENBRAIN-179). #scroller lets
   pointers through to the figure pane; this takes them back. It paints over
   the pane (the pane is fixed, this scrolls up across it) and stops above
   the timeline dock. */
.chapter-back {
  position: relative;
  z-index: 32;
  width: 100%;
  pointer-events: auto;
  background: rgb(var(--color-paper));
}
.chapter-back__matter {
  --back-gutter: clamp(1.25rem, 4.17vw, 3.75rem);
  padding: clamp(3rem, 6vw, 5.5rem) var(--back-gutter)
    calc(clamp(3rem, 5vw, 4.5rem) + var(--reader-timeline-h, 0px));
}
/* Authors and funding, between the contents and "Introduction"
   (OPENBRAIN-200): the space the authors had under the heading. */
.chapter-front-credits {
  margin-bottom: 3rem;
}
.chapter-back__matter > * {
  max-width: 82.5rem;
  margin-left: auto;
  margin-right: auto;
}

.reader-stage-layer {
  /* #container is `absolute` and as tall as the prose column, so stages
     positioned from this layer scroll with the text. Width is the real
     content width (helper/appWidth.js), never 100vw, so a stage can't grow
     the page. Above the fixed figure pane (reader:z-30) within #container's
     z-40 context. */
  position: absolute;
  top: 0;
  left: 0;
  width: var(--app-w, 100vw);
  height: 0;
  overflow: visible;
  pointer-events: none;
  z-index: 45;
}

/* Tablets: the column is the page, white edge to edge, with the text
   centred at the reading measure. It was a fixed 700px card on the beige
   background (OPENBRAIN-95). */
@media (min-width: 768px) {
  .ml-text {
    --narrow-gutter: max(
      2.5rem,
      calc((100% - var(--reading-measure, 780px)) / 2)
    );
    padding-left: var(--narrow-gutter);
    padding-right: var(--narrow-gutter);
  }
}
@media (min-width: 1024px) {
  .ml-text {
    /* Prose column width + right-pinned offset both derive from the shared
       --reader-prose-w token (brand.css) so the figure pane and prose can't
       drift. OPENBRAIN-31: 50/50 — prose = 50vw (capped at 890px), the figure
       pane fills the rest. */
    width: var(--reader-prose-w);
    margin-left: calc(var(--app-w, 100vw) - var(--reader-prose-w));
    margin-right: 0;
    max-width: unset;
    padding-left: var(--reader-gutter-l);
    padding-right: var(--reader-gutter-r);
  }

  .chapter-end-blocks {
    width: calc(100% + var(--reader-gutter-l));
    margin-left: calc(-1 * var(--reader-gutter-l));
  }
}
</style>
