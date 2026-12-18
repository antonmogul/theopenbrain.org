// Relational shapes returned by the dashboard queries, including nested
// course_modules, each flashcard’s latest response and paragraph -> section -> module.
export const modules = [
  {
    id: "foundations",
    title: "Foundations of Neuroscience",
    slug: "foundations-of-neuroscience",
    order_index: 1,
    status: "published",
    updated_at: "2026-11-25T16:00:00Z",
  },
  {
    id: "retina",
    title: "The Retina",
    slug: "the-retina",
    order_index: 2,
    status: "published",
    updated_at: "2026-11-24T16:00:00Z",
  },
  {
    id: "attention",
    title: "Attention and Working Memory",
    slug: "attention-and-working-memory",
    order_index: 3,
    status: "draft",
    updated_at: "2026-11-23T16:00:00Z",
  },
];
const recent = new Date(Date.now() - 3600000).toISOString();
const quote = {
  id: "highlight-1",
  paragraph_id: "p1",
  selected_text: "The retina transforms light into electrical signals.",
  tags: ["vision"],
  color: "yellow",
  created_at: recent,
  paragraph: { section: { module: modules[1] } },
};
export const savedRows = {
  highlights: [
    quote,
    {
      id: "highlight-2",
      selected_text: "A neuron communicates with other cells at synapses.",
      tags: ["synapses"],
      color: "green",
      created_at: recent,
    },
  ],
  notes: [
    {
      id: "note-1",
      content: "Compare the roles of rods and cones.",
      highlight: quote,
      created_at: recent,
    },
    {
      id: "note-2",
      content: "Review the resting membrane potential before the quiz.",
      created_at: recent,
    },
  ],
};
export function paged(rows) {
  return (endpoint) => {
    const params = new URLSearchParams(endpoint.split("?")[1]);
    const from = Number(params.get("offset") || 0);
    return rows.slice(from, from + Number(params.get("limit") || rows.length));
  };
}
export const studyRows = {
  flashcards: [
    { id: "card-1", module_id: modules[0].id, module: modules[0], latest: [] },
    {
      id: "card-2",
      module_id: modules[0].id,
      module: modules[0],
      latest: [{ created_at: recent, interval_days: 30 }],
    },
  ],
  course_enrollments: [
    {
      id: "enrolment",
      enrolled_at: recent,
      course: {
        id: "course-1",
        title: "Introduction to neuroscience",
        course_code: "NEUR 101",
        semester: "Fall 2026",
        professor: { full_name: "Sam Carter" },
        modules: modules
          .slice(0, 2)
          .map((module, index) => ({ module, order_index: index + 1 })),
      },
    },
  ],
  reading_progress: modules.slice(0, 2).map((module, i) => ({
    id: `progress-${i}`,
    course_id: "course-1",
    module_id: module.id,
    last_accessed_at: new Date(Date.now() - (i + 1) * 3600000).toISOString(),
    scroll_position: i ? 100 : 42,
    time_spent_seconds: i ? 2100 : 1860,
    is_completed: !!i,
  })),
  quiz_attempts: [
    {
      id: "attempt-1",
      quiz_id: "quiz-foundations",
      quiz: { title: "Foundations knowledge check" },
      status: "completed",
      score: 85,
      total_points: 100,
      passed: true,
      completed_at: recent,
    },
  ],
};
