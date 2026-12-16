import { publicAsset } from "@/helper/publicAsset.mjs";
import { PENFIELD_TITLE } from "@/helper/penfieldPresentation";
/*
 * Widget catalog — the single source of truth for every interactive widget
 * in the Open Brain textbook.
 *
 * Each entry describes one widget: its source HTML, which chapter it belongs
 * to, a human-readable title and description, the original author, and any
 * external dependencies the raw HTML relies on.
 *
 * The WidgetLibraryView reads this catalog to render the browsable gallery.
 * Individual chapter views will also use it to embed the right widget.
 *
 * Hosting: a widget with a `vuePath` has been rewritten as a Vue SFC and is
 * the canonical version — it consumes brand.css design tokens, so it inherits
 * the reader's theme and accent. The library shows that Vue route by default.
 *
 * `srcHtml` keeps the author's original HTML (imported as a raw string at
 * build time) so the library can render it side by side as the "Original"
 * view. That comparison is the point: authors verify their maths and
 * interaction survived the port. Widgets with no `vuePath` yet fall back to
 * rendering the original alone.
 *
 * To add a widget: drop the HTML into src/widgets/source/ and add an entry
 * here. The library page will pick it up automatically.
 */

/* eslint-disable import/no-unresolved -- Vite ?raw suffix is valid but not resolvable by ESLint */
// Raw HTML imports — Vite serves these as strings via ?raw suffix.
import sdtHtml from "./source/sdt_widget.html?raw";
import posnerHtml from "./source/posner_cueing_widget.html?raw";
import psychometricHtml from "./source/psychometric_function_widget.html?raw";
import biasedCompHtml from "./source/biased_competition_widget.html?raw";
import contrastGainHtml from "./source/contrast_response_gain_widget.html?raw";
import tmtHtml from "./source/tmt_feature_attention_widget.html?raw";
import normModelHtml from "./source/normalization_model_widget_v2.html?raw";
import hillyardHtml from "./source/hillyard_attention_erp_widget.html?raw";
import retinaboxHtml from "./source/retinabox-web.html?raw";
import retinaboxAppHtml from "./source/retinabox-web_app.html?raw";
import dirSelectHtml from "./source/retina_direction_selectivity_data_widget.html?raw";
import v1CameraHtml from "./source/v1-camera-widget.html?raw";
import colorVisionHtml from "./source/color-vision-widget.html?raw";
import visualLesionsHtml from "./source/visual-pathway-lesions-widget.html?raw";
import corbettaPetHtmlRaw from "./source/corbetta_pet_attention_widget_v2.html?raw";
/* eslint-enable import/no-unresolved */

// The Corbetta original loads its photo from a relative `assets/` folder,
// which does not resolve inside the gallery's srcdoc iframe (it would hit
// /assets/ on the app origin). The source file stays byte-for-byte; only
// the gallery's copy is pointed at the web-compressed image in public/.
const corbettaPetHtml = corbettaPetHtmlRaw.replace(
  'src="assets/corbetta_head_brain.png"',
  `src="${publicAsset("/publicAssets/images/widgets/corbetta_head_brain.webp")}"`
);

/**
 * @typedef {Object} Widget
 * @property {string}  id          Unique slug (kebab-case)
 * @property {string}  title       Human-readable name
 * @property {string}  desc        One-sentence description
 * @property {string}  chapter     Chapter this belongs to
 * @property {string}  author      Original author name
 * @property {string}  [srcHtml]   Author's original HTML (iframe srcdoc)
 * @property {string}  [vuePath]   Route of the Vue SFC port; when present this
 *                                 is the canonical version the library shows
 * @property {string}  [height]    Suggested iframe height (CSS value)
 * @property {string[]} [deps]     External dependencies (for documentation)
 */

