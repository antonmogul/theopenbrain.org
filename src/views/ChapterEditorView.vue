<script setup>
import { publicAsset } from "@/helper/publicAsset.mjs";
/*
 * Chapter block page — /dashboard/chapters/:slug (OPENBRAIN-60/61, plan
 * Phase 2).
 *
 * One roomy column per chapter: every paragraph row renders as the reader
 * shows it (BlockPreview: citations, figures, running widgets). Click a
 * block to edit it in place (ParagraphEditor, lossless schema); hover for
 * its toolbar (move, figure, image / widget settings, delete); the "+"
 * between blocks inserts text, a heading, a quote, a list, an image from
 * the library, or a widget. Every change saves straight to the chapter with
 * Undo; on a published chapter the first change asks once.
 *
 * A block is a labelled group, not a button (OPENBRAIN-71): its toolbar's
 * Edit button is the keyboard's way in (a click on the text still opens it),
 * each toolbar is one Tab stop with Left / Right inside it, and the focus
 * comes back to the block after an edit, a move or a delete.
 *
 * Text that is typed and not saved is never dropped silently
 * (OPENBRAIN-67): leaving an edited block, the page or the tab asks first,
 * and a block that changed somewhere else since the page loaded is not
 * saved over without the editor choosing.
 */
import {
  computed,
  inject,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from "vue";
import {
  matchedRouteKey,
  onBeforeRouteLeave,
  useRoute,
  useRouter,
} from "vue-router";
import {
  SaveConflict,
  blocksToPlainText,
  useChapterEditor,
} from "@/composables/useChapterEditor";
import BlockPreview from "@/components/chapterEditor/BlockPreview.vue";
import ParagraphEditor from "@/components/chapterEditor/ParagraphEditor.vue";
import InsertMenu from "@/components/chapterEditor/InsertMenu.vue";
import WidgetPicker from "@/components/chapterEditor/WidgetPicker.vue";
import BoxCardEditor from "@/components/chapterEditor/BoxCardEditor.vue";
import MediaPicker from "@/components/chapterEditor/MediaPicker.vue";
import ChapterDetails from "@/components/chapterEditor/ChapterDetails.vue";
import FigureSettings from "@/components/chapterEditor/FigureSettings.vue";
import FigureWidgetSettings from "@/components/chapterEditor/FigureWidgetSettings.vue";
import { figureWidgetFor } from "@/widgets/figures/registry";
import { useAnimations } from "@/composables/useAnimations";
import { parseYouTube, youTubeStart } from "@/editor/video.mjs";
import { placementsForChapter } from "@/widgets/placements";
import { coverForModule } from "@/helper/chapterCover";
import { imageUrl } from "@/editor/media.mjs";
import { isRawError, plainError } from "@/editor/plainError.mjs";
import { planPlacementConversion } from "@/editor/placementsToBlocks";
import {
  FIGURE_HOLD_OPTIONS,
  defaultFigureHold,
  figureHoldLabel,
  figureRecordOfMedia,
  holdableFigure,
  normalizeFigureHold,
} from "@/helper/historyFigureTiming";
import {
  BOX_TREATMENTS,
  BOX_TREATMENT_LABELS,
  boxTreatmentFor,
  normalizeBoxTreatment,
} from "@/helper/breakoutTreatment";
import { useDraftSelect } from "@/composables/useDraftSelect";
import { vRovingToolbar } from "@/helper/rovingToolbar";
import {
  StatusBadge,
  Button,
  ConfirmDialog,
  BaseModal,
  FormField,
  LoadingState,
  ErrorState,
} from "@/components/dashboard/shared";

const route = useRoute();
const router = useRouter();
const ed = useChapterEditor(route.params.slug);

const editingId = ref(null);
const editError = ref("");
const toast = ref(null);
let toastTimer = null;

const isPublished = computed(() => ed.module.value?.status === "published");
const readerHref = computed(() =>
  ed.module.value
    ? `/chapter/${ed.module.value.order_index}/${ed.module.value.slug}`
    : "#"
);
const savedLabel = computed(() => {
  if (ed.saving.value) return "Saving…";
  if (!ed.lastSavedAt.value) return "No changes yet";
  return `Saved ${ed.lastSavedAt.value.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  })}`;
});

function showToast(message, { undo = false, error = false } = {}) {
  clearTimeout(toastTimer);
  toast.value = { message, undo, error };
  toastTimer = setTimeout(() => (toast.value = null), undo ? 10000 : 6000);
}

// ---- keyboard focus (OPENBRAIN-71) ----
// Closing a block's editor, moving a block and deleting one all remove the
// element that had the focus. Put it back on the block's toolbar, so the
// keyboard goes on from where it was, not from the top of the chapter. Only
// when the focus was really lost: a dialog or a new editor that has taken it
// keeps it.
const root = ref(null);
// A focused arrow that has just been turned off (the block reached the end
// of its section) counts: browsers differ on whether it keeps the focus.
const focusLost = () => {
  const el = document.activeElement;
  return !el || el === document.body || !el.isConnected || !!el.disabled;
};
async function focusTool(scope, names) {
  await nextTick();
  if (!focusLost()) return;
  const toolbar = root.value?.querySelector(`${scope} [role="toolbar"]`);
  if (!toolbar) return;
  for (const name of names) {
    const tool = toolbar.querySelector(`[data-tool="${name}"]`);
    if (tool && !tool.disabled) return tool.focus();
  }
}
const focusBlockTool = (id, ...names) =>
  focusTool(`[data-block-id="${id}"]`, names);
const focusSectionTool = (id, ...names) =>
  focusTool(`[data-section-id="${id}"]`, names);

// ---- published chapters ask once before the first change ----
const confirmedLive = ref(false);
const pendingAction = ref(null);
function whenLive(action) {
  if (isPublished.value && !confirmedLive.value) pendingAction.value = action;
  else action();
}
function confirmLive() {
  confirmedLive.value = true;
  const action = pendingAction.value;
  pendingAction.value = null;
  action?.();
}

async function attempt(fn, done) {
  try {
    await fn();
    if (done) showToast(done, { undo: true });
    return true;
  } catch (err) {
    console.error("Chapter editor:", err);
    if (err instanceof SaveConflict) {
      // A settings form has no text of its own to protect: show the newer
      // block and let the editor make the small change again.
      ed.adoptStored(err.theirs);
      showToast(
        "This block was changed somewhere else, so that wasn't saved. It now shows the newer version: make your change again.",
        { error: true }
      );
      return false;
    }
    showToast(plainError(err), { error: true });
    return false;
  }
}

// ---- unsaved text (OPENBRAIN-67) ----
// `editDirty` follows the open block's editor, `detailsDirty` the title /
// subtitle / authors form. `pendingDiscard` is what the editor asked to do
// while a block had unsaved changes; it runs once they agree to lose them.
const editDirty = ref(false);
const detailsDirty = ref(false);
const pendingDiscard = ref(null);
watch(editingId, (id) => {
  editDirty.value = false;
  // A move that finds the chapter changed somewhere else re-reads the
  // section; the open block keeps the text it was opened with (OPENBRAIN-71).
  ed.holdText(id);
});
const hasUnsaved = computed(
  () => (!!editingId.value && editDirty.value) || detailsDirty.value
);
// Saved, cancelled or discarded: focus goes back to the block that was open.
watch(editingId, (now, before) => {
  if (before && !now) focusBlockTool(before, "edit");
});

function leaveEdit(next) {
  if (editingId.value && editDirty.value) pendingDiscard.value = next;
  else next();
}
function confirmDiscard() {
  const next = pendingDiscard.value;
  pendingDiscard.value = null;
  editDirty.value = false;
  editingId.value = null;
  next?.();
}
function cancelEdit() {
  leaveEdit(() => (editingId.value = null));
}

// Closing the tab or reloading: the browser's own "Leave site?" question.
function warnUnload(event) {
  if (!hasUnsaved.value) return;
  event.preventDefault();
  event.returnValue = "";
}
// Any link out of the editor (the back link, the browser's Back button). The
// guard needs the page to be a route: a story renders it without a router
// view.
let leaving = false;
if (inject(matchedRouteKey, null)?.value)
  onBeforeRouteLeave((to) => {
    if (leaving || !hasUnsaved.value) return true;
    pendingDiscard.value = () => {
      leaving = true;
      router.push(to.fullPath);
    };
    return false;
  });

// ---- editing a block ----
function startEdit(p) {
  if (editingId.value === p.id) return;
  leaveEdit(() =>
    whenLive(() => {
      pendingInsert.value = null;
      editError.value = "";
      editingId.value = p.id;
    })
  );
}

// A block whose text changed somewhere else after this page loaded it:
// { paragraph, blocks (mine), theirs (the stored row) }. Nothing is written
// until the editor picks a side.
const conflict = ref(null);
const plain = (blocks) => blocksToPlainText(blocks || []);

async function save(p, blocks, { overwrite = false } = {}) {
  editError.value = "";
  try {
    await ed.saveBlocks(p.id, blocks, "Edit", { overwrite });
    conflict.value = null;
    editingId.value = null;
    showToast("Saved.", { undo: true });
  } catch (err) {
    if (err instanceof SaveConflict) {
      conflict.value = { paragraph: p, blocks, theirs: err.theirs };
      return;
    }
    console.error("Chapter editor save failed:", err);
    conflict.value = null;
    editError.value = plainError(err);
  }
}
function saveMine() {
  const c = conflict.value;
  if (c) save(c.paragraph, c.blocks, { overwrite: true });
}
function useTheirs() {
  ed.adoptStored(conflict.value.theirs);
  conflict.value = null;
  editDirty.value = false;
  editingId.value = null;
  showToast("Showing the newer version. Your changes were not saved.");
}

// The page's own words when the chapter doesn't load, never the server's.
const loadError = computed(() =>
  isRawError({ message: ed.error.value })
    ? "We couldn't load this chapter. Check your connection and try again."
    : ed.error.value
);

// A form stays open, with what was typed, until its save has gone through.
const formBusy = ref(false);
async function submitForm(form, fn, done) {
  if (formBusy.value) return false;
  formBusy.value = true;
  try {
    const ok = await attempt(fn, done);
    if (ok) form.value = null;
    return ok;
  } finally {
    formBusy.value = false;
  }
}

// ---- inserting ----
// Text-like blocks open in the editor first and are only created on Save,
// so cancelling leaves nothing behind.
const pendingInsert = ref(null); // { sectionId, index, blocks }
const STARTERS = {
  text: [{ type: "text", content: "" }],
  heading: [{ type: "heading", level: 3, content: "" }],
  quote: [{ type: "blockquote", content: "" }],
  list: [{ type: "list", ordered: false, items: [""] }],
  // A subsection heading: its text is the title in the contents list.
  subsection: [{ type: "text", content: "" }],
};
const pickerFor = ref(null); // { kind: "image"|"widget"|"figure"|"widget-edit", ... }

// ---- hover pictures (OPENBRAIN-70 D1) ----
// { apply, remove, current, src, text, picking }
const hoverFor = ref(null);
function openHover({ apply, remove, current }) {
  hoverFor.value = {
    apply,
    remove,
    current,
    src: current?.src || "",
    text: current?.text || "",
    picking: !current?.src,
  };
}
function pickHover(m) {
  hoverFor.value = { ...hoverFor.value, src: m.image_file_url, picking: false };
}
function onUploadedHover({ media, caption }) {
  ed.media.value = [...ed.media.value, media];
  hoverFor.value = {
    ...hoverFor.value,
    src: media.image_file_url,
    text: hoverFor.value.text || caption || "",
    picking: false,
  };
}
function saveHover() {
  const h = hoverFor.value;
  if (!h?.src) return;
  h.apply(h.src, h.text.trim());
  hoverFor.value = null;
  showToast("Hover picture set. Save the block to keep it.");
}
function removeHover() {
  hoverFor.value?.remove();
  hoverFor.value = null;
}

// ---- videos (OPENBRAIN-70 D2) ----
const videoForm = ref(null); // { sectionId, index, url, title }
const videoId = computed(() =>
  videoForm.value ? parseYouTube(videoForm.value.url) : null
);
async function saveVideo() {
  const f = videoForm.value;
  const youtubeId = videoId.value; // read before the form (its source) closes
  if (!youtubeId) return;
  const start = youTubeStart(f.url);
  await submitForm(
    videoForm,
    () =>
      ed.insertParagraph(f.sectionId, f.index, [
        {
          type: "video",
          provider: "youtube",
          youtubeId,
          url: f.url.trim(),
          title: f.title.trim(),
          ...(start ? { start } : {}),
        },
      ]),
    "Video added."
  );
}

function onInsert(sectionId, index, type) {
  leaveEdit(() => insertNow(sectionId, index, type));
}
function insertNow(sectionId, index, type) {
  whenLive(() => {
    editingId.value = null;
    if (type === "video") {
      videoForm.value = { sectionId, index, url: "", title: "" };
      return;
    }
    if (STARTERS[type]) {
      pendingInsert.value = {
        sectionId,
        index,
        blocks: STARTERS[type],
        kind: type,
      };
    } else {
      pickerFor.value = { kind: type, sectionId, index };
    }
  });
}

async function savePendingInsert(blocks) {
  const { sectionId, index, kind } = pendingInsert.value;
  editError.value = "";
  try {
    if (kind === "subsection") {
      const { adopted } = await ed.insertSubsection(sectionId, index, blocks);
      pendingInsert.value = null;
      showToast(
        adopted
          ? `Subsection added, with the ${adopted === 1 ? "block" : `${adopted} blocks`} below it. Use ← Out to take one out.`
          : "Subsection added. Use → In on the blocks that belong to it.",
        { undo: true }
      );
      return;
    }
    await ed.insertParagraph(sectionId, index, blocks);
    pendingInsert.value = null;
    showToast("Block added.", { undo: true });
  } catch (err) {
    console.error("Chapter editor insert failed:", err);
    editError.value = plainError(err, "Couldn't add the block. Try again.");
  }
}

async function onPickImage(m) {
  const { sectionId, index } = pickerFor.value;
  pickerFor.value = null;
  await attempt(
    () =>
      ed.insertParagraph(sectionId, index, [
        {
          type: "image",
          src: m.image_file_url,
          alt: m.title || "",
          caption: m.title || "",
        },
      ]),
    "Image added. Hover it for Image settings to change the caption."
  );
}

// ---- chapter details (OPENBRAIN-70 C1, C2) ----
function saveDetails(patch) {
  whenLive(() => attempt(() => ed.setDetails(patch), "Chapter details saved."));
}

// ---- cover (OPENBRAIN-67) ----
const cover = computed(() => coverForModule(ed.module.value));
const coverIsDefault = computed(
  () => cover.value === coverForModule({ slug: ed.module.value?.slug })
);
const coverMediaId = computed(() => {
  const url = cover.value;
  return (
    (url &&
      ed.media.value.find(
        (m) => m.media_type === "image" && imageUrl(m.image_file_url) === url
      )?.id) ||
    null
  );
});
function chooseCover() {
  whenLive(() => (pickerFor.value = { kind: "cover" }));
}
async function applyCover(url, done) {
  pickerFor.value = null;
  await attempt(() => ed.setCover(url), done);
}
const onPickCover = (m) =>
  applyCover(imageUrl(m.image_file_url), `Cover set: ${m.title || "image"}.`);
function onUploadedCover({ media }) {
  ed.media.value = [...ed.media.value, media];
  applyCover(imageUrl(media.image_file_url), "Cover uploaded and set.");
}

async function onUploadedImage({ media, alt, caption }) {
  ed.media.value = [...ed.media.value, media];
  const { sectionId, index } = pickerFor.value;
  pickerFor.value = null;
  await attempt(
    () =>
      ed.insertParagraph(sectionId, index, [
        { type: "image", src: media.image_file_url, alt, caption },
      ]),
    "Image uploaded and added."
  );
}

// The picker stays open, with the title, text and credit that were typed,
// until the save has gone through (the rule for every form here).
async function onWidgetDone(block) {
  const target = pickerFor.value;
  if (target.kind === "panel-widget") {
    await submitForm(
      pickerFor,
      () => ed.setPanelWidget(target.paragraphId, block),
      `“${block.title || block.widgetId}” is now this paragraph's figure.`
    );
    return;
  }
  if (target.kind === "widget-edit") {
    const p = ed.paragraphs.value.find((x) => x.id === target.paragraphId);
    const blocks = (p.content?.blocks || []).map((b, i) =>
      i === target.blockIndex ? block : b
    );
    await submitForm(
      pickerFor,
      () => ed.saveBlocks(p.id, blocks, "Widget settings"),
      "Widget updated."
    );
  } else {
    await submitForm(
      pickerFor,
      () => ed.insertParagraph(target.sectionId, target.index, [block]),
      "Widget added."
    );
  }
}

// ---- block toolbar ----
const widgetIndex = (p) =>
  (p.content?.blocks || []).findIndex((b) => b.type === "widget");
const imageIndex = (p) =>
  (p.content?.blocks || []).findIndex((b) => b.type === "image");

function editWidget(p) {
  whenLive(() => {
    const i = widgetIndex(p);
    pickerFor.value = {
      kind: "widget-edit",
      paragraphId: p.id,
      blockIndex: i,
      initial: p.content.blocks[i],
    };
  });
}

function move(p, dir) {
  whenLive(async () => {
    await attempt(
      () => ed.moveParagraph(p.id, dir),
      dir < 0 ? "Moved up." : "Moved down."
    );
    // The same arrow again, or the other one at the end of the section.
    focusBlockTool(p.id, ...(dir < 0 ? ["up", "down"] : ["down", "up"]));
  });
}

// ---- subsections (OPENBRAIN-70) ----
function shift(p, dir) {
  whenLive(async () => {
    try {
      const moved = await ed.shiftLevel(p.id, dir);
      showToast(
        dir > 0
          ? "Moved into the subsection."
          : moved > 1
            ? `Moved out of the subsection, with the ${moved - 1 === 1 ? "block" : `${moved - 1} blocks`} after it.`
            : "Moved out of the subsection.",
        { undo: true }
      );
    } catch (err) {
      console.error("Chapter editor:", err);
      showToast(plainError(err), { error: true });
    }
  });
}
function ungroup(p) {
  whenLive(() =>
    attempt(
      () => ed.ungroupSubsection(p.id),
      "Subsection removed; its heading and blocks stay as ordinary text."
    )
  );
}

function chooseFigure(p) {
  whenLive(() => (pickerFor.value = { kind: "figure", paragraphId: p.id }));
}
async function onPickFigure(m) {
  const { paragraphId } = pickerFor.value;
  pickerFor.value = null;
  const p = ed.paragraphs.value.find((x) => x.id === paragraphId);
  await attempt(
    () => ed.setFigure(paragraphId, m.id, p?.animation_trigger || "auto"),
    `Figure set: ${m.title || m.animation_key}.`
  );
}
// A new upload from the figure picker becomes that paragraph's panel figure.
async function onUploadedFigure({ media }) {
  ed.media.value = [...ed.media.value, media];
  await onPickFigure(media);
}

// A YouTube link from the figure picker becomes that paragraph's figure.
async function onYouTubeFigure({ youtubeId, title }) {
  try {
    await onPickFigure(await ed.addYouTubeMedia(youtubeId, title));
  } catch (err) {
    console.error("Chapter editor:", err);
    showToast(plainError(err, "Couldn't add the video."), { error: true });
  }
}

// ---- figures: panel or text (OPENBRAIN-70 B2) ----
const isImageFigure = (p) =>
  ed.mediaById.value.get(p.animation_id)?.media_type === "image";
function figureIntoText(p) {
  whenLive(async () => {
    try {
      const { frames } = await ed.figureToText(p.id);
      showToast(
        frames > 1
          ? `Figure moved into the text, showing its first of ${frames} images.`
          : "Figure moved into the text.",
        { undo: true }
      );
    } catch (err) {
      console.error("Chapter editor:", err);
      showToast(plainError(err, "Couldn't move the figure."), { error: true });
    }
  });
}
function imageIntoPanel(p) {
  whenLive(async () => {
    try {
      const { host } = await ed.imageToPanel(p.id);
      showToast(
        `Image moved to the figure panel, beside “${excerpt(host).slice(0, 40)}…”.`,
        { undo: true }
      );
    } catch (err) {
      console.error("Chapter editor:", err);
      showToast(plainError(err, "Couldn't move the image."), { error: true });
    }
  });
}

// ---- widgets as panel figures (OPENBRAIN-70 B5) ----
function panelWidget(p) {
  whenLive(
    () => (pickerFor.value = { kind: "panel-widget", paragraphId: p.id })
  );
}

// ---- figure frames (OPENBRAIN-70 B3) ----
const figureSettingsFor = ref(null); // the figure's media row
function editFigure(p) {
  whenLive(
    () => (figureSettingsFor.value = ed.mediaById.value.get(p.animation_id))
  );
}
async function saveFigure(value) {
  const id = figureSettingsFor.value.id;
  const ok = await attempt(
    () => ed.setFigureFrames(id, value),
    value.images.length > 1
      ? `Figure saved: ${value.images.length} images.`
      : "Figure saved."
  );
  if (ok) figureSettingsFor.value = null;
}

// ---- figure widgets (OPENBRAIN-80) ----
const isWidgetFigure = (p) =>
  !!figureWidgetFor(ed.mediaById.value.get(p.animation_id)?.animation_key)
    ?.schema.fields.length;
const { clearCache: clearAnimationsCache } = useAnimations();
const widgetSettingsFor = ref(null); // the figure's media row
const widgetStates = ref([]);
function editWidgetFigure(p) {
  whenLive(async () => {
    const m = ed.mediaById.value.get(p.animation_id);
    try {
      widgetStates.value = await ed.loadFigureStates(m.id);
    } catch (err) {
      // Without the database's labels the form would start from defaults,
      // and a save would put those over steps nobody touched.
      console.error("[figure settings] states didn't load", err);
      showToast("Couldn't load this figure's steps. Try again.", {
        error: true,
      });
      return;
    }
    widgetSettingsFor.value = m;
  });
}
async function saveWidgetFigure(value) {
  const id = widgetSettingsFor.value.id;
  const ok = await attempt(
    () => ed.setFigureContent(id, value),
    "Figure saved."
  );
  if (!ok) return;
  widgetSettingsFor.value = null;
  // The reader keeps the animations it loaded; let it fetch the new content.
  clearAnimationsCache();
}

// ---- figure timing: how long a figure stays in the left pane (OPENBRAIN-131) ----
const figureRecord = (p) =>
  figureRecordOfMedia(ed.mediaById.value.get(p.animation_id));
// The reader's rule (figureEnd): by the figure, whatever the paragraph's
// trigger, so not for scroll-scrubbed, full-screen or transition figures.
// Not in a breakout box either: a box draws its figures in the box, never in
// the pane, so a hold would change nothing.
const canHold = (p, s) =>
  !!p.animation_id && !ed.isBox(s) && holdableFigure(figureRecord(p));
function holdValue(p) {
  const hold = normalizeFigureHold(p.content?.animationFlags?.hold);
  return hold === null ? "" : String(hold);
}
// The select's description and tooltip: what Automatic resolves to for this
// kind of figure (the figure card below says what applies), and where a hold
// always stops. Not drawn in the toolbar, which keeps to one row.
const holdHint = (p) =>
  `Automatic: ${figureHoldLabel(defaultFigureHold(figureRecord(p)))}. ` +
  "Wide screens only. Always stops at the next figure, a full-width band or the end of the section.";

// The select shows a draft while the author chooses and while it saves
// (useDraftSelect): arrow keys on a closed select fire `change` at every
// step, so a choice is saved once, after a pause, on Enter, or when the
// select loses focus. One save and one undo entry, and on a published
// chapter the confirmation opens only then, not at the first arrow key.
const SELECT_SAVE_MS = 800;
const paragraphById = (id) => ed.paragraphs.value.find((x) => x.id === id);
// A draft's save, through the published-chapter confirmation; the watcher
// below settles it if the question is cancelled or replaced.
function saveDraft(select, key, draft, write, done) {
  const run = async () => {
    run.ran = true;
    await attempt(() => write(draft), done);
    select.settle(key, draft);
  };
  run.draftOf = { select, key, draft };
  whenLive(run);
}
const holds = useDraftSelect({
  delay: SELECT_SAVE_MS,
  stored: (id) => {
    const p = paragraphById(id);
    return p ? holdValue(p) : "";
  },
  save: (id, draft) =>
    saveDraft(
      holds,
      id,
      draft,
      (d) => ed.setFigureHold(id, normalizeFigureHold(d)),
      "Figure timing saved."
    ),
});
const holdShown = (p) => holds.shown(p.id);
const chooseHold = (p, event) => holds.choose(p.id, event.target.value);
const saveHold = (p) => holds.flush(p.id);

// ---- breakout box colour (OPENBRAIN-157) ----
// Which panel a box renders in (helper/breakoutTreatment.js): the pick is
// stored in sections.box_treatment; Automatic leaves it to the chapter's
// map, else the pale card. The column arrives with
// 20261028000000_sections_box_treatment.sql; sections are fetched with
// select=*, so its key is on every row once that is pushed, and until then
// the select is offered disabled, saying why.
const sectionById = (id) => ed.sections.value.find((x) => x.id === id);
const hasBoxTreatment = (s) => "box_treatment" in s;
const BOX_TREATMENT_NOTE =
  "Needs a database update (sections.box_treatment, OPENBRAIN-157) before a colour can be saved.";
const treatmentValue = (s) => normalizeBoxTreatment(s?.box_treatment) || "";
const automaticTreatment = (s) =>
  BOX_TREATMENT_LABELS[
    boxTreatmentFor({ slug: s.slug }, ed.module.value?.slug)
  ];
const treatmentHint = (s) =>
  hasBoxTreatment(s)
    ? `Automatic: ${automaticTreatment(s)}, from this chapter's map or the pale card.`
    : BOX_TREATMENT_NOTE;
const colours = useDraftSelect({
  delay: SELECT_SAVE_MS,
  stored: (id) => treatmentValue(sectionById(id)),
  save: (id, draft) =>
    saveDraft(
      colours,
      id,
      draft,
      (d) => ed.setBoxTreatment(id, d || null),
      "Box colour saved."
    ),
});
const treatmentShown = (s) => colours.shown(s.id);
const chooseTreatment = (s, event) => colours.choose(s.id, event.target.value);
const saveTreatment = (s) => colours.flush(s.id);

// On a published chapter a draft's save waits for the confirmation.
// Cancelled (or replaced by another change's question), it never ran:
// nothing was saved, and the select goes back to what is stored.
watch(pendingAction, (now, before) => {
  if (before?.draftOf && !before.ran && now !== before) {
    const { select, key, draft } = before.draftOf;
    select.settle(key, draft);
  }
});
onBeforeUnmount(() => {
  holds.dispose();
  colours.dispose();
  window.removeEventListener("beforeunload", warnUnload);
});

async function onRemoveFigure() {
  const { paragraphId } = pickerFor.value;
  pickerFor.value = null;
  await attempt(() => ed.setFigure(paragraphId, null), "Figure removed.");
}

// Image settings: alt text (required for the reader) and caption.
const imageForm = ref(null); // { paragraphId, blockIndex, alt, caption }
function editImage(p) {
  whenLive(() => {
    const i = imageIndex(p);
    const b = p.content.blocks[i];
    imageForm.value = {
      paragraphId: p.id,
      blockIndex: i,
      alt: b.alt || "",
      caption: b.caption || "",
      wide: !!b.wide,
    };
  });
}
async function saveImage() {
  const f = imageForm.value;
  const p = ed.paragraphs.value.find((x) => x.id === f.paragraphId);
  const blocks = p.content.blocks.map((b, i) =>
    i === f.blockIndex
      ? {
          ...b,
          alt: f.alt.trim(),
          caption: f.caption.trim(),
          // Full width across the reader (OPENBRAIN-72); absent = column.
          wide: f.wide || undefined,
        }
      : b
  );
  await submitForm(
    imageForm,
    () => ed.saveBlocks(p.id, blocks, "Image settings"),
    "Image updated."
  );
}

const pendingDelete = ref(null);
function askDelete(p) {
  whenLive(() => (pendingDelete.value = p));
}
async function confirmDelete() {
  const p = pendingDelete.value;
  pendingDelete.value = null;
  if (editingId.value === p.id) editingId.value = null;
  const rows = rowsOf(p.section_id);
  const at = rows.findIndex((x) => x.id === p.id);
  const neighbour = rows[at + 1] || rows[at - 1];
  const gone = await attempt(() => ed.deleteParagraph(p.id), "Block deleted.");
  // The block after it (or before it) takes the focus; the block itself if
  // it could not be deleted.
  focusBlockTool(gone ? neighbour?.id : p.id, gone ? "edit" : "delete", "edit");
}

async function undo() {
  clearTimeout(toastTimer);
  toast.value = null;
  try {
    const label = await ed.undo();
    if (label) showToast(`Undid: ${label.toLowerCase()}.`);
  } catch (err) {
    console.error("Chapter editor undo failed:", err);
    showToast(
      `Couldn't undo that. ${plainError(err, "Check your connection and try again.")}`,
      { error: true }
    );
  }
}

function scrollToSection(id) {
  document
    .getElementById(`sec-${id}`)
    ?.scrollIntoView({ behavior: "smooth", block: "start" });
}

const rowsOf = (sectionId) => ed.paragraphsBySection.value.get(sectionId) || [];

// ---- sections (OPENBRAIN-62) ----
const renaming = ref(null); // { id, title }
function startRename(sec) {
  whenLive(() => (renaming.value = { id: sec.id, title: sec.title }));
}
async function saveRename() {
  const r = renaming.value;
  if (!r) return;
  const title = r.title.trim();
  const current = ed.sections.value.find((x) => x.id === r.id)?.title;
  if (!title || title === current) {
    renaming.value = null;
    return;
  }
  await submitForm(
    renaming,
    () => ed.renameSection(r.id, title),
    "Section renamed."
  );
}
function moveSec(sec, dir) {
  whenLive(async () => {
    await attempt(
      () => ed.moveSection(sec.id, dir),
      dir < 0 ? "Section moved up." : "Section moved down."
    );
    focusSectionTool(sec.id, ...(dir < 0 ? ["up", "down"] : ["down", "up"]));
  });
}
const newSection = ref(null); // { index, title }
function askAddSection(index) {
  whenLive(() => (newSection.value = { index, title: "", box: false }));
}
// ---- breakout boxes (OPENBRAIN-70 A3, A4) ----
const mainSections = computed(() =>
  ed.sections.value.filter((x) => !ed.isBox(x))
);
// A box can follow any top-level block of its section (not one inside a
// subsection: the reader nests those differently).
const anchorRows = (sectionId) =>
  rowsOf(sectionId).filter(
    (p) => !p.is_subsection_header && !(p.subsection_level > 0)
  );
function placeBox(box, parentId, anchorParagraphId) {
  whenLive(() =>
    attempt(
      () => ed.setBoxPlacement(box.id, { parentId, anchorParagraphId }),
      parentId
        ? `“${box.title}” placed under “${ed.sections.value.find((x) => x.id === parentId)?.title}”.`
        : `“${box.title}” moved back to the end of the chapter.`
    )
  );
}

async function saveNewSection() {
  if (!newSection.value) return;
  const { index, title, box } = newSection.value;
  if (!title.trim()) return;
  const created = await submitForm(
    newSection,
    () => ed.addSection(index, title.trim(), { box: !!box }),
    box ? "Breakout box added. Choose where it belongs." : "Section added."
  );
  if (created)
    setTimeout(() => scrollToSection(ed.sections.value[index]?.id), 50);
}
function deleteSec(sec) {
  whenLive(() => attempt(() => ed.deleteSection(sec.id), "Section deleted."));
}

// ---- widgets still placed in code (src/widgets/placements.js) ----
const placementPlan = computed(() => {
  if (!ed.module.value) return { ready: [], unresolved: [] };
  const existing = new Set(
    ed.paragraphs.value.flatMap((p) =>
      (p.content?.blocks || [])
        .filter((b) => b.type === "widget")
        .map((b) => b.widgetId)
    )
  );
  return planPlacementConversion({
    placements: placementsForChapter(ed.module.value.slug),
    sections: ed.sections.value,
    rowsBySection: ed.paragraphsBySection.value,
    existingWidgetIds: existing,
  });
});
const converting = ref(false);
function convertPlacements() {
  whenLive(async () => {
    converting.value = true;
    const n = placementPlan.value.ready.length;
    await attempt(
      () => ed.convertPlacements(placementPlan.value.ready),
      `${n} widget${n === 1 ? " is" : "s are"} now blocks you can move and edit.`
    );
    converting.value = false;
  });
}
// A short name for a block, for menus and labels. Blocks with no text (an
// image or a widget) are named by what they are.
function excerpt(p) {
  const text = p.content_text || "";
  if (text) return text.slice(0, 80) + (text.length > 80 ? "…" : "");
  const b = p.content?.blocks?.find((x) => x.type !== "text");
  if (b?.type === "image") return `Image: ${b.caption || b.alt || "untitled"}`;
  if (b?.type === "widget") return `Widget: ${b.title || b.widgetId}`;
  return "this block";
}

onMounted(async () => {
  window.addEventListener("beforeunload", warnUnload);
  await ed.load();
  if (ed.module.value)
    document.title = `Edit · ${ed.module.value.title} · The Open Brain`;
});
</script>

<template>
  <div ref="root" class="ce">
    <header class="ce-top">
      <router-link to="/dashboard?section=chapters" class="ce-back"
        >← Chapters</router-link
      >
      <div v-if="ed.module.value" class="ce-title">
        <span class="ce-eyebrow"
          >Chapter {{ ed.module.value.order_index }}</span
        >
        <h1>{{ ed.module.value.title }}</h1>
      </div>
      <StatusBadge
        v-if="ed.module.value"
        :status="ed.module.value.status || 'draft'"
      />
      <span class="ce-spacer" />
      <span class="ce-saved" :class="{ 'is-saving': ed.saving.value }">{{
        savedLabel
      }}</span>
      <Button
        v-if="ed.undoStack.value.length"
        variant="ghost"
        size="sm"
        @click="undo"
        >Undo</Button
      >
      <a :href="readerHref" target="_blank" rel="noopener" class="ce-link"
        >Preview in reader ↗</a
      >
    </header>

    <LoadingState v-if="ed.loading.value" message="Loading chapter…" />
    <ErrorState
      v-else-if="ed.error.value"
      :message="loadError"
      @retry="ed.load"
    />

    <div v-else-if="ed.module.value" class="ce-body">
      <nav class="ce-toc" aria-label="Sections">
        <p class="ce-toc-head">
          {{ ed.stats.value.sections }} sections ·
          {{ ed.stats.value.words.toLocaleString() }} words ·
          {{ ed.stats.value.minutes }} min
        </p>
        <button
          v-for="(s, i) in ed.sections.value"
          :key="s.id"
          type="button"
          class="ce-toc-item"
          @click="scrollToSection(s.id)"
        >
          <span class="ce-toc-n">{{ i + 1 }}</span>
          <span>{{ s.title }}</span>
        </button>
        <button
          type="button"
          class="ce-toc-item ce-toc-add"
          @click="askAddSection(ed.sections.value.length)"
        >
          <span class="ce-toc-n">+</span>
          <span>Add section</span>
        </button>
      </nav>

      <main class="ce-main">
        <div v-if="placementPlan.ready.length" class="ce-banner" role="note">
          <p>
            <strong
              >{{ placementPlan.ready.length }} widget{{
                placementPlan.ready.length === 1 ? " is" : "s are"
              }}
              placed by code</strong
            >
            ({{ placementPlan.ready.map((r) => r.block.title).join(", ") }}), so
            {{ placementPlan.ready.length === 1 ? "it" : "they" }} can't be
            moved or edited here yet.
          </p>
          <Button
            variant="solid"
            size="sm"
            :loading="converting"
            @click="convertPlacements"
            >Make editable</Button
          >
        </div>

        <ChapterDetails
          :module="ed.module.value"
          :saving="ed.saving.value"
          @save="saveDetails"
          @dirty="(d) => (detailsDirty = d)"
        />

        <section class="ce-cover" aria-label="Cover image">
          <img :src="publicAsset(cover)" alt="" class="ce-cover-img" />
          <div class="ce-cover-meta">
            <h2>Cover image</h2>
            <p>
              The full-screen image that opens the chapter{{
                coverIsDefault
                  ? ". This is the default; choose one to replace it."
                  : ", also shown on the chapter's card in the library."
              }}
            </p>
            <Button variant="outline" size="sm" @click="chooseCover"
              >Change cover</Button
            >
          </div>
        </section>

        <p v-if="isPublished" class="ce-live-note">
          This chapter is published: saved edits reach readers straight away.
          Undo keeps the last 20 changes while this page stays open. There is no
          saved draft or version to restore after leaving the page.
        </p>

        <section
          v-for="(s, i) in ed.sections.value"
          :id="`sec-${s.id}`"
          :key="s.id"
          :data-section-id="s.id"
          class="ce-section"
        >
          <header class="ce-section-head">
            <div class="ce-section-row">
              <span class="ce-section-n">{{
                ed.isBox(s) ? "Breakout box" : `Section ${i + 1}`
              }}</span>
              <span class="ce-spacer" />
              <div
                v-roving-toolbar
                class="ce-sec-tools"
                role="toolbar"
                :aria-label="`Section: ${s.title}`"
              >
                <button type="button" @click="startRename(s)">Rename</button>
                <button
                  type="button"
                  data-tool="up"
                  aria-label="Move section up"
                  :disabled="i === 0 || ed.saving.value"
                  @click="moveSec(s, -1)"
                >
                  ↑
                </button>
                <button
                  type="button"
                  data-tool="down"
                  aria-label="Move section down"
                  :disabled="
                    i === ed.sections.value.length - 1 || ed.saving.value
                  "
                  @click="moveSec(s, 1)"
                >
                  ↓
                </button>
                <button
                  v-if="!rowsOf(s.id).length"
                  type="button"
                  class="is-danger"
                  @click="deleteSec(s)"
                >
                  Delete
                </button>
              </div>
            </div>
            <form
              v-if="renaming?.id === s.id"
              class="ce-rename"
              @submit.prevent="saveRename"
            >
              <input
                :id="`rename-${s.id}`"
                v-model="renaming.title"
                type="text"
                aria-label="Section title"
                @keydown.esc="renaming = null"
                @vue:mounted="({ el }) => el.focus()"
              />
              <Button
                variant="solid"
                size="sm"
                :loading="formBusy"
                @click="saveRename"
                >Save</Button
              >
              <Button variant="ghost" size="sm" @click="renaming = null"
                >Cancel</Button
              >
            </form>
            <h2 v-else>{{ s.title }}</h2>
            <!-- Where a breakout box shows in the reader (OPENBRAIN-70 A3, A4) -->
            <div v-if="ed.isBox(s)" class="ce-box-place">
              <label>
                <span>Belongs to</span>
                <select
                  :value="s.parent_section_id || ''"
                  @change="placeBox(s, $event.target.value || null, null)"
                >
                  <option value="">End of the chapter (not placed)</option>
                  <option v-for="m in mainSections" :key="m.id" :value="m.id">
                    {{ m.title }}
                  </option>
                </select>
              </label>
              <label v-if="s.parent_section_id">
                <span>Shows after</span>
                <select
                  :value="s.anchor_paragraph_id || ''"
                  @change="
                    placeBox(
                      s,
                      s.parent_section_id,
                      $event.target.value || null
                    )
                  "
                >
                  <option value="">The end of that section</option>
                  <option
                    v-for="p in anchorRows(s.parent_section_id)"
                    :key="p.id"
                    :value="p.id"
                  >
                    {{ excerpt(p).slice(0, 70) }}
                  </option>
                </select>
              </label>
              <!-- The panel the box renders in (OPENBRAIN-157): the
                   creator's pick, else what the chapter's map or the pale
                   card gives. Saved once per choice, as the figure "Stays"
                   select is. -->
              <label class="ce-box-colour">
                <span>Colour</span>
                <select
                  :id="`ce-box-colour-${s.id}`"
                  :value="treatmentShown(s)"
                  :disabled="!hasBoxTreatment(s)"
                  :title="treatmentHint(s)"
                  @change="chooseTreatment(s, $event)"
                  @keydown.enter="saveTreatment(s)"
                  @blur="saveTreatment(s)"
                >
                  <option value="">
                    Automatic ({{ automaticTreatment(s) }})
                  </option>
                  <option v-for="t in BOX_TREATMENTS" :key="t" :value="t">
                    {{ BOX_TREATMENT_LABELS[t] }}
                  </option>
                </select>
                <small v-if="!hasBoxTreatment(s)" class="ce-box-colour-note">{{
                  BOX_TREATMENT_NOTE
                }}</small>
              </label>
              <BoxCardEditor
                :value="s.box_card"
                :title="s.title"
                :slug="ed.module.value?.slug || ''"
                :media="ed.media.value"
                :disabled="!('box_card' in s)"
                @change="
                  (card) =>
                    whenLive(() =>
                      attempt(
                        () => ed.setBoxCard(s.id, card),
                        'Title card saved.'
                      )
                    )
                "
                @uploaded="
                  (media) => (ed.media.value = [...ed.media.value, media])
                "
              />
            </div>
          </header>

          <template v-for="(p, pi) in rowsOf(s.id)" :key="p.id">
            <!-- A new block being written before paragraph pi -->
            <div
              v-if="
                pendingInsert &&
                pendingInsert.sectionId === s.id &&
                pendingInsert.index === pi
              "
              class="ce-block is-editing"
            >
              <ParagraphEditor
                hover-images
                @hover-image="openHover"
                :blocks="pendingInsert.blocks"
                :saving="ed.saving.value"
                :error="editError"
                @save="savePendingInsert"
                @cancel="pendingInsert = null"
              />
            </div>
            <InsertMenu
              v-else
              :label="`Add a block before: ${excerpt(p)}`"
              @choose="(t) => onInsert(s.id, pi, t)"
            />

            <!-- A block is a named group: its text, then its toolbar. It was
                 a "button" holding the toolbar's buttons and the text's own
                 links (OPENBRAIN-71). -->
            <div
              class="ce-block"
              role="group"
              :aria-label="`Block: ${excerpt(p)}`"
              :data-block-id="p.id"
              :class="{
                'is-editing': editingId === p.id,
                'is-sub':
                  (p.subsection_level || 0) > 0 && !p.is_subsection_header,
                'is-sub2': (p.subsection_level || 0) > 1,
                'is-subhead': p.is_subsection_header,
              }"
            >
              <template v-if="editingId === p.id">
                <ParagraphEditor
                  hover-images
                  @hover-image="openHover"
                  :blocks="p.content?.blocks || []"
                  :saving="ed.saving.value"
                  :error="editError"
                  @save="(blocks) => save(p, blocks)"
                  @dirty="(d) => (editDirty = d)"
                  @cancel="cancelEdit"
                />
                <p v-if="p.content?.explore" role="status">
                  Explore card copy cannot be edited here. It is kept unchanged
                  when you edit this paragraph.
                </p>
              </template>
              <template v-else>
                <!-- A click on the text opens it, for the mouse; the
                     toolbar's Edit button does the same for everyone. -->
                <div class="ce-block-view" @click="startEdit(p)">
                  <BlockPreview
                    :paragraph="p"
                    :media-by-id="ed.mediaById.value"
                    :in-pane="!ed.isBox(s)"
                  />
                </div>
                <div
                  v-roving-toolbar
                  class="ce-tools"
                  role="toolbar"
                  aria-label="Block tools"
                >
                  <button
                    type="button"
                    data-tool="edit"
                    title="Edit this block"
                    :aria-label="`Edit: ${excerpt(p)}`"
                    @click="startEdit(p)"
                  >
                    Edit
                  </button>
                  <!--
                    A move is conditional on the two rows' versions (one
                    database call; a park-then-assign until that function is
                    pushed), so a second one started mid-flight would hold
                    stale versions: the arrows wait for the save, as the
                    section ones do.
                  -->
                  <button
                    type="button"
                    data-tool="up"
                    title="Move up"
                    aria-label="Move up"
                    :disabled="pi === 0 || ed.saving.value"
                    @click="move(p, -1)"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    data-tool="down"
                    title="Move down"
                    aria-label="Move down"
                    :disabled="
                      pi === rowsOf(s.id).length - 1 || ed.saving.value
                    "
                    @click="move(p, 1)"
                  >
                    ↓
                  </button>
                  <button
                    v-if="p.is_subsection_header"
                    type="button"
                    title="Turn this subsection back into ordinary blocks"
                    @click="ungroup(p)"
                  >
                    Ungroup
                  </button>
                  <template v-else>
                    <button
                      v-if="ed.canIndent(p.id)"
                      type="button"
                      title="Move into the subsection above"
                      @click="shift(p, 1)"
                    >
                      → In
                    </button>
                    <button
                      v-if="(p.subsection_level || 0) > 0"
                      type="button"
                      title="Move out of the subsection"
                      @click="shift(p, -1)"
                    >
                      ← Out
                    </button>
                  </template>
                  <button type="button" @click="chooseFigure(p)">
                    {{ p.animation_id ? "Figure…" : "+ Figure" }}
                  </button>
                  <!-- How long the figure stays in the left pane
                       (OPENBRAIN-131). Where a hold always stops is its
                       description (the hidden hint below) and its tooltip,
                       so the toolbar keeps to one row over the text. -->
                  <span v-if="canHold(p, s)" class="ce-hold">
                    <label
                      :for="`ce-hold-${p.id}`"
                      title="How long this figure stays in the left panel after its paragraph. It belongs to this paragraph: another figure here keeps it."
                      >Stays</label
                    >
                    <select
                      :id="`ce-hold-${p.id}`"
                      :value="holdShown(p)"
                      :aria-describedby="`ce-hold-hint-${p.id}`"
                      :title="holdHint(p)"
                      @change="chooseHold(p, $event)"
                      @keydown.enter="saveHold(p)"
                      @blur="saveHold(p)"
                    >
                      <option value="">Automatic</option>
                      <option
                        v-for="o in FIGURE_HOLD_OPTIONS"
                        :key="o.value"
                        :value="String(o.value)"
                      >
                        {{ o.label }}
                      </option>
                    </select>
                    <span :id="`ce-hold-hint-${p.id}`" class="ce-hold-hint">{{
                      holdHint(p)
                    }}</span>
                  </span>
                  <button
                    type="button"
                    title="Show an interactive widget in the left panel beside this paragraph"
                    @click="panelWidget(p)"
                  >
                    Widget in panel
                  </button>
                  <button
                    v-if="p.animation_id && isImageFigure(p)"
                    type="button"
                    title="Title, caption and images of this figure"
                    @click="editFigure(p)"
                  >
                    Figure settings
                  </button>
                  <button
                    v-if="p.animation_id && isWidgetFigure(p)"
                    type="button"
                    title="Text, labels, picture and video of this interactive figure"
                    @click="editWidgetFigure(p)"
                  >
                    Figure settings
                  </button>
                  <button
                    v-if="p.animation_id && isImageFigure(p)"
                    type="button"
                    title="Show this figure as an image card in the text instead of the left panel"
                    @click="figureIntoText(p)"
                  >
                    Into text
                  </button>
                  <button
                    v-if="imageIndex(p) >= 0"
                    type="button"
                    title="Show this image in the left panel beside the paragraph before it"
                    @click="imageIntoPanel(p)"
                  >
                    To panel
                  </button>
                  <button
                    v-if="imageIndex(p) >= 0"
                    type="button"
                    @click="editImage(p)"
                  >
                    Image settings
                  </button>
                  <button
                    v-if="widgetIndex(p) >= 0"
                    type="button"
                    @click="editWidget(p)"
                  >
                    Widget settings
                  </button>
                  <button
                    type="button"
                    data-tool="delete"
                    class="is-danger"
                    @click="askDelete(p)"
                  >
                    Delete
                  </button>
                </div>
              </template>
            </div>
          </template>

          <!-- End of the section: a new block after the last paragraph -->
          <div
            v-if="
              pendingInsert &&
              pendingInsert.sectionId === s.id &&
              pendingInsert.index === rowsOf(s.id).length
            "
            class="ce-block is-editing"
          >
            <ParagraphEditor
              hover-images
              @hover-image="openHover"
              :blocks="pendingInsert.blocks"
              :saving="ed.saving.value"
              :error="editError"
              @save="savePendingInsert"
              @cancel="pendingInsert = null"
            />
          </div>
          <InsertMenu
            v-else
            :label="`Add a block at the end of ${s.title}`"
            @choose="(t) => onInsert(s.id, rowsOf(s.id).length, t)"
          />
          <p v-if="!rowsOf(s.id).length" class="ce-empty">
            No paragraphs in this section yet. Use + to add one.
          </p>
        </section>
        <form
          v-if="newSection"
          class="ce-rename ce-new-section"
          @submit.prevent="saveNewSection"
        >
          <input
            id="new-section-title"
            v-model="newSection.title"
            type="text"
            placeholder="New section title"
            aria-label="New section title"
            @keydown.esc="newSection = null"
            @vue:mounted="({ el }) => el.focus()"
          />
          <label class="ce-box-check">
            <input v-model="newSection.box" type="checkbox" />
            Breakout box
          </label>
          <Button
            variant="solid"
            size="sm"
            :disabled="!newSection.title.trim()"
            :loading="formBusy"
            @click="saveNewSection"
            >{{ newSection.box ? "Add box" : "Add section" }}</Button
          >
          <Button variant="ghost" size="sm" @click="newSection = null"
            >Cancel</Button
          >
        </form>
        <button
          v-else
          type="button"
          class="ce-add-section"
          @click="askAddSection(ed.sections.value.length)"
        >
          + Add section
        </button>
      </main>
    </div>

    <ConfirmDialog
      :model-value="!!pendingAction"
      title="Change a published chapter?"
      confirm-label="Continue"
      variant="warn"
      @update:model-value="(open) => !open && (pendingAction = null)"
      @confirm="confirmLive"
    >
      <strong>{{ ed.module.value?.title }}</strong> is published, so readers see
      each change as soon as you save it. Every change can be undone.
    </ConfirmDialog>

    <ConfirmDialog
      :model-value="!!pendingDiscard"
      title="Discard your changes?"
      confirm-label="Discard changes"
      cancel-label="Keep editing"
      variant="warn"
      data-testid="discard-dialog"
      @update:model-value="(open) => !open && (pendingDiscard = null)"
      @confirm="confirmDiscard"
    >
      What you changed here hasn't been saved. If you go on, it is lost.
    </ConfirmDialog>

    <BaseModal
      :model-value="!!conflict"
      title="This block was changed while you were editing"
      size="lg"
      @update:model-value="(open) => !open && (conflict = null)"
      @close="conflict = null"
    >
      <div v-if="conflict" class="ce-conflict" data-testid="conflict-dialog">
        <p>
          Someone else, or another tab, saved a different version of this block
          after you opened it. Nothing of yours has been saved yet.
        </p>
        <div class="ce-conflict-sides">
          <section aria-label="The saved version">
            <h4>Saved now (theirs)</h4>
            <p>{{ plain(conflict.theirs.content?.blocks) }}</p>
          </section>
          <section aria-label="Your version">
            <h4>Yours, not saved</h4>
            <p>{{ plain(conflict.blocks) }}</p>
          </section>
        </div>
      </div>
      <template #footer>
        <Button variant="ghost" size="sm" @click="conflict = null"
          >Keep editing</Button
        >
        <Button
          variant="outline"
          size="sm"
          data-testid="conflict-theirs"
          @click="useTheirs"
          >Use their version</Button
        >
        <Button
          variant="solid"
          size="sm"
          :loading="ed.saving.value"
          data-testid="conflict-mine"
          @click="saveMine"
          >Save mine anyway</Button
        >
      </template>
    </BaseModal>

    <ConfirmDialog
      :model-value="!!pendingDelete"
      title="Delete this block?"
      confirm-label="Delete block"
      @update:model-value="(open) => !open && (pendingDelete = null)"
      @confirm="confirmDelete"
    >
      “{{ pendingDelete && excerpt(pendingDelete) }}” is removed from the
      chapter. Readers' highlights and notes on it are deleted too. Undo brings
      the block back, but not their highlights.
    </ConfirmDialog>

    <WidgetPicker
      :open="
        pickerFor?.kind === 'widget' ||
        pickerFor?.kind === 'widget-edit' ||
        pickerFor?.kind === 'panel-widget'
      "
      :initial="pickerFor?.kind === 'widget-edit' ? pickerFor.initial : null"
      :chapter-slug="ed.module.value?.slug || ''"
      @done="onWidgetDone"
      @close="pickerFor = null"
    />

    <MediaPicker
      :open="pickerFor?.kind === 'image'"
      :media="ed.media.value"
      :types="['image']"
      title="Add an image"
      :upload-slug="ed.module.value?.slug || ''"
      @pick="onPickImage"
      @uploaded="onUploadedImage"
      @close="pickerFor = null"
    />

    <BaseModal
      :model-value="!!hoverFor && !hoverFor.picking"
      title="Hover picture"
      size="md"
      @update:model-value="(v) => !v && (hoverFor = null)"
      @close="hoverFor = null"
    >
      <div v-if="hoverFor" class="ce-form">
        <p class="ce-hover-note">
          Readers see this picture and note when they point at the selected
          words.
        </p>
        <div class="ce-hover-pick">
          <img
            v-if="hoverFor.src"
            :src="publicAsset(imageUrl(hoverFor.src))"
            alt=""
            class="ce-hover-img"
          />
          <Button
            variant="outline"
            size="sm"
            @click="hoverFor = { ...hoverFor, picking: true }"
            >{{ hoverFor.src ? "Change image" : "Choose image" }}</Button
          >
        </div>
        <FormField label="Note" hint="A line or two shown under the picture.">
          <textarea id="hover-text" v-model="hoverFor.text" rows="3" />
        </FormField>
      </div>
      <template #footer>
        <Button
          v-if="hoverFor?.current"
          variant="danger"
          size="sm"
          @click="removeHover"
          >Remove</Button
        >
        <Button variant="ghost" size="sm" @click="hoverFor = null"
          >Cancel</Button
        >
        <Button
          variant="solid"
          size="sm"
          :disabled="!hoverFor?.src"
          @click="saveHover"
          >Set picture</Button
        >
      </template>
    </BaseModal>

    <MediaPicker
      :open="!!hoverFor && hoverFor.picking"
      :media="ed.media.value"
      :types="['image']"
      title="Picture shown on hover"
      :upload-slug="ed.module.value?.slug || ''"
      @pick="pickHover"
      @uploaded="onUploadedHover"
      @close="hoverFor = hoverFor?.src ? { ...hoverFor, picking: false } : null"
    />

    <BaseModal
      :model-value="!!videoForm"
      title="Add a video"
      size="md"
      @update:model-value="(v) => !v && (videoForm = null)"
      @close="videoForm = null"
    >
      <form v-if="videoForm" class="ce-form" @submit.prevent="saveVideo">
        <FormField
          label="YouTube link"
          hint="Paste the video's address, e.g. https://www.youtube.com/watch?v=… A t= start time is kept."
        >
          <input
            id="video-url"
            v-model="videoForm.url"
            type="url"
            required
            @vue:mounted="({ el }) => el.focus()"
          />
        </FormField>
        <p v-if="videoForm.url && !videoId" class="ce-form-error" role="alert">
          That isn't a YouTube video link.
        </p>
        <FormField label="Title" hint="Shown on the video card in the reader.">
          <input id="video-title" v-model="videoForm.title" type="text" />
        </FormField>
      </form>
      <template #footer>
        <Button variant="ghost" size="sm" @click="videoForm = null"
          >Cancel</Button
        >
        <Button
          variant="solid"
          size="sm"
          :disabled="!videoId"
          :loading="formBusy"
          @click="saveVideo"
          >Add video</Button
        >
      </template>
    </BaseModal>

    <FigureWidgetSettings
      :open="!!widgetSettingsFor"
      :figure="widgetSettingsFor"
      :states="widgetStates"
      :media="ed.media.value"
      :upload-slug="ed.module.value?.slug || ''"
      :saving="ed.saving.value"
      @save="saveWidgetFigure"
      @uploaded="({ media }) => (ed.media.value = [...ed.media.value, media])"
      @close="widgetSettingsFor = null"
    />

    <FigureSettings
      :open="!!figureSettingsFor"
      :figure="figureSettingsFor"
      :media="ed.media.value"
      :upload-slug="ed.module.value?.slug || ''"
      :saving="ed.saving.value"
      @save="saveFigure"
      @uploaded="({ media }) => (ed.media.value = [...ed.media.value, media])"
      @close="figureSettingsFor = null"
    />

    <MediaPicker
      :open="pickerFor?.kind === 'cover'"
      :media="ed.media.value"
      :types="['image']"
      title="Choose the chapter's cover"
      :current-id="coverIsDefault ? null : coverMediaId || 'custom'"
      remove-label="Use the default cover"
      :upload-slug="ed.module.value?.slug || ''"
      @pick="onPickCover"
      @uploaded="onUploadedCover"
      @remove="applyCover(null, 'Cover reset to the default.')"
      @close="pickerFor = null"
    />

    <MediaPicker
      :open="pickerFor?.kind === 'figure'"
      :media="ed.media.value"
      :types="['image', 'lottie', 'video', 'youtube', 'widget']"
      :upload-slug="ed.module.value?.slug || ''"
      allow-youtube
      :lottie-upload-slug="ed.module.value?.slug || ''"
      @uploaded="onUploadedFigure"
      @youtube="onYouTubeFigure"
      title="Choose this paragraph's figure"
      :current-id="
        pickerFor?.kind === 'figure'
          ? ed.paragraphs.value.find((x) => x.id === pickerFor.paragraphId)
              ?.animation_id || null
          : null
      "
      @pick="onPickFigure"
      @remove="onRemoveFigure"
      @close="pickerFor = null"
    />

    <BaseModal
      :model-value="!!imageForm"
      title="Image settings"
      size="md"
      @update:model-value="(v) => !v && (imageForm = null)"
      @close="imageForm = null"
    >
      <form v-if="imageForm" class="ce-form" @submit.prevent="saveImage">
        <FormField
          label="Alt text"
          hint="Describe the image for people who can't see it. Required."
        >
          <input id="img-alt" v-model="imageForm.alt" type="text" required />
        </FormField>
        <FormField label="Caption" hint="Shown under the image in the reader.">
          <textarea id="img-caption" v-model="imageForm.caption" rows="3" />
        </FormField>
        <label class="ce-box-check">
          <input v-model="imageForm.wide" type="checkbox" />
          Full width: span the whole page on wide screens, over the figure panel
        </label>
      </form>
      <template #footer>
        <Button variant="ghost" size="sm" @click="imageForm = null"
          >Cancel</Button
        >
        <Button
          variant="solid"
          size="sm"
          :disabled="!imageForm?.alt.trim()"
          :loading="formBusy"
          @click="saveImage"
          >Save</Button
        >
      </template>
    </BaseModal>

    <div
      v-if="toast"
      class="ce-toast"
      :class="{ 'is-error': toast.error }"
      role="status"
      aria-live="polite"
    >
      <span>{{ toast.message }}</span>
      <button
        v-if="toast.undo"
        type="button"
        class="ce-toast-undo"
        @click="undo"
      >
        Undo
      </button>
      <button
        type="button"
        class="ce-toast-close"
        aria-label="Dismiss"
        @click="toast = null"
      >
        &times;
      </button>
    </div>
  </div>
