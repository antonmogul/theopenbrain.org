// @vitest-environment happy-dom
import { flushPromises } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";

const get = vi.fn();
vi.mock("@/services/api/client", () => ({ get: (...a) => get(...a) }));

import { quizSummary, useChapterStudyTools } from "../useChapterStudyTools.js";

// What a chapter gives its reader to test themselves with (OPENBRAIN-179).

describe("quizSummary", () => {
  it("reads the question count PostgREST embeds", () => {
    expect(
      quizSummary({
        id: "q",
        title: "Quiz",
        time_limit_minutes: 10,
        quiz_questions: [{ count: 12 }],
      })
    ).toEqual({ id: "q", title: "Quiz", questionCount: 12, minutes: 10 });
  });

  it("counts embedded question rows too", () => {
    expect(
      quizSummary({ id: "q", quiz_questions: [{ id: "a" }, { id: "b" }] })
    ).toEqual({ id: "q", title: "", questionCount: 2, minutes: 0 });
  });

  it("claims no numbers it does not have", () => {
    expect(quizSummary({ id: "q", time_limit_minutes: null })).toEqual({
      id: "q",
      title: "",
      questionCount: 0,
      minutes: 0,
    });
    expect(quizSummary(null)).toBeNull();
    expect(quizSummary({})).toBeNull();
  });
});

describe("useChapterStudyTools", () => {
  beforeEach(() => {
    get.mockReset();
  });

  it("asks nothing without a chapter", async () => {
    const { quiz, flashcardCount } = useChapterStudyTools(null);
    await flushPromises();
    expect(get).not.toHaveBeenCalled();
    expect(quiz.value).toBeNull();
    expect(flashcardCount.value).toBe(0);
  });

  // The question table is closed to readers (OPENBRAIN-70): the quiz row is
  // read without it and the count asked of rpc/quiz_question_counts.
  const serve = ({ quizzes = [], counts = [], cards = [] } = {}) =>
    get.mockImplementation(async (endpoint) => {
      if (endpoint.startsWith("rpc/quiz_question_counts")) {
        if (counts instanceof Error) throw counts;
        return counts;
      }
      if (endpoint.startsWith("quizzes?module_id")) return quizzes;
      if (endpoint.startsWith("quizzes?id=in"))
        return [{ id: "q1", quiz_questions: [{ count: 7 }] }];
      return cards;
    });
  const asked = (start) =>
    get.mock.calls
      .map(([endpoint]) => endpoint)
      .filter((e) => e.startsWith(start));

  it("finds the chapter's published quiz and counts its flashcards", async () => {
    serve({
      quizzes: [{ id: "q1", title: "Check", time_limit_minutes: 10 }],
      counts: [{ quiz_id: "q1", question_count: 5 }],
      cards: [{ id: "a" }, { id: "b" }, { id: "c" }],
    });
    const { quiz, flashcardCount } = useChapterStudyTools(() => "m1");
    await flushPromises();
    const [listed] = asked("quizzes?");
    expect(listed).toContain("module_id=eq.m1");
    expect(listed).toContain("is_published=is.true");
    // Nothing is read from the question table.
    expect(listed).not.toContain("quiz_questions");
    expect(asked("rpc/quiz_question_counts")).toEqual([
      "rpc/quiz_question_counts?p_quiz_ids=%7Bq1%7D",
    ]);
    expect(quiz.value).toEqual({
      id: "q1",
      title: "Check",
      questionCount: 5,
      minutes: 10,
    });
    expect(flashcardCount.value).toBe(3);
  });

  it("asks for no count when the chapter has no quiz", async () => {
    serve({ cards: [{ id: "a" }] });
    const { quiz } = useChapterStudyTools("m1");
    await flushPromises();
    expect(quiz.value).toBeNull();
    expect(asked("rpc/")).toEqual([]);
  });

  it("still offers the quiz when its count can't be had", async () => {
    serve({
      quizzes: [{ id: "q1", title: "Check" }],
      counts: Object.assign(new Error("API Error 500"), { status: 500 }),
    });
    const { quiz } = useChapterStudyTools("m1");
    await flushPromises();
    expect(quiz.value).toMatchObject({ id: "q1", questionCount: 0 });
  });

  it("counts through the table until the migration is pushed", async () => {
    serve({
      quizzes: [{ id: "q1", title: "Check" }],
      counts: Object.assign(new Error("API Error 404"), { status: 404 }),
    });
    const { quiz } = useChapterStudyTools("m1");
    await flushPromises();
    expect(asked("quizzes?id=in")).toEqual([
      "quizzes?id=in.(q1)&select=id,quiz_questions(count)",
    ]);
    expect(quiz.value.questionCount).toBe(7);
  });

  it("offers nothing when a request fails", async () => {
    get.mockRejectedValue(new Error("offline"));
    const { quiz, flashcardCount } = useChapterStudyTools("m1");
    await flushPromises();
    expect(quiz.value).toBeNull();
    expect(flashcardCount.value).toBe(0);
  });

  it("drops an answer that arrives after the chapter changed", async () => {
    let finishFirst;
    get.mockImplementation((endpoint) => {
      if (endpoint.includes("module_id=eq.m1"))
        return new Promise((resolve) => {
          if (endpoint.startsWith("flashcards?"))
            finishFirst = () => resolve([{ id: "old" }, { id: "old2" }]);
          else resolve([{ id: "old-quiz" }]);
        });
      return Promise.resolve(
        endpoint.startsWith("quizzes?") ? [] : [{ id: "new" }]
      );
    });
    const id = ref("m1");
    const { quiz, flashcardCount } = useChapterStudyTools(id);
    await flushPromises();
    id.value = "m2";
    await flushPromises();
    expect(flashcardCount.value).toBe(1);
    finishFirst();
    await flushPromises();
    expect(quiz.value).toBeNull();
    expect(flashcardCount.value).toBe(1);
  });
});
