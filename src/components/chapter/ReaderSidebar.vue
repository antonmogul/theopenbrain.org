<script setup>
import { studyPartnerEnabled } from "@/helper/studyPartner";
import { computed, ref, onBeforeUnmount, nextTick, watch } from "vue";
import { useStudyPanel } from "@/composables/useStudyPanel";
import { useReaderSidebar } from "@/composables/useReaderSidebar";
import { useDraggablePanel } from "@/composables/useDraggablePanel";
import { useAuth } from "@/composables/useAuth";
import { PEEK_H } from "@/helper/chapterTimeline";
import NotebookTab from "./sidebar/NotebookTab.vue";
import StudyTab from "./sidebar/StudyTab.vue";
import StudyPanelIcon from "./sidebar/StudyPanelIcon.vue";
import StudyPanelPill from "./sidebar/StudyPanelPill.vue";
import "./sidebar/studyPanel.css";

import DemoModal from "./demos/DemoModal.vue";
import QuizPanel from "./demos/QuizPanel.vue";
import FlashcardPanel from "./demos/FlashcardPanel.vue";
import LabPanel from "./demos/LabPanel.vue";

const props = defineProps({
  moduleId: {
    type: String,
    default: null,
  },
  isAuthenticated: {
    type: Boolean,
    default: false,
  },
  // Whether Study offers the chat (the study partner service is configured).
  studyChat: {
    type: Boolean,
    default: studyPartnerEnabled,
  },
  // The chapter's number for the Notebook's "1.1" meta (the address, if unset).
  chapterNumber: {
    type: [String, Number],
    default: "",
  },
});

const { isOpen, activeTab, close, setTab } = useReaderSidebar();
const { session } = useAuth();
let panelTrigger = null;
let demoRequestGeneration = 0;

// Floating-panel drag: the handle scopes dragging to the grip only, so tabs
// and content stay clickable. Position persists + clamps (brief §6.7),
// between the top bar and the chapter timeline docked at the bottom
// (OPENBRAIN-128). The dock rests as a 20px strip (--reader-timeline-h) but
// grows to PEEK_H under the pointer, with its map button at the right end,
// right where the panel sits: the panel keeps clear of the dock at that
// height, shrinking on a short window rather than covering it.
// Study panel v3 (Figma 3688:6138): 400 wide, a mode switch over a content area.
const PANEL_W = 400;
const { panelTheme, minimised, togglePanelTheme, setMinimised } =
  useStudyPanel();
const menuOpen = ref(false);
const viewportW = ref(window.innerWidth);
const panelRef = ref(null);
const handleRef = ref(null);
function rootLength(name) {
  const style = getComputedStyle(document.documentElement);
  const raw = style.getPropertyValue(name).trim();
  const n = parseFloat(raw) || 0;
  return raw.endsWith("rem") ? n * (parseFloat(style.fontSize) || 16) : n;
}
const {
  x: panelX,
  y: panelY,
  height: panelH,
  refit: refitPanel,
  resetPosition,
} = useDraggablePanel(panelRef, handleRef, {
  storageKey: "ob.toolkitPos",
  width: PANEL_W,
  height: 560,
  margin: 16,
  topInset: () => rootLength("--reader-topbar-h"),
  bottomInset: () => (rootLength("--reader-timeline-h") > 0 ? PEEK_H : 0),
});

// The mode switch: Notebook and Study as drawn, and Trending as a quiet
// third (it is not on the board, the function stays).
const tabs = [
  { key: "notebook", label: "Notebook" },
  { key: "chat", label: "Study" },
  { key: "trending", label: "Trending" },
];
const tabRefs = ref([]);

watch(isOpen, async (open) => {
  if (open) {
    panelTrigger = document.activeElement;
    // The dock may have mounted (or gone) since the panel last measured.
    refitPanel();
    viewportW.value = window.innerWidth;
    await nextTick();
    const activeIndex = tabs.findIndex((tab) => tab.key === activeTab.value);
    tabRefs.value[Math.max(0, activeIndex)]?.focus();
  } else {
    menuOpen.value = false;
    activeDemo.value = null;
    await nextTick();
    if (panelTrigger?.isConnected) panelTrigger.focus();
    panelTrigger = null;
  }
});