</template>

<style scoped>
.ce {
  min-height: 100vh;
  overflow-x: clip;
  background: rgb(var(--color-bg));
  color: rgb(var(--color-ink));
}
.ce-top {
  position: sticky;
  top: 0;
  z-index: 20;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
  padding: 12px clamp(16px, 3vw, 40px);
  background: rgb(var(--color-paper));
  border-bottom: 1px solid rgb(var(--color-line));
}
.ce-back,
.ce-link {
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: rgb(var(--color-ink));
  text-decoration: none;
  padding: 6px 10px;
  border-radius: var(--radius-control);
}
.ce-back:hover,
.ce-link:hover,
.ce-back:focus-visible,
.ce-link:focus-visible {
  background: rgb(var(--color-line));
}
.ce-title {
  display: grid;
  gap: 2px;
  min-width: 0;
}
.ce-title h1 {
  margin: 0;
  font-family: var(--font-ui);
  font-size: 1.125rem;
  font-weight: 600;
  line-height: 1.2;
}
.ce-eyebrow,
.ce-saved,
.ce-toc-head,
.ce-section-n {
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: rgb(var(--color-mute));
}
.ce-saved.is-saving {
  color: rgb(var(--color-accent));
}
.ce-spacer {
  flex: 1;
}
.ce-body {
  display: grid;
  grid-template-columns: minmax(0, 15rem) minmax(0, 46rem);
  justify-content: center;
  gap: clamp(24px, 4vw, 64px);
  padding: 32px clamp(16px, 3vw, 40px) 120px;
}
.ce-toc {
  position: sticky;
  top: 88px;
  align-self: start;
  display: grid;
  gap: 2px;
  max-height: calc(100vh - 120px);
  overflow-y: auto;
}
/* After .ce-toc on purpose: placed before it, the base rule's `display: grid`
   won and the section list covered the chapter on phones (OPENBRAIN-67). */
