import { computed, provide } from "vue";
import WidgetSlide from "../WidgetSlide.vue";
import { DECK_WIDGET } from "@/data/decks/widget";
import { renderSlide } from "../../__stories__/slideFrame";

export default {
  title: "Dashboard/Decks/WidgetSlide",
  component: WidgetSlide,
  args: {
    widgetId: "upload:slide-demo",
    title: "A changing signal",
    eyebrow: "Figure 1",
    caption: "Press Change signal to change the drawing.",
  },
  parameters: {
    api: {
      "widget_uploads?": [
        {
          slug: "slide-demo",
          status: "published",
          ramp: "perc",
          html: '<canvas id="c" width="800" height="400"></canvas><button onclick="draw()">Change signal</button><script>let n=0;function draw(){let x=document.querySelector("canvas").getContext("2d");x.fillStyle=++n%2?"#39D8BA":"#8D4CF6";x.fillRect(0,0,800,400)}draw()</script>',
        },
      ],
    },
  },
  render: renderSlide(WidgetSlide),
};
export const Still = {};
export const Live = {
  decorators: [
    () => ({
      setup() {
        provide(
          DECK_WIDGET,
          computed(() => ({ active: true, returnFocus() {} }))
        );
      },
      template: "<story />",
    }),
  ],
};
export const Full = { ...Live, args: { full: true } };
export const Missing = {
  ...Live,
  parameters: { api: { "widget_uploads?": [] } },
};
