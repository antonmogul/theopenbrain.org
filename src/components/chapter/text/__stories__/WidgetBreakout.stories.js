import WidgetBreakoutComponent from "../WidgetBreakout.vue";
import { chapterFrame } from "../../__stories__/chapterFixtures";
import blocks from "@/__tests__/fixtures/retinaWidgetBlocks.json";
import { loadWidgetHtml } from "@/widgets/uploads";
import { transformParagraph } from "@/composables/chapterTransform.mjs";
const placement = (id) =>
  transformParagraph({
    content: { blocks: [blocks.find((b) => b.placementId === id)] },
  }).widget;
import { STAGE_LAYER_ID } from "@/helper/stageLayer";

const uploadedStory = (slug) => ({
  api: {
    widget_uploads: async () => [
      {
        slug,
        title:
          slug === "retina-color-vision"
            ? "Colour vision"
            : slug === "retina-retinabox"
              ? "RetINaBox"
              : "Direction selectivity",
        ramp: "perc",
        html: await loadWidgetHtml(slug),
      },
    ],
  },
});

export default {
  title: "Chapter/Text/WidgetBreakout",
  parameters: { layout: "fullscreen" },
};

/* The prose column at roughly its 1440px width, on the reader's background. */
const proseFrame = (Component) =>
  chapterFrame(Component, {
    template: `
      <div style="padding:40px 24px;background:rgb(var(--color-bg));min-height:480px;">
        <div style="max-width:640px;margin:0 auto;font-family:var(--font-body);color:rgb(var(--color-ink));">
          <p style="line-height:1.6;margin:0 0 1rem;">One of the first written accounts of color blindness comes from John Dalton – of atomic theory fame – at the end of the 18th century, describing his own inability to tell certain colours apart.</p>
          <StoryComponent v-bind="args" />
          <p style="line-height:1.6;margin:1rem 0 0;">Object motion sensitivity: An important task of the visual system is to separate object from background.</p>
        </div>
      </div>`,
  });

export const BreakoutCard = {
  args: {
    placement: {
      placementId: "retina-color-vision",
      widgetId: "color-vision",
      kind: "breakout",
      title: "Colour vision starts in the retina",
      blurb:
        "Work from the electromagnetic spectrum down to cone opponency: how three pigment classes, and their overlap, become the colours we see.",
      route: "/color-vision",
    },
  },
  render: proseFrame(WidgetBreakoutComponent),
};

export const InlineStage = {
  args: {
    placement: {
      placementId: "retina-retinabox",
      widgetId: "retinabox",
      kind: "inline",
      title: "RetINaBox — build a retinal circuit",
      blurb:
        "Wire photoreceptors, bipolar and ganglion cells yourself and watch how the circuit turns a light stimulus into spikes.",
      route: "/retinabox",
    },
  },
  render: proseFrame(WidgetBreakoutComponent),
};

/*
 * The reader's geometry around an inline stage (OPENBRAIN-37): a right-pinned
 * prose column that clips its horizontal overflow, a full-width stage layer
 * beside it, and the card inside the column. At ≥1300px the stage teleports
 * into the layer and spans the frame; below that it stays in the column.
 * Resize the canvas across 1300px to watch it move.
 */
const readerFrame = (Component) =>
  chapterFrame(Component, {
    template: `
      <div style="position:relative;min-height:640px;background:rgb(var(--color-bg));">
        <div style="position:absolute;inset:0 auto 0 0;width:calc(100% - var(--reader-prose-w));display:grid;place-items:center;font-family:var(--font-mono);font-size:12px;color:rgb(var(--color-mute));">
          figure pane
        </div>
        <div id="${STAGE_LAYER_ID}" style="position:absolute;top:0;left:0;width:100%;height:0;overflow:visible;pointer-events:none;z-index:45;"></div>
        <div style="position:relative;margin-left:calc(100% - var(--reader-prose-w));width:var(--reader-prose-w);overflow-x:clip;padding:40px 3.75rem 40px 3.125rem;border-left:1px solid rgb(var(--color-ink));background:rgb(var(--color-paper));font-family:var(--font-body);color:rgb(var(--color-ink));">
          <p style="line-height:1.6;margin:0 0 1rem;">Amacrine cells shape the timing and selectivity of ganglion-cell responses; the circuit below lets you wire one yourself.</p>
          <StoryComponent v-bind="args" />
          <p style="line-height:1.6;margin:1rem 0 0;">Rod and cone pathways: the two photoreceptor classes feed the inner retina through distinct bipolar cells.</p>
        </div>
      </div>`,
  });

export const InlineStageFullBleed = {
  args: InlineStage.args,
  render: readerFrame(WidgetBreakoutComponent),
};

/*
 * A full-screen inline widget (OPENBRAIN-147): the History chapter's
 * phrenology skull, as the DB block places it (inline, the placement id of
 * the code placement that carries `fullScreen`). From 1300px the band is
 * one screen below the top bar, the skull fills it, and a 45vh room after
 * it is the scroll pause; below that it is the ordinary band.
 */