@media (max-width: 900px) {
  .ce-body {
    grid-template-columns: minmax(0, 1fr);
  }
  .ce-toc {
    display: none;
  }
}
.ce-toc-head {
  margin: 0 0 10px;
}
.ce-toc-item {
  display: grid;
  grid-template-columns: 1.5rem 1fr;
  gap: 6px;
  padding: 6px 8px;
  border: 0;
  border-radius: var(--radius-control);
  background: transparent;
  color: rgb(var(--color-ink));
  font-family: var(--font-ui);
  font-size: 0.875rem;
  line-height: 1.35;
  text-align: left;
  cursor: pointer;
}
.ce-toc-item:hover,
.ce-toc-item:focus-visible {
  background: rgb(var(--color-line) / 0.7);
}
.ce-toc-n {
  font-family: var(--font-mono);
  font-size: 0.75rem;
  color: rgb(var(--color-chapter, var(--color-accent)));
}
.ce-main {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 48px;
  min-width: 0;
}
.ce-cover {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 16px;
  padding: 12px;
  border: 1px solid rgb(var(--color-line));
  border-radius: var(--radius-control);
  background: rgb(var(--color-paper));
}
.ce-cover-img {
  width: 200px;
  max-width: 100%;
  aspect-ratio: 16 / 10;
  object-fit: cover;
  border-radius: var(--radius-control);
  background: rgb(var(--color-bg));
}
.ce-cover-meta {
  flex: 1 1 240px;
  display: grid;
  gap: 6px;
  justify-items: start;
  font-family: var(--font-ui);
}
.ce-cover-meta h2 {
  margin: 0;
  font-size: 1rem;
}
.ce-cover-meta p {
  margin: 0;
  font-size: 0.875rem;
  color: rgb(var(--color-mute));
}
.ce-live-note {
  margin: 0;
  padding: 10px 14px;
  border-radius: var(--radius-control);
  background: rgb(var(--color-warn) / 0.14);
  font-family: var(--font-ui);
  font-size: 0.875rem;
}
.ce-section {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  min-width: 0;
  gap: 6px;
  scroll-margin-top: 88px;
}
.ce-hover-note {
  margin: 0;
  font-family: var(--font-ui);
  font-size: 0.875rem;
  color: rgb(var(--color-mute));
}
.ce-hover-pick {
  display: flex;
  align-items: center;
  gap: 12px;
}
.ce-hover-img {
  width: 140px;
  max-height: 110px;
  object-fit: contain;
  border-radius: var(--radius-control);
  background: rgb(var(--color-bg));
}
.ce-form-error {
  margin: 0;
  font-family: var(--font-ui);
  font-size: 0.8125rem;
  color: rgb(var(--color-accent));
}
.ce-box-place {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 16px;
  margin-top: 6px;
  font-family: var(--font-ui);
  font-size: 0.8125rem;
}
.ce-box-place label {
  display: grid;
  gap: 4px;
  min-width: 0;
  flex: 1 1 240px;
}
.ce-box-place span {
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: rgb(var(--color-mute));
}
.ce-box-place select {
  min-width: 0;
  padding: 6px 8px;
  border: 1px solid rgb(var(--color-line));
  border-radius: var(--radius-control);
  background: rgb(var(--color-paper));
  font: inherit;
}
/* The box colour (OPENBRAIN-157) is one more of the box's controls; until
   its column is migrated the select is there but off, with the reason. */