/** @type {Widget[]} */
export const WIDGETS = [
  // ── Retina chapter (Stuart Trenholm) ──────────────────────────────────
  {
    id: "retinabox",
    title: "RetINaBox — Interactive retinal circuit",
    desc: "Explore how different retinal cell types process a visual stimulus. Adjust parameters to see how photoreceptors, bipolar cells, and ganglion cells respond. The original shown here is Stuart's 1 October 2026 v3 (guided tutorials), which the chapter runs as the upload retina-retinabox (OPENBRAIN-141); the Vue port is the earlier v2.",
    chapter: "The Retina",
    author: "Stuart Trenholm",
    srcHtml: retinaboxHtml,
    vuePath: "/retinabox",
    height: "820px",
    deps: [],
  },
  {
    id: "retinabox-app",
    title: "RetINaBox — Retinal circuit (compact)",
    desc: "Compact version of the RetINaBox interactive retinal circuit simulator, adapted from the published eNeuro education tool.",
    chapter: "The Retina",
    author: "Stuart Trenholm",
    srcHtml: retinaboxAppHtml,
    // Both RetINaBox variants were merged into the one Vue port, so this entry
    // shares /retinabox. Kept as its own row because the original compact HTML
    // is a distinct artefact the author may still want to compare against.
    vuePath: "/retinabox",
    height: "780px",
    deps: [],
  },
  {
    id: "direction-selectivity",
    title: "Direction selective retinal ganglion cells",
    desc: "Real electrophysiology data showing how direction-selective ganglion cells respond to motion. Scrub through stimulus directions to see spike rasters, polar plots, and tuning curves.",
    chapter: "The Retina",
    author: "Stuart Trenholm",
    srcHtml: dirSelectHtml,
    vuePath: "/direction-selectivity",
    height: "900px",
    deps: ["Google Fonts (IBM Plex)"],
  },
  {
    id: "color-vision",
    title: "Color vision explorer",
    desc: "Explore cone spectral sensitivities, color matching, opponent channels, metamers, and color blindness simulations — all interactive.",
    chapter: "The Retina",
    author: "Stuart Trenholm",
    srcHtml: colorVisionHtml,
    vuePath: "/color-vision",
    height: "1200px",
    deps: [],
  },

  // ── V1 / Visual cortex chapter (Stuart Trenholm) ─────────────────────
  {
    id: "v1-camera",
    title: "What V1 sees — live camera",
    desc: "Point your camera at the world and see what a V1 simple cell would detect: oriented edges via Gabor filters applied in real time.",
    chapter: "Visual Cortex (V1)",
    author: "Stuart Trenholm",
    srcHtml: v1CameraHtml,
    vuePath: "/v1-camera",
    height: "700px",
    deps: [],
  },
  {
    id: "visual-pathway-lesions",
    title: "Visual pathway lesions",
    desc: "Click lesion sites along the visual pathway — from retina to cortex — and see the resulting visual field defect. Includes both anatomical and projection views.",
    chapter: "Visual Cortex (V1)",
    author: "Stuart Trenholm",
    srcHtml: visualLesionsHtml,
    vuePath: "/visual-pathway",
    height: "1000px",
    deps: [],
  },

  // ── Attention chapter (Arjun Krishnaswamy) ───────────────────────────
  {
    id: "sdt",
    title: "Signal Detection Theory",
    desc: "Drag the criterion, adjust d′, and watch the ROC curve respond. Demonstrates how sensitivity and bias are independent.",
    chapter: "Attention & Working Memory",
    author: "Arjun Krishnaswamy",
    srcHtml: sdtHtml,
    vuePath: "/sdt",
    height: "520px",
    deps: [],
  },
  {
    id: "psychometric-function",
    title: "The psychometric function",
    desc: "Scrub stimulus strength along the detection curve and compare a lower threshold, a liberal bias and a high lapse rate: threshold and bias shift the curve alike, and only the false-alarm rate tells them apart.",
    chapter: "Attention & Working Memory",
    author: "Arjun Krishnaswamy",
    srcHtml: psychometricHtml,
    vuePath: "/psychometric-function",
    height: "760px",
    deps: [],
  },
  {
    id: "posner-cueing",
    title: "Posner spatial cueing task",
    desc: "Run a block of 50 trials to measure your own reaction-time cost and benefit for valid versus invalid spatial cues.",
    chapter: "Attention & Working Memory",
    author: "Arjun Krishnaswamy",
    srcHtml: posnerHtml,
    vuePath: "/posner-cueing",
    height: "680px",
    deps: ["Chart.js (CDN)"],
  },
  {
    id: "biased-competition",
    title: "Biased competition model",
    desc: "Visualise how top-down attention biases competition between neural representations. Adjust attention weights and see the effect on population responses.",
    chapter: "Attention & Working Memory",
    author: "Arjun Krishnaswamy",
    srcHtml: biasedCompHtml,
    vuePath: "/biased-competition",
    height: "600px",
    deps: [],
  },
  {
    id: "contrast-response-gain",
    title: "Contrast response & gain modulation",
    desc: "Compare contrast-gain and response-gain models of attention. Adjust parameters to see how attention changes contrast sensitivity curves.",
    chapter: "Attention & Working Memory",
    author: "Arjun Krishnaswamy",
    srcHtml: contrastGainHtml,
    vuePath: "/contrast-response",
    height: "600px",
    deps: [],
  },
  {
    id: "tmt-feature-attention",
    title: "Feature-based attention (TMT)",
    desc: "Treisman's Feature Integration Theory in action: pop-out search vs. conjunction search, and how feature-based attention guides binding.",
    chapter: "Attention & Working Memory",
    author: "Arjun Krishnaswamy",
    srcHtml: tmtHtml,
    vuePath: "/feature-attention",
    height: "700px",
    deps: [],
  },
  {
    id: "corbetta-pet-attention",
    title: "Attention selects visual cortex (Corbetta PET)",
    desc: "The display stays the same; attending to shape, colour or velocity lights up different PET foci over posterior cortex (Corbetta et al., 1990). A spatial mode, labelled conceptual, shifts emphasis to the hemisphere opposite the attended field.",
    chapter: "Attention & Working Memory",
    author: "Arjun Krishnaswamy",
    srcHtml: corbettaPetHtml,
    vuePath: "/corbetta-pet",
    height: "780px",
    deps: [],
  },
  {
    id: "normalization-model",
    title: "Normalization model of attention",
    desc: "Interactive normalization model showing how attention modulates neural responses through divisive normalisation — the unifying computation.",
    chapter: "Attention & Working Memory",
    author: "Arjun Krishnaswamy",
    srcHtml: normModelHtml,
    vuePath: "/normalization-model",
    height: "700px",
    deps: [],
  },
  {
    id: "hillyard-attention-erp",
    title: "Selective attention changes the auditory ERP",
    desc: "Attend to the left or right ear and watch the N1 evoked by the same left-ear tone grow or shrink, after Hillyard and colleagues (1973).",
    chapter: "Attention & Working Memory",
    author: "Arjun Krishnaswamy",
    srcHtml: hillyardHtml,
    vuePath: "/hillyard-erp",
    height: "760px",
    deps: [],
  },

  // ── Foundations of Neuroscience (History) — in-house prototypes ────────
  // Built in Vue from the start (OPENBRAIN-2/5/7), so there is no author
  // HTML to show alongside; the gallery renders the Vue route only.
  {
    id: "case-cabinet",
    title: PENFIELD_TITLE,
    desc: "Pull a patient’s folder from the drawer: the numbered points Penfield stimulated, and what the patient reported. From Penfield and Perot, Brain, 1963.",
    chapter: "Foundations of Neuroscience",
    author: "The Open Brain (prototype)",
    vuePath: "/case-cabinet",
    height: "760px",
    deps: ["gsap"],
  },
  {
    id: "phrenology",
    title: "Phrenology — the skull that mapped the mind",
    desc: "Gall's 27 faculties pinned to the skull. Explore the 2D map here; the 3D skull with the same hotspots lives at /phrenology-3d.",
    chapter: "Foundations of Neuroscience",
    author: "The Open Brain (prototype)",
    vuePath: "/phrenology",
    height: "720px",
    deps: [],
  },
];

/**
 * Group widgets by chapter, preserving catalog order.
 * @returns {{ chapter: string, widgets: Widget[] }[]}
 */
export function widgetsByChapter() {
  const map = new Map();
  for (const w of WIDGETS) {
    if (!map.has(w.chapter)) {
      map.set(w.chapter, []);
    }
    map.get(w.chapter).push(w);
  }
  return Array.from(map, ([chapter, widgets]) => ({ chapter, widgets }));
}
