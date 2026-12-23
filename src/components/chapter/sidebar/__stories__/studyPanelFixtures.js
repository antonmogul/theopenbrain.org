/*
 * Local fixtures for the Study panel v3 stories (OPENBRAIN-214). They stand
 * in for the database: six highlights across the board's five colours, two
 * notes (one with #tags, one quoting its passage), and a small flashcard
 * deck. Paragraph ids match chapterFixtures' retinaChapter, so the meta
 * line reads "1.1" / "1.2" when the story names chapter 1.
 */
export const studyHighlights = [
  {
    id: "sh-1",
    paragraph_id: "photoreceptors-1",
    selected_text:
      "Rods support dim-light vision, while three cone classes sample different regions of the visible spectrum.",
    color: "purple",
    tags: [],
    created_at: "2026-11-25T16:21:00.000Z",
  },
  {
    id: "sh-2",
    paragraph_id: "photoreceptors-1",
    selected_text: "Rods support dim-light vision",
    color: "yellow",
    tags: ["exam"],
    created_at: "2026-11-25T16:30:00.000Z",
  },
  {
    id: "sh-3",
    paragraph_id: "retinal-circuits-1",
    selected_text:
      "Bipolar, amacrine, and ganglion cells organize photoreceptor signals into channels for contrast, colour, and motion.",
    color: "blue",
    tags: [],
    created_at: "2026-11-26T09:05:00.000Z",
  },
  {
    id: "sh-4",
    paragraph_id: "retinal-circuits-1",
    selected_text: "channels for contrast, colour, and motion",
    color: "pink",
    tags: ["review"],
    created_at: "2026-11-26T09:12:00.000Z",
  },
  {
    id: "sh-5",
    paragraph_id: "photoreceptors-1",
    selected_text: "three cone classes sample different regions",
    color: "green",
    tags: [],
    created_at: "2026-11-27T14:40:00.000Z",
  },
  {
    id: "sh-6",
    paragraph_id: "retinal-circuits-1",
    selected_text: "parallel neural circuits",
    color: "yellow",
    tags: [],
    created_at: "2026-11-28T10:00:00.000Z",
  },
];

export const studyNotes = [
  {
    id: "sn-1",
    content:
      "Compare ON and OFF bipolar pathways before the exam. #exam #review",
    created_at: "2026-11-25T16:30:00.000Z",
    highlight_id: "sh-2",
    highlight: studyHighlights[1],
  },
  {
    id: "sn-2",
    content: "Why do rods saturate in daylight? Ask in seminar.",
    created_at: "2026-11-26T09:20:00.000Z",
    highlight_id: "sh-3",
    highlight: studyHighlights[2],
  },
];

export const studyCards = [
  {
    id: "card-1",
    front: "Which cells carry the retina's output to the brain?",
    back: "Retinal ganglion cells: their axons form the optic nerve.",
  },
  {
    id: "card-2",
    front: "What do rods give up for their sensitivity?",
    back: "Colour and fine detail: they saturate in bright light.",
  },
  {
    id: "card-3",
    front: "How many cone classes does the human retina have?",
    back: "Three: S, M and L, tuned to short, medium and long wavelengths.",
  },
];