.ce-box-place select:disabled {
  color: rgb(var(--color-mute));
  cursor: not-allowed;
}
.ce-box-place .ce-box-colour-note {
  font-family: var(--font-ui);
  font-size: var(--ui-size-11);
  line-height: 1.4;
  color: rgb(var(--color-mute));
}
.ce-box-check {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-family: var(--font-ui);
  font-size: 0.8125rem;
  white-space: nowrap;
}
.ce-section-head {
  display: grid;
  gap: 4px;
  margin-bottom: 10px;
  padding-bottom: 10px;
  border-bottom: 1px solid rgb(var(--color-line));
}
.ce-section-head h2 {
  margin: 0;
  font-family: var(--font-ui);
  font-size: 1.625rem;
  font-weight: 600;
  line-height: 1.2;
}
.ce-block {
  position: relative;
  min-width: 0;
  overflow-wrap: anywhere;
}
/* Blocks inside a subsection hang off a rule from its heading (OPENBRAIN-70). */
.ce-block.is-subhead {
  margin-top: 12px;
}
.ce-block.is-subhead::before {
  content: "Subsection";
  display: block;
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: rgb(var(--color-accent));
}
.ce-block.is-sub {
  margin-left: 12px;
  padding-left: 14px;
  border-left: 2px solid rgb(var(--color-accent) / 0.35);
}
.ce-block.is-sub2 {
  margin-left: 32px;
}
.ce-block-view {
  position: relative;
  padding: 10px 14px;
  margin: 0 -14px;
  border: 1px solid transparent;
  border-radius: var(--radius-control);
  cursor: text;
}
.ce-block-view:hover {
  border-color: rgb(var(--color-line));
  background: rgb(var(--color-paper));
}
/* The keyboard is on this block's toolbar: mark the block it belongs to. */
.ce-block:has(.ce-tools :focus-visible) .ce-block-view {
  border-color: rgb(var(--color-accent) / 0.6);
  background: rgb(var(--color-paper));
}
.ce-block {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
}
.ce-tools {
  position: absolute;
  top: -14px;
  right: -8px;
  z-index: 5;
  display: flex;
  flex-wrap: wrap;
  gap: 2px;
  padding: 3px;
  border: 1px solid rgb(var(--color-line));
  border-radius: var(--radius-control);
  background: rgb(var(--color-paper));
  box-shadow: 0 2px 8px rgb(0 0 0 / 0.06);
  opacity: 0;
  transform: translateY(-2px);
  transition: opacity 0.12s ease;
  pointer-events: none;
}
.ce-block:hover .ce-tools,
.ce-block:focus-within .ce-tools {
  opacity: 1;
  pointer-events: auto;
}
/* No hover on a touch screen, and a tap on the block opens its editor: the
   toolbar is always there, in the flow above the block (OPENBRAIN-67). */