function minimise() {
  menuOpen.value = false;
  viewportW.value = window.innerWidth;
  setMinimised(true);
}
async function restore() {
  setMinimised(false);
  refitPanel();
  await nextTick();
  tabRefs.value[
    Math.max(
      0,
      tabs.findIndex((t) => t.key === activeTab.value)
    )
  ]?.focus();
}
function dock() {
  resetPosition();
}
function closeFromMenu() {
  menuOpen.value = false;
  close();
}
// The folded pill keeps the panel's bottom-right corner.
const pillStyle = computed(() => ({
  right: `${Math.max(16, viewportW.value - panelX.value - PANEL_W)}px`,
  top: `${panelY.value + panelH.value - 48}px`,
}));

onBeforeUnmount(() => {
  if (panelTrigger?.isConnected) panelTrigger.focus();
});

async function onTabKeydown(event, index) {
  let nextIndex = index;
  if (event.key === "ArrowRight") nextIndex = (index + 1) % tabs.length;
  else if (event.key === "ArrowLeft") {
    nextIndex = (index - 1 + tabs.length) % tabs.length;
  } else if (event.key === "Home") nextIndex = 0;
  else if (event.key === "End") nextIndex = tabs.length - 1;
  else return;

  event.preventDefault();
  setTab(tabs[nextIndex].key);
  await nextTick();
  tabRefs.value[nextIndex]?.focus();
}

// --- Demos state ---
const activeDemo = ref(null); // null | { type: 'quiz'|'flashcards'|'lab', id?, title? }
// Only what the chapter really has: its published quizzes, labs and the
// number of flashcards (Stuart, 24 Sep, found the flashcards button empty).
const demoItems = ref({ quizzes: [], labs: [], flashcards: 0 });
const hasDemos = computed(
  () =>
    demoItems.value.quizzes.length > 0 ||
    demoItems.value.labs.length > 0 ||
    demoItems.value.flashcards > 0
);
const demosLoading = ref(false);

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  import.meta.env.VITE_SUPABASE_ANON_KEY;

async function fetchDemoItems(moduleId = props.moduleId) {
  if (!moduleId || !supabaseUrl) return;
  const generation = ++demoRequestGeneration;
  demosLoading.value = true;

  const accessToken = session.value?.access_token || supabaseKey;
  const headers = {
    apikey: supabaseKey,
    Authorization: `Bearer ${accessToken}`,
    "Content-Type": "application/json",
  };

  try {
    const [quizRes, labRes, cardRes] = await Promise.all([
      fetch(
        `${supabaseUrl}/rest/v1/quizzes?module_id=eq.${moduleId}&is_published=eq.true&select=id,title&limit=3`,
        { headers }
      ),
      fetch(
        `${supabaseUrl}/rest/v1/code_labs?module_id=eq.${moduleId}&select=id,title&order=order_index`,
        { headers }
      ),
      fetch(
        `${supabaseUrl}/rest/v1/flashcards?module_id=eq.${moduleId}&select=id&limit=1`,
        { headers }
      ),
    ]);

    const quizzes = quizRes.ok ? await quizRes.json() : [];
    const labs = labRes.ok ? await labRes.json() : [];
    const cards = cardRes.ok ? await cardRes.json() : [];
    if (generation !== demoRequestGeneration || moduleId !== props.moduleId) {
      return;
    }
    demoItems.value = { quizzes, labs, flashcards: cards.length };
  } catch (e) {
    console.error("ReaderSidebar: Error fetching demo items:", e);
  } finally {
    if (generation === demoRequestGeneration) demosLoading.value = false;
  }
}

watch(
  () => [props.moduleId, props.isAuthenticated],
  ([moduleId, authenticated]) => {
    demoRequestGeneration += 1;
    activeDemo.value = null;
    demoItems.value = { quizzes: [], labs: [], flashcards: 0 };
    demosLoading.value = false;
    if (authenticated && moduleId) fetchDemoItems(moduleId);
  },
  { immediate: true }
);

function openDemo(type, id, title) {
  activeDemo.value = { type, id, title };
}

function closeDemo() {
  activeDemo.value = null;
}

// Computed-like helpers for template
function demoModalTitle() {
  if (!activeDemo.value) return "";
  switch (activeDemo.value.type) {
    case "quiz":
      return activeDemo.value.title || "Quiz";
    case "flashcards":
      return "Flashcards";
    case "lab":
      return activeDemo.value.title || "Code Lab";
    default:
      return "Demo";
  }
}
</script>

