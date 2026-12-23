<script setup>
/*
 * RailPart — one part of a breakout box read sideways (OPENBRAIN-163, 187,
 * 194; the format is helper/exploreRail.js's, which cuts a box into parts).
 *
 * A part is its pictures first, then its text in columns as tall as the
 * track. Each picture shows once, at the start (Stuart, 12 Nov: "just show
 * the image … once, first, and then not at the end"): the paragraphs'
 * figures are drawn here, never again in the text (SectionComp leaves them
 * out of a rail's paragraphs). An Explore part's own picture
 * (content.explore.image) leads too, unless a figure already shows that
 * file (the rete mirabile's card image is Figure C's).
 *
 * A picture here is just the picture (Stuart, 14 Nov; OPENBRAIN-194): the
 * image as large as the track allows, its label and title under it
 * (OPENBRAIN-83), and a button that opens it full screen, where its legend
 * is. No legend and no Legend
 * control on the track; a figure of two or three images shows them all,
 * with no thumbnails, play/pause or view-all (RailFigure, for the figures
 * helper/railFigure.js can draw as plates). Anything else, a video or a
 * larger set, is still the figure shell's (IllustrationInline), with its
 * Legend control left out.
 *
 * Two layouts, by the box's mode (BreakoutBox provides it as exploreRail):
 * on the pinned "track" a picture is a column of its own beside the text,
 * and picture and text are each centred in the track's height; on the
 * phone's "swipe" track every picture and every column of text is a page
 * as wide as the track, and the track snaps from page to page. There the
 * text leads and the pictures follow (OPENBRAIN-210; Figma 3889:29894 reads
 * epilepsy, bust, humours, woodcut, diagram): the order is the DOM's, not a
 * CSS order, so a screen reader hears what a swipe shows.
 */
import { computed, inject, unref } from "vue";
import IllustrationInline from "@/components/chapter/Illus/IllustrationInline.vue";
import RailFigure from "./RailFigure.vue";
import { imageUrl } from "@/editor/media.mjs";
import { useFigureRecords } from "@/composables/useFigureSources";
import { figureImages } from "@/helper/figureCycle";
import {
  platesAreFigures,
  railFigureLabel,
  railPlatesOf,
} from "@/helper/railFigure";

const props = defineProps({
  /** { id, title, explore } from railLayoutOf (title: an Explore part's). */
  part: { type: Object, required: true },
  /** The animation ids of the figures to draw, in reading order. */
  figures: { type: Array, default: () => [] },
  /** An Explore part's own picture: { src, alt }. */
  image: { type: Object, default: null },
  /** That picture's legend. */
  legend: { type: String, default: "" },
  /** Its place in the box, for an unnamed part's accessible name. */
  index: { type: Number, default: 0 },
  count: { type: Number, default: 1 },
});

const boxRail = inject("exploreRail", null);
const mode = computed(() => unref(boxRail) || "track");

/* Each figure as the track draws it: plates (RailFigure) for an image
   figure of up to three stills, else the figure shell. */
const records = useFigureRecords(() => props.figures);
const drawn = computed(() =>
  props.figures.map((id, i) => {
    const record = records.value[i] || null;
    const plates = railPlatesOf(record);
    const own = platesAreFigures(plates);
    return plates
      ? {
          id,
          plates,
          label: own ? "" : railFigureLabel(record),
          title: own ? "" : record.title || "",
          caption: record.caption || record.description || "",
        }
      : { id, plates: null };
  })
);
/* The Explore picture, unless one of the figures is that same file. */
const picture = computed(() => {
  const src = props.image?.src ? imageUrl(props.image.src) : "";
  if (!src) return null;
  const shown = records.value.some((record) =>
    figureImages(record).some((image) => imageUrl(image.src) === src)
  );
  return shown
    ? null
    : [{ src, alt: props.image.alt || "", caption: props.legend }];
});
/* The box opens on a still title card that shows its lead picture
   (BreakoutBox provides railLeadOnCard, OPENBRAIN-77): the first part then
   leaves that plate out, so the picture is not on the card and again right
   after it. It is kept as a figure nobody sees (`onCard`), which is what
   the card's expand button opens: the full-screen view, with its legend. */