@media (hover: none) {
  .ce-tools {
    position: static;
    margin: 0 0 8px;
    opacity: 1;
    transform: none;
    pointer-events: auto;
    box-shadow: none;
  }
}
.ce-tools button {
  padding: 3px 9px;
  border: 0;
  border-radius: var(--radius-control);
  background: transparent;
  color: rgb(var(--color-ink));
  font-family: var(--font-mono);
  font-size: 0.625rem;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  cursor: pointer;
}
.ce-tools button:hover:not(:disabled),
.ce-tools button:focus-visible {
  background: rgb(var(--color-line));
  outline: none;
}
.ce-tools button:focus-visible,
.ce-sec-tools button:focus-visible {
  outline: 2px solid rgb(var(--color-accent));
  outline-offset: 1px;
}
.ce-tools button:disabled {
  opacity: 0.35;
  cursor: default;
}
.ce-tools .is-danger {
  color: rgb(var(--color-accent));
}
/* "Stays": the figure's time in the left pane (OPENBRAIN-131). */
.ce-tools .ce-hold {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0 4px 0 9px;
  color: rgb(var(--color-ink));
  font-family: var(--font-mono);
  font-size: var(--ui-size-10);
  letter-spacing: 0.06em;
  text-transform: uppercase;
}
.ce-tools .ce-hold select {
  /* As wide as the choice shown, where supported, so the toolbar keeps to
     one row; otherwise as wide as the longest choice. */
  field-sizing: content;
  max-width: 11rem;
  padding: 1px 4px;
  border: 1px solid rgb(var(--color-line));
  border-radius: var(--radius-control);
  background: rgb(var(--color-paper));
  color: rgb(var(--color-ink));
  font-family: var(--font-ui);
  font-size: var(--ui-size-12);
  letter-spacing: 0;
  text-transform: none;
}
.ce-tools .ce-hold select:focus-visible {
  outline: 2px solid rgb(var(--color-accent));
  outline-offset: 1px;
}
/* The select's description (aria-describedby; its title says the same):
   read, not drawn, so the toolbar keeps to one row over the block's text. */
