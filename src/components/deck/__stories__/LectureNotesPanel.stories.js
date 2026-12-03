/*
 * Deck/LectureNotesPanel — the student's notes beside a lecture's slides
 * (OPENBRAIN-59): one note per slide, saved as it is typed, with the place
 * in the book the slide came from. The panel owns no data; the story holds
 * the text.
 */
import { ref } from "vue";
import LectureNotesPanel from "../LectureNotesPanel.vue";

const render = (args) => ({
  components: { LectureNotesPanel },
  setup() {
    const text = ref(args.modelValue);
    const index = ref(args.index);
    return { args, text, index };
  },
  template: `
    <div style="width:min(380px,100%);height:640px;border:1px solid rgb(var(--color-line))">
      <LectureNotesPanel
        v-bind="args"
        v-model="text"
        :index="index"
        @go="index = $event"
      />
    </div>`,
});

export default {
  title: "Deck/LectureNotesPanel",
  component: LectureNotesPanel,
  parameters: { layout: "padded" },
  render,
  argTypes: {
    state: {
      control: "select",
      options: ["", "pending", "saving", "saved", "error"],
    },
    lecture: { control: "object" },
    slide: { control: "object" },
    source: { control: "object" },
    noted: { control: "object" },
  },
  args: {
    lecture: { title: "Retina, week 3", heldOn: "2026-12-03" },
    slide: { id: "s-rods", label: "Rods" },
    index: 2,
    count: 6,
    modelValue: "Rods saturate in daylight, so day vision is all cones.",
    state: "saved",
    error: "",
    signedIn: true,
    source: {
      chapter: "The Retina",
      section: "Photoreceptors",
      to: { path: "/chapter/2/the-retina", hash: "#rods" },
    },
    noted: [false, false, true, false, true, false],
    maxLength: 20000,
  },
};

/** Signed in, a saved note on a slide made from the book. */
export const Default = {};

/** Nothing written on this slide yet. */
export const Empty = { args: { modelValue: "", state: "", noted: [] } };

/** Anyone with the link sees the slides; notes need a sign-in. */
export const SignedOut = { args: { signedIn: false, modelValue: "" } };

/** The save failed: the text stays and can be sent again. */
export const SaveFailed = {
  args: { state: "error", error: "Not saved. Check your connection." },
};

/** A slide of the teacher's own: its note has no place in a chapter. */
export const OwnSlide = {
  args: { source: null, slide: { id: "s-own", label: "Week 3 recap" } },
};