const leadOnCard = inject("railLeadOnCard", null);
const onCard = computed(() => {
  if (props.index !== 0 || !unref(leadOnCard)) return null;
  if (picture.value)
    return { own: true, images: picture.value, name: props.part.title };
  const fig = drawn.value[0];
  if (!fig?.plates) return null;
  return {
    own: false,
    images: [fig.plates[0]],
    label: fig.label || railFigureLabel(fig.plates[0]),
    title: fig.title || fig.plates[0].title || "",
    caption: fig.caption,
  };
});
const shownPicture = computed(() => (onCard.value?.own ? null : picture.value));
const shownFigures = computed(() => {
  if (!onCard.value || onCard.value.own) return drawn.value;
  const [first, ...rest] = drawn.value;
  const left = first.plates.slice(1);
  return left.length ? [{ ...first, plates: left }, ...rest] : rest;
});
const pictures = computed(
  () => shownFigures.value.length + (shownPicture.value ? 1 : 0)
);
/* Every image the part shows. Two or more want the room: the text beside
   them is then one column wide, not two. */
const plates = computed(
  () =>
    (shownPicture.value ? 1 : 0) +
    shownFigures.value.reduce((sum, fig) => sum + (fig.plates?.length || 1), 0)
);

/* The part's blocks in the order they are read: pictures first on the
   track, the text first on a phone's pages. */
const blocks = computed(() =>
  mode.value === "swipe" ? ["text", "figures"] : ["figures", "text"]
);

const titleId = computed(() => `rail-part-title-${props.part.id}`);
const label = computed(() =>
  props.part.title ? undefined : `Part ${props.index + 1} of ${props.count}`
);
</script>

<template>
  <!-- A div, not a <section>: the reader gives every section in
       .chapter-reader a full screen's height (index.css). -->
  <div
    class="rp"
    :class="[
      `rp--${mode}`,
      {
        'rp--explore': part.explore,
        'rp--no-picture': !pictures,
        'rp--pictures': plates > 1,
        'rp--screen': part.screen,
      },
    ]"
    :style="{
      '--rail-figures': pictures,
      transform: 'translate3d(var(--rail-visual-offset, 0px), 0, 0)',
    }"
    data-rail-part
    :data-rail-screen="part.screen ? '' : undefined"
    :data-explore="part.explore ? part.id : undefined"
    role="group"
    :aria-labelledby="part.title ? titleId : undefined"
    :aria-label="label"
  >
    <!-- The picture the box's title card shows: not on the track, but
         here for the card's expand button (its full-screen view). -->
    <RailFigure
      v-if="onCard"
      class="rp-on-card"
      data-rail-card-figure
      :images="onCard.images"
      :label="onCard.label"
      :title="onCard.title"
      :caption="onCard.caption"
      :name="onCard.name"
    />
    <template v-for="block in blocks" :key="block">
      <template v-if="block === 'figures'">
        <RailFigure
          v-if="shownPicture"
          class="rp-figure rp-picture"
          data-rail-figure
          :images="shownPicture"
          :name="part.title"
        />
        <template v-for="fig in shownFigures" :key="fig.id">
          <RailFigure
            v-if="fig.plates"
            class="rp-figure"
            data-rail-figure
            :data-rail-figure-id="fig.id"
            :label="fig.label"
            :title="fig.title"
            :images="fig.plates"
            :caption="fig.caption"
          />
          <div
            v-else
            class="rp-figure rp-figure--shell"
            data-rail-figure
            :data-rail-figure-id="fig.id"
          >
            <IllustrationInline :animation-id="fig.id" />
          </div>
        </template>
      </template>
      <div v-else-if="part.screen" class="rp-screen" :aria-label="part.title">
        <h3 :id="titleId" class="sr-only">{{ part.title }}</h3>
        <slot />
      </div>
      <div
        v-else
        class="rp-text"
        :class="{ 'rp-text--titled': !!part.title }"
        data-rail-columns
      >
        <h3 v-if="part.title" :id="titleId" class="rp-title">
          {{ part.title }}
        </h3>
        <slot />
      </div>
    </template>
  </div>
</template>

