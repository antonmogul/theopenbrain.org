/*
 * Dashboard/ChapterEditor/MediaPicker — pick an image to insert, or a
 * paragraph's figure, from the media library (OPENBRAIN-61).
 */
import MediaPicker from "../MediaPicker.vue";

const media = [
  {
    id: "img-1",
    title: "Starburst amacrine cell",
    media_type: "image",
    image_file_url: "GABAergic",
  },
  {
    id: "anim-1",
    title: "Lateral organization",
    media_type: "lottie",
    animation_key: "animationLatteralOrganization",
  },
  { id: "vid-1", title: "Glaucoma", media_type: "video" },
  {
    id: "img-2",
    title: "Cortisol over a day",
    media_type: "image",
    image_file_url: "GABAergic",
    config: { caption: "Stress hormones peak after waking" },
  },
  {
    id: "anim-2",
    title: "HPA axis",
    media_type: "lottie",
    animation_key: "animationHpaAxis",
  },
  {
    id: "yt-1",
    title: "A retina dissection",
    media_type: "youtube", // no id: a story must not ask YouTube for a still
  },
];

export default {
  title: "Dashboard/ChapterEditor/MediaPicker",
  component: MediaPicker,
  args: { open: true, media },
};

export const Images = { args: { types: ["image"], title: "Add an image" } };

/** Choosing a figure, with the current one marked and removable. */
export const Figure = {
  args: {
    types: ["lottie", "video", "youtube"],
    title: "Choose this paragraph's figure",
    currentId: "anim-1",
  },
};

/**
 * In the chapter editor the picker knows which rows are the chapter's
 * (OPENBRAIN-71): it opens on those, with the whole library one press away,
 * and filters by kind when more than one is offered.
 */
export const ThisChapter = {
  args: {
    types: ["image", "lottie", "video", "youtube"],
    title: "Choose this paragraph's figure",
    currentId: "anim-1",
    chapterIds: ["img-1", "anim-1"],
  },
};
