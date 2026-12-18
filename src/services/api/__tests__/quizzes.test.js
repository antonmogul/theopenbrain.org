// OPENBRAIN-70: readers reach a quiz only through the database's functions.
// A failed call is a failure: nothing here reads the tables instead.
import { describe, expect, it, vi } from "vitest";

vi.mock("../client", () => ({ authedRequest: vi.fn(), get: vi.fn() }));

import {
  fetchEarlierResult,
  fetchQuestionCounts,
  isAlreadyTaken,
  loadQuizForReader,
  singleAttempt,
  questionsWithFeedback,
  submitQuizAnswers,
  withQuestionCounts,
} from "../quizzes";

function apiError(status, body = "{}") {
  const error = new Error(`API Error ${status}: ${body}`);
  error.status = status;
  error.response = body;
  return error;
}

/** A request double: `routes` maps the start of an endpoint to its answer. */
function requestFor(routes) {
  return vi.fn(async (endpoint, options) => {
    const key = Object.keys(routes).find((start) => endpoint.startsWith(start));
    if (!key) throw new Error(`unexpected request: ${endpoint}`);
    const answer = routes[key];
    return typeof answer === "function" ? answer(endpoint, options) : answer;
  });
}
const fail = (error) => () => {
  throw error;
};

describe("loadQuizForReader", () => {
  const QUIZ = { id: "q1", title: "Quiz", quiz_questions: [{ id: "a" }] };

  it("asks the database function, with a GET", async () => {
    const request = requestFor({ "rpc/get_quiz": QUIZ });
    expect(await loadQuizForReader("q1", request)).toEqual(QUIZ);
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith("rpc/get_quiz?p_quiz_id=q1");
  });

  it("has no quiz when the function says so, and does not look elsewhere", async () => {
    const request = requestFor({ "rpc/get_quiz": null });
    expect(await loadQuizForReader("q1", request)).toBe(null);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it.each([401, 403, 404, 500])(
    "fails on a %i and never reads the table",
    async (status) => {
      const request = requestFor({ "rpc/get_quiz": fail(apiError(status)) });
      await expect(loadQuizForReader("q1", request)).rejects.toThrow(
        `API Error ${status}`
      );
      expect(request).toHaveBeenCalledTimes(1);
    }
  );
});

describe("fetchQuestionCounts", () => {
  it("asks nothing for no quizzes", async () => {
    const request = vi.fn();
    expect(await fetchQuestionCounts([], request)).toEqual({});
    expect(await fetchQuestionCounts([null, undefined], request)).toEqual({});
    expect(request).not.toHaveBeenCalled();
  });

  it("asks the function once for every quiz", async () => {
    const request = requestFor({
      "rpc/quiz_question_counts": [
        { quiz_id: "a", question_count: 8 },
        { quiz_id: "b", question_count: 3 },
      ],
    });
    expect(await fetchQuestionCounts(["a", "b", "a"], request)).toEqual({
      a: 8,
      b: 3,
    });
    expect(request).toHaveBeenCalledWith(
      "rpc/quiz_question_counts?p_quiz_ids=%7Ba%2Cb%7D"
    );
  });

  it.each([403, 404, 500])(
    "fails on a %i and never counts through the table",
    async (status) => {
      const request = requestFor({
        "rpc/quiz_question_counts": fail(apiError(status)),
      });
      await expect(fetchQuestionCounts(["a"], request)).rejects.toThrow(
        `API Error ${status}`
      );
      expect(request).toHaveBeenCalledTimes(1);
    }
  );
});

describe("withQuestionCounts", () => {
  it("gives each row the count in the shape the cards read", async () => {
    const request = requestFor({
      "rpc/quiz_question_counts": [{ quiz_id: "a", question_count: 8 }],
    });
    expect(
      await withQuestionCounts([{ id: "a", title: "A" }, { id: "b" }], request)
    ).toEqual([
      {
        id: "a",
        title: "A",
        quiz_questions: [{ count: 8 }],
        question_count: 8,
      },
      { id: "b", quiz_questions: [{ count: 0 }], question_count: 0 },
    ]);
  });

  it("keeps the list when the counts can't be had", async () => {
    const request = requestFor({
      "rpc/quiz_question_counts": fail(apiError(500)),
    });
    expect(await withQuestionCounts([{ id: "a" }], request)).toEqual([
      { id: "a", quiz_questions: [{ count: 0 }], question_count: 0 },
    ]);
    expect(await withQuestionCounts(null, request)).toEqual([]);
  });
});

describe("submitQuizAnswers", () => {
  const RESULT = { attempt_id: "att", score: 50, feedback: [] };

  it("posts the answers and when the reader started", async () => {
    const request = requestFor({ "rpc/submit_quiz": RESULT });
    const started = new Date("2026-12-03T10:00:00Z");
    expect(await submitQuizAnswers("q1", { a: "True" }, started, request)).toBe(
      RESULT
    );
    const [endpoint, options] = request.mock.calls[0];
    expect(endpoint).toBe("rpc/submit_quiz");
    expect(options.method).toBe("POST");
    expect(JSON.parse(options.body)).toEqual({
      p_quiz_id: "q1",
      p_answers: { a: "True" },
      p_started_at: "2026-12-03T10:00:00.000Z",
    });
  });

  it("sends an empty object when nothing was answered", async () => {
    const request = requestFor({ "rpc/submit_quiz": RESULT });
    await submitQuizAnswers("q1", null, null, request);
    expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({
      p_quiz_id: "q1",
      p_answers: {},
      p_started_at: null,
    });
  });

  it("fails on a refusal, a server error or an empty result", async () => {
    for (const answer of [
      fail(apiError(403)),
      fail(apiError(404)),
      fail(apiError(400, '{"message":"quiz_not_available"}')),
      { success: true },
      null,
    ]) {
      const request = requestFor({ "rpc/submit_quiz": answer });
      await expect(
        submitQuizAnswers("q1", {}, null, request)
      ).rejects.toThrow();
    }
  });
});

describe("questionsWithFeedback", () => {
  const questions = [
    { id: "a", question_text: "A?" },
    { id: "b", question_text: "B?" },
    { id: "c", question_text: "C?" },
  ];

  it("marks each question and adds the answer the result carries", () => {
    expect(
      questionsWithFeedback(questions, [
        { question_id: "a", is_correct: true, correct_answer: "True" },
        { question_id: "b", is_correct: false },
      ])
    ).toEqual([
      {
        id: "a",
        question_text: "A?",
        is_correct: true,
        correct_answer: "True",
      },
      { id: "b", question_text: "B?", is_correct: false },
      { id: "c", question_text: "C?" },
    ]);
  });

  it("leaves the questions alone without feedback", () => {
    expect(questionsWithFeedback(questions, null)).toEqual(questions);
    expect(questionsWithFeedback(null, [])).toEqual([]);
  });
});

// OPENBRAIN-73: a quiz set to one attempt.
describe("one attempt", () => {
  it("is only a quiz that says so: unset and true mean any number", () => {
    expect(singleAttempt({ allow_multiple_attempts: false })).toBe(true);
    expect(singleAttempt({ allow_multiple_attempts: true })).toBe(false);
    expect(singleAttempt({ allow_multiple_attempts: null })).toBe(false);
    expect(singleAttempt({})).toBe(false);
    expect(singleAttempt(null)).toBe(false);
  });

  it("recognises the database's refusal, and nothing else", () => {
    expect(
      isAlreadyTaken(
        apiError(400, '{"code":"P0001","message":"quiz_already_taken"}')
      )
    ).toBe(true);
    expect(isAlreadyTaken(new Error("quiz_already_taken"))).toBe(true);
    expect(
      isAlreadyTaken(
        apiError(400, '{"code":"P0001","message":"quiz_not_available"}')
      )
    ).toBe(false);
    expect(isAlreadyTaken(apiError(500))).toBe(false);
    expect(isAlreadyTaken(null)).toBe(false);
  });

  it("reads the reader's own latest completed attempt in one GET", async () => {
    const request = requestFor({
      "quiz_attempts?": [
        { score: 80, passed: true, completed_at: "2026-12-03T10:00:00Z" },
      ],
    });
    expect(await fetchEarlierResult("q1", "u1", request)).toEqual({
      score: 80,
      passed: true,
      completed_at: "2026-12-03T10:00:00Z",
    });
    const [endpoint, options] = request.mock.calls[0];
    expect(endpoint).toBe(
      "quiz_attempts?quiz_id=eq.q1&student_id=eq.u1&status=eq.completed&select=score,total_points,passed,completed_at&order=completed_at.desc&limit=1"
    );
    expect(options).toBeUndefined();
  });

  it("shows an older single-attempt score as the same percentage as the dashboard", async () => {
    const request = requestFor({
      "quiz_attempts?": [{ score: 3, total_points: 4, passed: true }],
    });
    expect(await fetchEarlierResult("q1", "u1", request)).toMatchObject({
      score: 75,
      passed: true,
    });
  });

  it("is null when there is none, and asks nothing without a reader", async () => {
    const request = requestFor({ "quiz_attempts?": [] });
    expect(await fetchEarlierResult("q1", "u1", request)).toBeNull();
    expect(await fetchEarlierResult("q1", undefined, request)).toBeNull();
    expect(request).toHaveBeenCalledTimes(1);
  });
});