<style scoped>
.rp--screen {
  flex: none;
  width: var(--rail-view, 100cqw);
  min-width: 0;
}
.rp-screen {
  width: 100%;
  height: 100%;
  min-height: 0;
  overflow: hidden;
}
.rp-screen > :deep(span) {
  display: contents;
}
.rp--swipe.rp--screen {
  width: 100cqw;
}
/* ── On the pinned track (from the two-column breakpoint) ────────────────
   Every box uses the same responsive text measure; a part can continue
   beyond the view and the rail's next stop brings the rest into view.
   --rail-fit is how many columns the initial block balances across. The
   picture budget still leaves room for the text beside it, and the track
   measures the real picture widths for its total travel. */
.rp {
  --rail-fit: 1;
  /* A picture's column until the track has sized it to its image
     (fitRailFigures: --rp-figure-w), and a shell figure's always. */
  --rail-figure: clamp(15rem, 22cqw, 26rem);
  --rail-col-gap: 3rem;
  --rail-lead: 0px; /* a later part's divider and the room after it */
  /* The least a column of text beside a picture is left with: about 28
     characters of the box's text. */
  --rail-col-floor: 19rem;
  /* The most a picture may be wide: what the view has once --rail-fit
     columns of that least width are beside the part's pictures. */
  --rail-figure-max: clamp(
    15rem,
    calc(
      (
          var(--rail-view, 100cqw) - var(--rail-lead) - var(--rail-fit) *
            (var(--rail-col-floor) + var(--rail-col-gap)) + var(--rail-col-gap)
        ) /
        max(1, var(--rail-figures, 1)) - var(--rail-col-gap)
    ),
    52rem
  );
  /* The pictures and the gaps after them (none: minus the one gap). The
     track measures the real thing once the pictures are sized. */
  --rail-figures-w: calc(
    var(--rail-figures, 0) * (var(--rail-figure) + var(--rail-col-gap)) -
      var(--rail-col-gap)
  );
  /* Never wider than a comfortable line (36rem is about 58 characters of
     the box's text); where one column would be, a second one shows in
     part instead. */
  /* One reading measure across every box, independent of image widths.
     fitRailColumns adds whole columns when the text needs more room. */
  --rail-col: clamp(19rem, 40cqw, 35rem);
  display: flex;
  gap: var(--rail-col-gap);
  height: 100%;
  margin: 0;
  padding: 0;
  color: inherit;
}
@container (min-width: 1150px) {
  .rp:not(.rp--pictures) {
    --rail-fit: 2;
  }
}
@container (min-width: 2050px) {
  .rp:not(.rp--pictures) {
    --rail-fit: 3;
  }
}
.rp-figure {
  flex: none;
  width: var(--rp-figure-w, var(--rail-figure));
  max-width: var(--rail-figure-max);
  height: 100%;
  min-height: 0;
  margin: 0;
  /* clip, not hidden: a clipped box is not a scroll container, so the
     label of a set of plates can stay in view on the phone's track. */
  overflow: hidden;
  overflow: clip;
}
.rp > .rp-on-card {
  display: none;
}
/* A labelled picture is never narrower than its label needs. */
.rp-figure:not(.rp-picture) {
  min-width: min(13rem, var(--rail-figure-max));
}

/* A figure the shell draws (a video, a larger set). Inline it normally
   bleeds to the phone's viewport and leaves room above and below it in the
   prose; here it is the part's column, centred in the track's height. Its
   images fit the track under the toolbar. */
.rp-figure--shell {
  display: flex;
  flex-direction: column;
  justify-content: center;
}
.rp-figure :deep(.illu-inline) {
  margin: 0;
}
.rp-figure :deep(.fig-shell--inline) {
  width: 100%;
  min-width: 0;
  margin-inline: 0;
}
/* The figure's name goes under its picture, as in the figure pane and as
   RailFigure has it (OPENBRAIN-83). */
.rp-figure :deep(.fig-shell--inline .fig-toolbar) {
  order: 1;
  padding: 0.75rem 0 0;
}
/* A gallery uses the same bottom row as a plate, including its folded
   legend and credit details (OPENBRAIN-88). */
.rp-figure :deep(.fig-legend-row) {
  padding: 0;
}
.rp-figure :deep(.fig-toolbar .fig-legend-btn) {
  grid-column: 4;
  grid-row: 1;
}
/* What gives in a shell figure taller than the track: a single image, or
   a gallery's stage box (its image fits inside it). Fitted by
   fitRailFigures (--rp-img-max); until then, a guess at the toolbar. The
   extra .rp outranks FigureImages' own flow rules whichever loads last. */