<template>
  <Teleport to="body">
    <Transition name="panel">
      <aside
        v-if="isOpen && !minimised"
        id="reader-sidebar"
        ref="panelRef"
        class="toolkit-panel"
        data-testid="reader-sidebar"
        aria-label="Student tools"
        :data-panel-theme="panelTheme"
        :style="{
          left: `${panelX}px`,
          top: `${panelY}px`,
          '--toolkit-h': `${panelH}px`,
        }"
        @keydown.esc.stop="close"
      >
        <!-- Mode switch, the drag area and the icon row -->
        <div class="mode-bar">
          <div class="modes" role="tablist" aria-label="Student tools">
            <button
              v-for="(tab, index) in tabs"
              :key="tab.key"
              ref="tabRefs"
              class="mode-btn"
              :class="{ active: activeTab === tab.key }"
              type="button"
              role="tab"
              :id="`reader-tab-${tab.key}`"
              aria-controls="reader-tabpanel"
              :aria-selected="activeTab === tab.key"
              :tabindex="activeTab === tab.key ? 0 : -1"
              @click="setTab(tab.key)"
              @keydown="onTabKeydown($event, index)"
            >
              {{ tab.label }}
            </button>
          </div>
          <div
            ref="handleRef"
            class="drag-handle"
            title="Drag to move"
            aria-hidden="true"
          ></div>
          <div class="icon-row">
            <div class="menu-wrap">
              <button
                type="button"
                class="icon-btn"
                aria-label="More"
                aria-haspopup="menu"
                :aria-expanded="menuOpen"
                @click="menuOpen = !menuOpen"
                @keydown.esc.stop.prevent="menuOpen = false"
              >
                <StudyPanelIcon name="more" />
              </button>
              <div
                v-if="menuOpen"
                class="menu"
                role="menu"
                @keydown.esc.stop.prevent="menuOpen = false"
              >
                <button type="button" role="menuitem" @click="closeFromMenu">
                  Close panel
                </button>
              </div>
            </div>
            <button
              type="button"
              class="icon-btn icon-dock"
              aria-label="Return the panel to its corner"
              title="Return to its corner"
              @click="dock"
            >
              <StudyPanelIcon name="dock" />
            </button>
            <button
              type="button"
              class="icon-btn"
              :aria-label="
                panelTheme === 'night'
                  ? 'Switch the panel to light'
                  : 'Switch the panel to night'
              "
              :aria-pressed="panelTheme === 'night'"
              @click="togglePanelTheme"
            >
              <StudyPanelIcon :name="panelTheme === 'night' ? 'sun' : 'moon'" />
            </button>
            <button
              type="button"
              class="icon-btn"
              aria-label="Minimise the panel"
              @click="minimise"
            >
              <StudyPanelIcon name="minimise" />
            </button>
            <button
              type="button"
              class="icon-btn icon-close"
              aria-label="Close student tools"
              @click="close"
            >
              <StudyPanelIcon name="close" />
            </button>
          </div>
        </div>

        <!-- Tab content; the study conversation stays alive between modes -->
        <div
          id="reader-tabpanel"
          class="tab-content"
          role="tabpanel"
          :aria-labelledby="`reader-tab-${activeTab}`"
          tabindex="0"
        >
          <KeepAlive include="StudyTab">
            <StudyTab
              v-if="activeTab === 'chat'"
              :module-id="moduleId"
              :chat="studyChat"
            />
            <NotebookTab
              v-else
              :module-id="moduleId"
              :mode="activeTab === 'trending' ? 'trending' : 'notebook'"
              :chapter-number="chapterNumber"
            />
          </KeepAlive>
        </div>

        <!-- Study tools the chapter has (signed in). The "Explorer" cone
             chart that sat here in every chapter is gone: the Retina's
             colour-vision widget covers it (Stuart, 24 Sep; OPENBRAIN-101). -->
        <div
          v-if="isAuthenticated && moduleId && (demosLoading || hasDemos)"
          class="demos-section"
          data-testid="demos-section"
        >
          <div class="demos-divider"></div>
          <span class="demos-label">STUDY</span>

          <div v-if="demosLoading" class="demos-loading">Loading...</div>

          <div v-else class="demos-grid">
            <!-- Quiz button -->
            <button
              v-if="demoItems.quizzes.length > 0"
              class="demo-btn"
              type="button"
              @click="
                openDemo(
                  'quiz',
                  demoItems.quizzes[0].id,
                  demoItems.quizzes[0].title
                )
              "
              title="Take a quiz"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <circle cx="12" cy="12" r="10"></circle>
                <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path>
                <line x1="12" y1="17" x2="12.01" y2="17"></line>
              </svg>
              <span>Quiz</span>
            </button>

            <!-- Flashcards button -->
            <button
              v-if="demoItems.flashcards > 0"
              class="demo-btn"
              type="button"
              @click="openDemo('flashcards', moduleId, 'Flashcards')"
              title="Study flashcards"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <rect x="2" y="4" width="20" height="16" rx="2"></rect>
                <path d="M7 8h10"></path>
                <path d="M7 12h4"></path>
              </svg>
              <span>Flashcards</span>
            </button>

            <!-- Lab buttons -->
            <button
              v-for="lab in demoItems.labs"
              :key="lab.id"
              class="demo-btn"
              type="button"
              @click="openDemo('lab', lab.id, lab.title)"
              :title="lab.title"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <polyline points="16 18 22 12 16 6"></polyline>
                <polyline points="8 6 2 12 8 18"></polyline>
              </svg>
              <span>{{ lab.title || "Code Lab" }}</span>
            </button>
          </div>
        </div>
      </aside>
    </Transition>
    <StudyPanelPill
      v-if="isOpen && minimised"
      class="toolkit-pill"
      :theme="panelTheme"
      :style="pillStyle"
      @restore="restore"
    />
  </Teleport>

  <!-- Demo Modal -->
  <DemoModal :show="!!activeDemo" :title="demoModalTitle()" @close="closeDemo">
    <QuizPanel
      v-if="activeDemo?.type === 'quiz'"
      :quiz-id="activeDemo.id"
      @close="closeDemo"
    />
    <FlashcardPanel
      v-if="activeDemo?.type === 'flashcards'"
      :module-id="activeDemo.id"
      @close="closeDemo"
    />
    <LabPanel
      v-if="activeDemo?.type === 'lab'"
      :lab-id="activeDemo.id"
      @close="closeDemo"
    />
  </DemoModal>
