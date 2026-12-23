/*
 * Chapter/Text/SwipeBar — the one bar over the foot of a breakout box on a
 * phone (OPENBRAIN-210; Maura's mobile board, Figma 3889:29894). It lies
 * over the page: 3px of progress, one segment per page, then two round
 * arrows and, on a figure's page, its caption, which opens the legend
 * upward over the picture. The grounds here stand in for the page.
 */
import SwipeBar from "../SwipeBar.vue";

const page = (ground) => (args) => ({
  components: { SwipeBar },
  setup: () => ({ args }),
  template: `
    <div data-chapter="fund" class="chapter-reader" style="position:relative;width:min(390px,100%);height:420px;overflow:hidden;background:${ground};">
      <SwipeBar v-bind="args" />
    </div>`,
});

export default {
  title: "Chapter/Text/SwipeBar",
  component: SwipeBar,
  parameters: { layout: "centered" },
  args: { segments: 6, current: 2, atFirst: false, atLast: false },
  render: page("#1c1c1c"),
};

/** A page of text: progress and the two arrows. */
export const TextPage = {};

/** The first page: Previous goes back to the cover. */
export const FirstPage = { args: { current: 0, atFirst: true } };

/** A figure's page: the caption beside the arrows (tap it for the legend). */
export const Figure = {
  args: {
    current: 3,
    caption: {
      label: "FIG 03",
      name: "Bust of Hippocrates",
      legend:
        "Bust of Hippocrates from the British Museum. Source: The Wellcome Collection.",
    },
  },
  render: page("#000"),
};

/** A figure with no number in the data keeps to its name; one with no
 *  legend has no chevron. */
export const FigureWithoutLegend = {
  args: { current: 3, caption: { label: "", name: "Bust of Hippocrates" } },
  render: page("#000"),
};

/** Over a white page the bar reads as mid-grey. */
export const OnWhite = {
  args: {
    current: 4,
    caption: {
      label: "FIG A",
      name: "The four humors",
      legend: "The link between the four humors and the four elements.",
    },
  },
  render: page("#fff"),
};

/** The last page: Next is a down arrow, "Continue reading". */
export const LastPage = { args: { current: 5, atLast: true } };