.rp .rp-figure :deep(.figimg-stage:not(.figimg-stage--gallery) .figimg-img) {
  width: 100%;
  max-height: var(--rp-img-max, calc(100cqh - 6rem));
  object-fit: contain;
  object-position: center;
}
.rp .rp-figure :deep(.figimg-stage--gallery) {
  max-height: var(--rp-img-max, calc(100cqh - 12rem));
}
/* A video on its own (a YouTube poster) sizes from its frame here: the
   flow stage has no height of its own to lay the player over. */
.rp .rp-figure :deep(.figimg-stage:not(.figimg-stage--gallery) .figimg-player) {
  position: relative;
  inset: auto;
  height: auto;
}

/* As wide as the columns the view fits, the text balanced across them (a
   short extract becomes two even columns, not one and a blank); a longer
   one fills them and carries on to the right. The track then makes the
   block as tall as its text (fitRailColumns), and it is centred here: the
   balanced columns are shorter than the track, and hung from its top they
   looked unfinished (Stuart, 14 Nov). */
.rp-text {
  flex: none;
  align-self: center;
  width: calc(
    var(--rail-fit) * (var(--rail-col) + var(--rail-col-gap)) -
      var(--rail-col-gap)
  );
  height: 100%;
  column-width: var(--rail-col);
  column-gap: var(--rail-col-gap);
  column-fill: balance;
  /* No column starts or ends on a paragraph's single line. */
  orphans: 2;
  widows: 2;
}
/* Text short enough for one column stays one column (fitRailColumns). */
.rp-text[data-rail-fill="auto"] {
  column-fill: auto;
}
/* A short paragraph is not broken over two columns (fitRailColumns). */
.rp-text :deep([data-rail-whole]) {
  break-inside: avoid;
}
.rp-title {
  margin: -0.2em 0 1rem; /* its cap height level with the picture's top */
  padding: 0; /* the global h3 rule adds some */
  font-family: var(--font-body);
  font-size: clamp(1.35rem, 1.8vw, 1.75rem);
  font-weight: 500;
  line-height: 1.25;
  text-wrap: balance;
  break-after: avoid;
}
/* A subsection starts a column of its own. */
.rp-text :deep(.subT),
.rp-text :deep(.subChapter) {
  break-before: column;
}
/* An extract in a column: no narrower than the column, ragged right
   (justified lines this short open rivers), and kept whole, so its rule
   is never a stripe broken over two columns. */
.rp-text :deep(blockquote) {
  max-width: none;
  margin-inline: 0;
  text-align: left;
  break-inside: avoid;
}
/* An Explore part that is one long extract (Hippocrates) is set as the
   text: no rule at all, since it has to break over columns. */
.rp--explore .rp-text :deep(blockquote) {
  margin: 0;
  padding: 0;
  border: 0;
  font-size: inherit;
  line-height: inherit;
  color: inherit;
  break-inside: auto;
}
/* Anything else that draws a picture in the text stays whole in its
   column, no taller than it. */
.rp-text :deep(img) {
  max-width: 100%;
  max-height: 60cqh;
  object-fit: contain;
  break-inside: avoid;
}

/* ── Pictures as drawn, on the pinned track (OPENBRAIN-211) ──────────────
   Maura's Descartes frames: 74px between a picture and the text beside
   it (the part's rail gap, never under the old 3rem), and a figure of
   plates as wide as the track shows at most, so the track fits the
   pictures to the screen (fitPlates) and not to the room a text column
   would leave. The text follows in the same part and the track scrolls
   on to it. */
.rp--track {
  gap: max(var(--rail-gap, 0px), var(--rail-col-gap));
}
.rp--track .rp-figure:not(.rp-figure--shell) {
  /* What the track shows when the part is at its stop, less 40px at the
     right and the part's own lead: Maura's two-picture frame runs to 40px
     from the edge with nothing of the next part showing. */
  max-width: calc(
    100cqw - var(--rail-lead, 0px) - clamp(1.5rem, 2.8vw, 2.5rem)
  );
}