.ce-tools .ce-hold-hint {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
  border: 0;
}
.ce-section-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.ce-sec-tools {
  display: flex;
  gap: 2px;
  opacity: 0;
  transition: opacity 0.12s ease;
}
.ce-section-head:hover .ce-sec-tools,
.ce-section-head:focus-within .ce-sec-tools {
  opacity: 1;
}
@media (hover: none) {
  .ce-sec-tools {
    opacity: 1;
  }
}
.ce-sec-tools button {
  padding: 3px 9px;
  border: 0;
  border-radius: var(--radius-control);
  background: transparent;
  color: rgb(var(--color-ink));
  font-family: var(--font-mono);
  font-size: 0.625rem;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  cursor: pointer;
}
.ce-sec-tools button:hover:not(:disabled),
.ce-sec-tools button:focus-visible {
  background: rgb(var(--color-line));
}
.ce-sec-tools button:disabled {
  opacity: 0.35;
}
.ce-sec-tools .is-danger {
  color: rgb(var(--color-accent));
}
/* Under a finger every block and section tool is 32px, the "Stays" select
   included (OPENBRAIN-74: 740 on one screen were 21 to 28px). Desktop is
   unchanged. */
@media (pointer: coarse) {
  .ce-tools button,
  .ce-sec-tools button {
    min-width: 32px;
    min-height: 32px;
  }
  .ce-tools .ce-hold select {
    min-height: 32px;
  }
}
.ce-rename {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.ce-rename input {
  flex: 1 1 18rem;
  min-width: 0;
  padding: 8px 10px;
  border: 1px solid rgb(var(--color-accent) / 0.5);
  border-radius: var(--radius-control);
  background: rgb(var(--color-paper));
  color: rgb(var(--color-ink));
  font-family: var(--font-ui);
  font-size: 1.25rem;
  font-weight: 600;
}
.ce-rename input:focus-visible {
  outline: 2px solid rgb(var(--color-accent));
  outline-offset: 1px;
}
.ce-add-section {
  justify-self: start;
  padding: 10px 16px;
  border: 1px dashed rgb(var(--color-line));
  border-radius: var(--radius-control);
  background: transparent;
  color: rgb(var(--color-mute));
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  cursor: pointer;
}
.ce-add-section:hover,
.ce-add-section:focus-visible {
  border-color: rgb(var(--color-accent));
  color: rgb(var(--color-accent));
  outline: none;
}
.ce-toc-add {
  margin-top: 6px;
  color: rgb(var(--color-mute));
}
.ce-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 16px;
  padding: 12px 14px;
  border: 1px solid rgb(var(--color-accent) / 0.35);
  border-radius: var(--radius-control);
  background: rgb(var(--color-accent) / 0.06);
  font-family: var(--font-ui);
  font-size: 0.875rem;
}
.ce-banner p {
  flex: 1 1 20rem;
  margin: 0;
}
.ce-form {
  display: grid;
  gap: 14px;
}
.ce-empty {
  margin: 0;
  color: rgb(var(--color-mute));
  font-style: italic;
}
.ce-toast {
  position: fixed;
  left: 50%;
  bottom: calc(24px + env(safe-area-inset-bottom, 0px));
  transform: translateX(-50%);
  z-index: 60;
  display: flex;
  align-items: center;
  gap: 12px;
  max-width: calc(100vw - 32px);
  padding: 10px 12px 10px 16px;
  border-radius: var(--radius-control);
  background: rgb(var(--color-ink));
  color: rgb(var(--color-bg));
  font-family: var(--font-ui);
  font-size: 0.875rem;
  box-shadow: 0 8px 24px rgb(0 0 0 / 0.18);
}
.ce-toast.is-error {
  background: rgb(var(--color-accent));
  color: #fff;
}
.ce-toast-undo,
.ce-toast-close {
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.ce-toast-undo {
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 3px;
}
.ce-toast-close {
  font-size: 1.125rem;
  opacity: 0.7;
}

/* The two versions of a block that was changed elsewhere, side by side. */
.ce-conflict {
  display: grid;
  gap: 16px;
  font-family: var(--font-body);
  font-size: var(--ui-size-15);
  line-height: 1.5;
  color: rgb(var(--color-ink));
}
.ce-conflict p {
  margin: 0;
}
.ce-conflict-sides {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
@media (max-width: 640px) {
  .ce-conflict-sides {
    grid-template-columns: minmax(0, 1fr);
  }
}
.ce-conflict-sides section {
  padding: 12px 14px;
  border: 1px solid rgb(var(--color-line));
  border-radius: var(--radius-control);
  background: rgb(var(--color-bg));
  max-height: 16rem;
  overflow-y: auto;
}
.ce-conflict-sides h4 {
  margin: 0 0 6px;
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  font-weight: 500;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: rgb(var(--color-mute));
}
.ce-conflict-sides p {
  font-size: var(--ui-size-14);
  overflow-wrap: anywhere;
}
</style>
