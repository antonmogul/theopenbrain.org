/*
 * Deck/Slides/ImageSlide — One picture shown whole (OPENBRAIN-58): a figure
 * from the book with its title and legend, or a teacher's own slide filling
 * the canvas. "Add from chapter" and "Upload slide" make these.
 */
import ImageSlide from "../ImageSlide.vue";
import { renderSlide } from "../../__stories__/slideFrame.js";

export default {
  title: "Deck/Slides/ImageSlide",
  component: ImageSlide,
  parameters: { layout: "padded" },
  render: renderSlide(ImageSlide),
};

/** A figure from the Retina, as the picker makes it. */
export const Figure = {
  args: {
    eyebrow: "Figure 18",
    title: "Color opponency",
    caption:
      "Stare at the cross for 30 seconds, then close your eyes or look at a white wall and notice how the colours change.",
    credit: "The Open Brain, The Retina",
    image: {
      src: "/publicAssets/images/illuImages/animationColorOpponency.png",
      alt: "A coloured square with a cross at its centre.",
    },
  },
};

/** A figure with no still (an animation or a widget): the placeholder says where to find it. */
export const NoStill = {
  args: {
    eyebrow: "Figure 2",
    title: "Eye structure",
    image: {
      src: "",
      alt: "Eye structure",
      placeholder: "Animated figure: open it in the chapter",
    },
  },
};

/** A teacher's own slide, uploaded as a picture. */
export const FullPicture = {
  args: {
    full: true,
    title: "Week 3 recap",
    image: {
      src: "/publicAssets/images/illuImages/animationColorOpponency.png",
      alt: "Week 3 recap",
    },
  },
};