/* ── On the phone's swipe track (OPENBRAIN-210) ───────────────────────────
   Figma 3889:29926 / 29947 / 30013. Every picture and every column of text
   is a whole page exactly the track's width, so the track's snap points
   (BreakoutBox, one per page) fall on every one of them, and the box's bar
   lies over the foot of each (--bx-bar-h). A page of text: the part's title
   in Plex Sans SemiBold 24/28.8, centred, 62px down (and again on each page
   the part runs on to: fitSwipeText copies it), the body 15/23.7 Regular on
   24px gutters from 160px down (88px for a part with no title), no
   hyphenation, and a foot that clears the bar. The columns are the text's
   pages: no page is left with a few stray lines (fitSwipeText evens them out
   with --rp-extra, negative; OPENBRAIN-74). */
.rp--swipe {
  --rp-gutter: 24px;
  --rp-top: 88px;
  --rp-foot: calc(var(--bx-bar-h, 71px) + 20px);
  gap: 0;
}
@media (max-height: 700px) {
  .rp--swipe {
    --rp-top: 72px;
  }
}
.rp--swipe .rp-figure {
  min-width: 0;
  max-width: none;
  overflow: visible;
}
.rp--swipe .rp-figure--shell {
  box-sizing: border-box;
  width: 100cqw;
  padding: 0 var(--rp-gutter) var(--bx-bar-h, 71px);
}
.rp--swipe .rp-text--titled {
  --rp-top: 160px;
}
@media (max-height: 700px) {
  .rp--swipe .rp-text--titled {
    --rp-top: 128px;
  }
}
.rp--swipe .rp-text {
  position: relative;
  box-sizing: content-box;
  align-self: flex-start;
  width: calc(100cqw - 2 * var(--rp-gutter));
  height: calc(100% - var(--rp-top) - var(--rp-foot) + var(--rp-extra, 0px));
  margin-top: var(--rp-top);
  padding: 0 var(--rp-gutter);
  column-width: calc(100cqw - 2 * var(--rp-gutter));
  column-gap: calc(2 * var(--rp-gutter));
  column-fill: auto;
  font-family: var(--font-body);
  font-size: var(--ui-size-15);
  font-weight: 400;
  line-height: 1.58; /* 23.7px */
  letter-spacing: 0; /* the page's inherited tracking is for the column */
  hyphens: none;
  -webkit-hyphens: none;
  color: var(--bx-ink, #fff);
}
.rp--swipe .rp-title,
.rp--swipe .rp-text :deep(.rp-title--repeat) {
  position: absolute;
  top: calc(62px - var(--rp-top));
  left: var(--rp-gutter);
  width: calc(100cqw - 2 * var(--rp-gutter));
  margin: 0;
  font-size: 1.5rem;
  font-weight: 600;
  line-height: 1.2; /* 28.8px */
  letter-spacing: 0;
  text-align: center;
  text-wrap: balance;
}
/* The same title on a page the part runs on to: page n is n track widths
   along (set by fitSwipeText as --rp-page). */
.rp--swipe .rp-text :deep(.rp-title--repeat) {
  left: calc(var(--rp-gutter) + var(--rp-page, 1) * 100cqw);
}
/* The body is set as the design's text, whatever it is made of: an
   extract's medium weight, justified measure and chapter colour (index.css)
   give way to plain white body copy. */
.bx--swipe .rp.rp--swipe .rp-text :deep(.P),
.bx--swipe .rp.rp--swipe .rp-text :deep(p),
.bx--swipe .rp.rp--swipe .rp-text :deep(blockquote) {
  font-size: inherit;
  font-weight: 400;
  line-height: inherit;
  letter-spacing: 0;
  hyphens: none;
  -webkit-hyphens: none;
  text-align: left;
  color: var(--bx-ink, #fff);
}
.bx--swipe .rp.rp--swipe .rp-text :deep(blockquote) {
  margin: 0;
  padding: 0;
  border: 0;
  max-width: none;
}
/* A widget's page keeps its working area clear of the bar. */
.rp--swipe .rp-screen {
  box-sizing: border-box;
  padding-bottom: var(--bx-bar-h, 71px);
}

/* On paper there is no sideways: the pictures, then the text in two
   columns as long as it needs (the sizes script set for the screen are
   overridden). */
@media print {
  .rp {
    display: block;
    height: auto;
  }
  .rp-figure {
    width: auto !important;
    max-width: 24rem;
    height: auto;
    margin-bottom: 1rem;
  }
  .rp-text {
    width: auto !important;
    height: auto !important;
    padding: 0;
    column-width: auto;
    column-count: 2;
  }
}
</style>