</template>

<script>
export default {
  name: "ReaderSidebar",
};
</script>

<style scoped>
/* Study panel v3 (Figma 3688:6138): 400 wide, square corners, 1px ink border,
   shadow 0 10 15 at 16%. Heights follow useDraggablePanel (--toolkit-h):
   shorter on a short window, so it stays clear of the top bar and of the
   timeline dock at its peek height. Colours are the panel's own --sp-*
   tokens (sidebar/studyPanel.css), light or night by data-panel-theme. */
.toolkit-panel {
  position: fixed;
  z-index: 190;
  width: 400px;
  height: var(--toolkit-h, 560px);
  max-height: calc(100vh - 2rem);
  border: 1px solid rgb(var(--sp-ink));
  border-radius: 0;
  box-shadow: 0 10px 15px rgb(0 0 0 / 0.16);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.toolkit-pill {
  position: fixed;
  z-index: 190;
}

/* Mode bar: 52px. Mono 12, uppercase; the active mode is semibold over a
   3px #b9c4c2 underline, the others medium and quiet. */
.mode-bar {
  display: flex;
  align-items: stretch;
  height: 52px;
  padding: 0 18px;
  flex: none;
}
.modes {
  display: flex;
  align-items: center;
  gap: 24px;
}
.mode-btn {
  display: flex;
  align-items: center;
  height: 29px;
  padding: 0;
  background: none;
  border: 0;
  border-bottom: 3px solid transparent;
  font-family: var(--font-mono);
  font-size: var(--ui-size-12);
  font-weight: 500;
  line-height: 16px;
  letter-spacing: 0.06em; /* 0.72px at 12px */
  text-transform: uppercase;
  color: rgb(var(--sp-quiet));
  cursor: pointer;
  align-self: center;
}
.mode-btn:hover {
  color: rgb(var(--sp-ink));
}
.mode-btn.active {
  font-weight: 600;
  color: rgb(var(--sp-ink));
  border-bottom-color: rgb(var(--sp-select));
}
.drag-handle {
  flex: 1;
  min-width: 12px;
  cursor: grab;
  touch-action: none;
}
.drag-handle:active {
  cursor: grabbing;
}
.icon-row {
  display: flex;
  align-items: center;
  gap: 6px; /* 32px buttons on a 38px pitch */
  margin-right: -8px;
}
.icon-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  padding: 0;
  background: none;
  border: 0;
  color: rgb(var(--sp-ink));
  cursor: pointer;
}
.icon-btn:hover {
  background: rgb(var(--sp-ink) / 0.08);
}
.icon-close {
  display: none;
}
.menu-wrap {
  position: relative;
}
.menu {
  position: absolute;
  top: 36px;
  right: 0;
  z-index: 2;
  min-width: 150px;
  background: rgb(var(--sp-ground));
  border: 1px solid rgb(var(--sp-ink));
  box-shadow: 0 10px 15px rgb(0 0 0 / 0.16);
}
.menu button {
  display: block;
  width: 100%;
  min-height: 36px;
  padding: 0 12px;
  text-align: left;
  background: none;
  border: 0;
  color: rgb(var(--sp-ink));
  font-family: var(--font-mono);
  font-size: var(--ui-size-12);
  letter-spacing: 0.04em;
  text-transform: uppercase;
  cursor: pointer;
}
.menu button:hover {
  background: rgb(var(--sp-select));
  color: rgb(var(--sp-select-ink));
}