export const FullScreenBand = {
  args: {
    placement: {
      placementId: "foundations-phrenology",
      widgetId: "phrenology",
      kind: "inline",
      title: "Explore phrenology",
      blurb:
        "Click on different parts of the skull to explore Gall and Spurzheim's model of localization of brain function.",
      credit: "Interactive by The Open Brain",
      route: "/phrenology",
    },
  },
  globals: { chapter: "fund" },
  render: readerFrame(WidgetBreakoutComponent),
};

/* Attention (OPENBRAIN-34). Placed inline since OPENBRAIN-37; this is the
   card as it looks in the modal-only breakout form for comparison. */
export const AttentionBreakout = {
  args: {
    placement: {
      placementId: "attention-posner-cueing",
      widgetId: "posner-cueing",
      kind: "breakout",
      title: "Run the Posner cueing task",
      blurb:
        "Valid, invalid and neutral cues, your own reaction times: see why a cue at the target's location speeds detection and an invalid one slows it.",
      credit: "Interactive by Arjun Krishnaswamy",
      route: "/posner-cueing",
    },
  },
  render: proseFrame(WidgetBreakoutComponent),
};

/* Attention (OPENBRAIN-215): the two designs that used to be "Coming soon"
   cards, as the chapter's blocks leave them once the uploads are published
   (credit without "Build: to come"). The database is not updated until the
   migrations are pushed, so the story supplies the uploads. The story smoke
   allows no outside request, so the Google Fonts links are left out here
   (the widgets name fallback faces); the real chapter still loads them. */
const withoutWebFonts = (html) =>
  html.replace(/<link[^>]*fonts\.(?:googleapis|gstatic)\.com[^>]*>\s*/g, "");
const attentionUpload = (slug, title) => ({
  api: {
    widget_uploads: async () => [
      {
        slug,
        title,
        ramp: "lear",
        status: "published",
        html: withoutWebFonts(await loadWidgetHtml(slug)),
      },
    ],
  },
});
export const AttentionHemispatialNeglect = {
  args: {
    placement: {
      placementId: "attention-hemispatial-neglect",
      widgetId: "upload:attn-hemispatial-neglect",
      kind: "inline",
      title: "Hemispatial neglect",
      blurb:
        "After right parietal damage, patients ignore the left side of space: asked to copy a clock…",
      credit: "Design: Malpeso Studio",
    },
  },
  parameters: attentionUpload(
    "attn-hemispatial-neglect",
    "Hemispatial neglect"
  ),
  globals: { chapter: "lear" },
  render: proseFrame(WidgetBreakoutComponent),
};
export const AttentionTopDownBottomUp = {
  args: {
    placement: {
      placementId: "attention-top-down-bottom-up",
      widgetId: "upload:attn-top-down-bottom-up",
      kind: "inline",
      title: "Bottom up vs. Top down attention",
      blurb:
        "Attention can be captured from the bottom up, by a salient stimulus, or directed from the …",
      credit: "Design: Malpeso Studio",
    },
  },
  parameters: attentionUpload(
    "attn-top-down-bottom-up",
    "Bottom-up vs. top-down attention"
  ),
  globals: { chapter: "lear" },
  render: proseFrame(WidgetBreakoutComponent),
};

/* Foundations (OPENBRAIN-35): an in-house prototype, no author HTML. */
export const FoundationsBreakout = {
  args: {
    placement: {
      placementId: "foundations-case-cabinet",
      widgetId: "case-cabinet",
      kind: "breakout",
      title: "Penfield’s case files — what stimulation brought back",
      blurb:
        "Pull a patient’s folder from the drawer: the numbered points Penfield stimulated, and what the patient reported. From Penfield and Perot, Brain, 1963.",
      credit: "Interactive by The Open Brain",
      route: "/case-cabinet",
    },
  },
  render: proseFrame(WidgetBreakoutComponent),
};

export const UnavailableWidget = {
  args: {
    placement: {
      placementId: "future-widget",
      widgetId: "not-ported-yet",
      kind: "inline",
      title: "Normalization model of attention",
      blurb: "Held back at the author's request while the model is revised.",
      credit: "Arjun Krishnaswamy",
      route: "",
    },
  },
  render: proseFrame(WidgetBreakoutComponent),
};

// The live Retina placements, including the click-to-load launch screen.
export const RetinaColourVision = {
  parameters: uploadedStory("retina-color-vision"),
  args: {
    placement: placement("retina-color-vision"),
  },
  render: readerFrame(WidgetBreakoutComponent),
};
export const RetinaDirectionSelectivity = {
  parameters: uploadedStory("retina-direction-selectivity"),
  args: {
    placement: placement("retina-direction-selectivity"),
  },
  render: readerFrame(WidgetBreakoutComponent),
};
export const RetINaBoxLaunch = {
  parameters: uploadedStory("retina-retinabox"),
  args: {
    placement: placement("retina-retinabox"),
  },
  render: readerFrame(WidgetBreakoutComponent),
};