/* Tab content */
.tab-content {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  overscroll-behavior: contain;
}

/* Study tools (quiz, flashcards deck, labs): a quiet row under the content */
.demos-section {
  flex-shrink: 0;
  padding: 0 18px 14px;
}
.demos-divider {
  height: 1px;
  background: rgb(var(--sp-ink) / 0.25);
  margin-bottom: 10px;
}
.demos-label {
  display: block;
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: rgb(var(--sp-meta));
  margin-bottom: 8px;
}
.demos-loading {
  font-size: var(--ui-size-13);
  color: rgb(var(--sp-meta));
  padding: 0.25rem 0;
}
.demos-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.demo-btn {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 32px;
  max-width: 100%;
  padding: 0 12px;
  background: transparent;
  border: 1px solid rgb(var(--sp-ink));
  border-radius: 0;
  font-family: var(--font-mono);
  font-size: var(--ui-size-12);
  font-weight: 500;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: rgb(var(--sp-ink));
  cursor: pointer;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.demo-btn:hover {
  background: rgb(var(--sp-select));
  color: rgb(var(--sp-select-ink));
}
.demo-btn svg {
  flex-shrink: 0;
}

.mode-btn:focus-visible,
.icon-btn:focus-visible,
.menu button:focus-visible,
.demo-btn:focus-visible,
.tab-content:focus-visible {
  outline: 2px solid rgb(var(--sp-ink));
  outline-offset: -3px;
}

/* Panel entrance — scale-up fade, no backdrop (brief §6.5 modal feel) */
.panel-enter-active {
  transition:
    opacity 0.22s ease,
    transform 0.22s cubic-bezier(0.16, 1, 0.3, 1);
}
.panel-leave-active {
  transition:
    opacity 0.18s ease,
    transform 0.18s ease;
}
.panel-enter-from,
.panel-leave-to {
  opacity: 0;
  transform: scale(0.97);
}

@media (prefers-reduced-motion: reduce) {
  :root:not([data-reduce-motion="0"]) .panel-enter-active,
  :root:not([data-reduce-motion="0"]) .panel-leave-active {
    transition: opacity 0.12s ease;
  }
  :root:not([data-reduce-motion="0"]) .panel-enter-from,
  :root:not([data-reduce-motion="0"]) .panel-leave-to {
    transform: none;
  }
}

/* Phones: the bottom sheet, new chrome (no mobile frame on the board). */
@media (max-width: 767px) {
  .toolkit-panel {
    left: 0 !important;
    right: 0;
    top: auto !important;
    bottom: 0;
    width: 100%;
    height: min(75dvh, 620px);
    max-height: calc(100dvh - var(--reader-topbar-h));
    border-right: 0;
    border-bottom: 0;
    border-left: 0;
  }
  .toolkit-pill {
    top: auto !important;
    right: 16px !important;
    bottom: calc(var(--reader-timeline-h, 0px) + 16px);
  }
  .mode-bar {
    padding: 0 12px 0 18px;
  }
  .modes {
    gap: 16px;
  }
  .icon-row {
    gap: 2px;
    margin-right: -6px;
  }
  .drag-handle,
  .icon-dock {
    display: none;
  }
  .icon-close {
    display: flex;
  }
  .icon-btn {
    width: 36px;
    height: 36px;
  }
}
</style>
