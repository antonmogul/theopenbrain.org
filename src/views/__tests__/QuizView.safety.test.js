// OPENBRAIN-67: a quiz in progress is not lost by a stray click on the X or a
// failed send, and a student can't open a quiz that is hidden from students.
// OPENBRAIN-70: the database hands the quiz out without its answers and
// grades it; the page never reads or writes the quiz tables itself.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { ref } from "vue";

const push = vi.fn();
let leaveGuard = null;
vi.mock("vue-router", () => ({
  useRoute: () => ({ params: { quizId: "quiz-1" } }),
  useRouter: () => ({ push }),
  onBeforeRouteLeave: (guard) => {
    leaveGuard = guard;
  },
}));
vi.mock("@/composables/useAuth", () => ({
  useAuth: () => ({
    isAuthenticated: ref(true),
    user: ref({ id: "student-1" }),
  }),
}));
vi.mock("@/services/api/client", () => ({ authedRequest: vi.fn() }));
import { authedRequest } from "@/services/api/client";
import QuizView from "@/views/QuizView.vue";
import QuizIntro from "@/components/quiz/QuizIntro.vue";
import QuizQuestion from "@/components/quiz/QuizQuestion.vue";
import QuizResults from "@/components/quiz/QuizResults.vue";
import QuizReview from "@/components/quiz/QuizReview.vue";
import ConfirmDialog from "@/components/dashboard/shared/ConfirmDialog.vue";

const QUESTION = {
  id: "q1",
  question_text: "Rods or cones in the fovea?",
  question_type: "multiple_choice",
  options: ["Rods", "Cones"],
};
// What get_quiz hands a reader: no answer in it.
const QUIZ = {
  id: "quiz-1",
  title: "The retina",
  passing_score: 50,
  time_limit_minutes: null,
  quiz_questions: [QUESTION],
};
const RESULT = {
  attempt_id: "att-9",
  score: 100,
  passed: true,
  correct_count: 1,
  total: 1,
  passing_score: 50,
  time_taken_seconds: 12,
  answers_shown: true,
  feedback: [{ question_id: "q1", is_correct: true, correct_answer: "Cones" }],
};

function apiError(status, body = '{"message":"x"}') {
  const error = new Error(`API Error ${status}: ${body}`);
  error.status = status;
  error.response = body;
  return error;
}
/**
 * Answers every request the page makes: the database's functions, and a
 * refusal for anything at the tables, where the page has no business.
 * `fail` names the requests that reject.
 */
function serve({ quiz = QUIZ, result = RESULT, fail = () => false } = {}) {
  authedRequest.mockImplementation(async (path, options = {}) => {
    const method = options.method || "GET";
    if (fail(path, method)) throw apiError(500);
    if (path.startsWith("rpc/get_quiz")) return quiz;
    if (path === "rpc/submit_quiz") return result;
    throw apiError(403, '{"code":"42501","message":"permission denied"}');
  });
}

const calls = (method, start) =>
  authedRequest.mock.calls.filter(
    ([path, options = {}]) =>
      (options.method || "GET") === method && path.startsWith(start)
  );
const tableCalls = () =>
  authedRequest.mock.calls.filter(([path]) => !path.startsWith("rpc/"));

async function openQuiz() {
  const wrapper = mount(QuizView, {
    global: { stubs: { Teleport: true } },
  });
  await flushPromises();
  return wrapper;
}

async function startAndAnswer(wrapper, answer = "Cones") {
  wrapper.findComponent(QuizIntro).vm.$emit("start");
  await flushPromises();
  wrapper.findComponent(QuizQuestion).vm.$emit("answer", answer);
  await flushPromises();
}

async function handIn(wrapper) {
  await wrapper.get('[data-testid="next-question"]').trigger("click");
  await wrapper.get('[data-testid="confirm-submit"]').trigger("click");
  await flushPromises();
}

describe("QuizView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    leaveGuard = null;
  });

  it("only opens a quiz the database hands out", async () => {
    serve({ quiz: null });
    const wrapper = await openQuiz();
    expect(authedRequest.mock.calls[0][0]).toBe(
      "rpc/get_quiz?p_quiz_id=quiz-1"
    );
    expect(wrapper.text()).toContain("This quiz isn't available");
    expect(wrapper.text()).not.toContain("API Error");
    expect(tableCalls()).toEqual([]);
  });

  it("offers another try when the quiz can't be loaded, and never reads the table instead", async () => {
    serve({ fail: (path) => path.startsWith("rpc/get_quiz") });
    const wrapper = await openQuiz();
    expect(wrapper.text()).toContain("We couldn't load this quiz");
    expect(wrapper.text()).not.toContain("API Error");
    expect(tableCalls()).toEqual([]);

    serve();
    await wrapper.get('[data-testid="quiz-reload"]').trigger("click");
    await flushPromises();
    expect(wrapper.findComponent(QuizIntro).exists()).toBe(true);
  });

  it("visits a skipped question, keeps the second answer, and returns focus to the question", async () => {
    serve({
      quiz: { ...QUIZ, quiz_questions: [QUESTION, { ...QUESTION, id: "q2" }] },
    });
    const wrapper = mount(QuizView, {
      attachTo: document.body,
      global: { stubs: { Teleport: true } },
    });
    try {
      await flushPromises();
      await wrapper.get('[data-testid="start-quiz"]').trigger("click");
      await flushPromises();
      const next = () =>
        wrapper.get('[data-testid="next-question"]').trigger("click");
      await next();
      await wrapper.get('[data-testid="option-1"]').trigger("click");
      await next();
      await flushPromises();
      expect(wrapper.get('[role="dialog"]').text()).toContain("1 of 2");
      expect(document.activeElement.textContent).toContain("Go back");
      await wrapper.get(".check-missing").trigger("click");
      await flushPromises();
      expect(document.activeElement.classList.contains("question-text")).toBe(
        true
      );
      expect(
        wrapper.get('[aria-current="step"]').attributes("aria-label")
      ).toBe("Question 1, unanswered");
      await next();
      expect(
        wrapper.get('[data-testid="option-1"]').attributes("aria-pressed")
      ).toBe("true");
      expect(calls("POST", "rpc/submit_quiz")).toHaveLength(0);
    } finally {
      wrapper.unmount();
    }
  });

  it("does not count a cleared short answer or whitespace as an answer", async () => {
    serve({
      quiz: {
        ...QUIZ,
        quiz_questions: [{ ...QUESTION, question_type: "short_answer" }],
      },
    });
    const w = await openQuiz();
    await startAndAnswer(w, "Rods");
    expect(w.get('[role="progressbar"]').attributes("aria-valuenow")).toBe("1");
    await w.get('[data-testid="short-answer-input"]').setValue("  ");
    expect(w.get('[role="progressbar"]').attributes("aria-valuenow")).toBe("0");
    await w.get('[data-testid="next-question"]').trigger("click");
    expect(w.get(".check-missing").text()).toContain("question 1");
    expect(leaveGuard()).toBe(false);
    await flushPromises();
    expect(w.find('[role="dialog"]').exists()).toBe(false);
    expect(leaveGuard()).toBe(true);
    w.unmount();
  });

  it("sends a true/false answer with the exact capitalisation expected by the database", async () => {
    serve({
      quiz: {
        ...QUIZ,
        quiz_questions: [
          { ...QUESTION, question_type: "true_false", options: null },
        ],
      },
    });
    const w = await openQuiz();
    await w.get('[data-testid="start-quiz"]').trigger("click");
    await flushPromises();
    await w.get('[data-testid="option-1"]').trigger("click");
    await handIn(w);
    const [[, sent]] = calls("POST", "rpc/submit_quiz");
    expect(JSON.parse(sent.body).p_answers).toEqual({ q1: "False" });
    w.unmount();
  });

  it("hands the answers to the database and shows its result", async () => {
    serve({
      result: {
        ...RESULT,
        score: 0,
        passed: false,
        correct_count: 0,
        feedback: [
          { question_id: "q1", is_correct: false, correct_answer: "Cones" },
        ],
      },
    });
    const wrapper = await openQuiz();
    await startAndAnswer(wrapper, "Rods");
    // Starting writes nothing: the attempt is recorded on hand-in.
    expect(authedRequest).toHaveBeenCalledTimes(2);
    expect(wrapper.html()).not.toContain("answer-correct");

    await handIn(wrapper);

    const [[, sent]] = calls("POST", "rpc/submit_quiz");
    const body = JSON.parse(sent.body);
    expect(body.p_quiz_id).toBe("quiz-1");
    expect(body.p_answers).toEqual({ q1: "Rods" });
    expect(Number.isNaN(Date.parse(body.p_started_at))).toBe(false);
    expect(tableCalls()).toEqual([]);

    const shown = wrapper.findComponent(QuizResults);
    expect(shown.props()).toMatchObject({
      score: 0,
      passed: false,
      correctCount: 0,
      total: 1,
      passingScore: 50,
      timeTaken: 12,
    });

    // The review marks the reader's pick wrong and shows the answer that
    // came back with the result.
    shown.vm.$emit("review");
    await flushPromises();
    const review = wrapper.findComponent(QuizReview);
    expect(review.props("answersShown")).toBe(true);
    expect(review.find('[data-testid="option-0"]').html()).toContain(
      "answer-incorrect"
    );
    expect(review.find('[data-testid="option-1"]').html()).toContain(
      "answer-correct"
    );
  });

  it("marks right and wrong without the answers when the quiz keeps them", async () => {
    serve({
      result: {
        ...RESULT,
        score: 0,
        passed: false,
        correct_count: 0,
        answers_shown: false,
        feedback: [{ question_id: "q1", is_correct: false }],
      },
    });
    const wrapper = await openQuiz();
    await startAndAnswer(wrapper, "Rods");
    await handIn(wrapper);
    wrapper.findComponent(QuizResults).vm.$emit("review");
    await flushPromises();

    const review = wrapper.findComponent(QuizReview);
    expect(review.get('[data-testid="answers-hidden"]').text()).toContain(
      "doesn't show the correct answers"
    );
    expect(review.find('[data-testid="option-0"]').html()).toContain(
      "answer-incorrect"
    );
    expect(review.html()).not.toContain("answer-correct");
  });

  it("asks before leaving a quiz that has answers in it", async () => {
    serve();
    const wrapper = await openQuiz();
    await startAndAnswer(wrapper);

    await wrapper.get('[data-testid="quiz-exit"]').trigger("click");
    expect(push).not.toHaveBeenCalled();
    const dialog = wrapper.findComponent(ConfirmDialog);
    expect(dialog.props("modelValue")).toBe(true);

    // The browser's Back button is held the same way.
    expect(leaveGuard()).toBe(false);

    dialog.vm.$emit("confirm");
    await flushPromises();
    expect(push).toHaveBeenCalledWith("/student");
    expect(leaveGuard()).toBe(true);
  });

  it("leaves at once when nothing has been answered", async () => {
    serve();
    const wrapper = await openQuiz();
    wrapper.findComponent(QuizIntro).vm.$emit("start");
    await flushPromises();
    await wrapper.get('[data-testid="quiz-exit"]').trigger("click");
    expect(push).toHaveBeenCalledWith("/student");
  });

  it("keeps the answers when sending fails, and grades nothing itself", async () => {
    serve({ fail: (path) => path === "rpc/submit_quiz" });
    const wrapper = await openQuiz();
    await startAndAnswer(wrapper);
    await handIn(wrapper);

    const notice = wrapper.get('[data-testid="submit-failed"]');
    expect(notice.attributes("role")).toBe("alert");
    expect(wrapper.text()).not.toContain("API Error");
    expect(wrapper.findComponent(QuizQuestion).props("selectedAnswer")).toBe(
      "Cones"
    );
    expect(tableCalls()).toEqual([]);

    serve();
    await notice.get("button").trigger("click");
    await flushPromises();

    expect(calls("POST", "rpc/submit_quiz")).toHaveLength(2);
    expect(tableCalls()).toEqual([]);
    expect(wrapper.findComponent(QuizResults).props("score")).toBe(100);
  });

  it("stays on the first page when the quiz can't start", async () => {
    serve();
    const wrapper = await openQuiz();
    serve({ fail: (path) => path.startsWith("rpc/get_quiz") });
    wrapper.findComponent(QuizIntro).vm.$emit("start");
    await flushPromises();
    expect(wrapper.findComponent(QuizIntro).exists()).toBe(true);
    expect(wrapper.get('[role="alert"]').text()).toContain("didn't start");
    expect(tableCalls()).toEqual([]);
  });

  it("grades and stores nothing itself, even if the function were missing", async () => {
    serve();
    const wrapper = await openQuiz();
    await startAndAnswer(wrapper);
    authedRequest.mockImplementation(async (path) => {
      throw path === "rpc/submit_quiz"
        ? apiError(404, '{"code":"PGRST202"}')
        : apiError(403);
    });
    await handIn(wrapper);
    expect(wrapper.find('[data-testid="submit-failed"]').exists()).toBe(true);
    expect(wrapper.findComponent(QuizResults).exists()).toBe(false);
    expect(tableCalls()).toEqual([]);
  });

  // OPENBRAIN-73: quizzes.allow_multiple_attempts is kept.
  describe("a quiz that can be taken once", () => {
    const ONCE = { ...QUIZ, allow_multiple_attempts: false };
    const EARLIER = {
      score: 80,
      passed: true,
      completed_at: "2026-12-03T10:00:00Z",
    };
    // The reader's own attempts are theirs to read; everything else at the
    // tables is still refused.
    function serveOnce({ earlier = [], submit = RESULT, attemptsFail } = {}) {
      authedRequest.mockImplementation(async (path, options = {}) => {
        if (path.startsWith("rpc/get_quiz")) return ONCE;
        if (path === "rpc/submit_quiz") {
          if (submit instanceof Error) throw submit;
          return submit;
        }
        if (
          path.startsWith("quiz_attempts?quiz_id=eq.quiz-1&student_id=eq.") &&
          !options.method
        ) {
          if (attemptsFail) throw apiError(500);
          return typeof earlier === "function" ? earlier() : earlier;
        }
        throw apiError(403, '{"code":"42501","message":"permission denied"}');
      });
    }

    it("says so, lets a first attempt through, and offers no second", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      serveOnce();
      const wrapper = await openQuiz();
      expect(wrapper.get('[data-testid="quiz-once"]').text()).toBe(
        "You can take this quiz once."
      );
      expect(calls("GET", "quiz_attempts?")[0][0]).toContain(
        "student_id=eq.student-1&status=eq.completed"
      );

      await startAndAnswer(wrapper);
      await handIn(wrapper);
      expect(wrapper.findComponent(QuizResults).exists()).toBe(true);
      expect(wrapper.find('[data-testid="retry-btn"]').exists()).toBe(false);

      await wrapper.get('[data-testid="review-btn"]').trigger("click");
      expect(wrapper.findComponent(QuizReview).text()).not.toContain(
        "Try again"
      );
      // And the review's own retry event does nothing.
      wrapper.findComponent(QuizReview).vm.$emit("retry");
      await flushPromises();
      expect(wrapper.findComponent(QuizReview).exists()).toBe(true);
      expect(calls("POST", "rpc/submit_quiz")).toHaveLength(1);
    });

    it("shows the earlier score in place of Start when it has been taken", async () => {
      serveOnce({ earlier: [EARLIER] });
      const wrapper = await openQuiz();
      const box = wrapper.get('[data-testid="quiz-taken"]');
      expect(box.text()).toContain("You have already taken this quiz");
      expect(box.text()).toContain("Your score: 80%");
      expect(wrapper.find('[data-testid="start-quiz"]').exists()).toBe(false);
      expect(wrapper.find('[data-testid="quiz-refused"]').exists()).toBe(false);
      await wrapper.get('[data-testid="taken-back"]').trigger("click");
      expect(push).toHaveBeenCalledWith("/student");
      expect(calls("POST", "rpc/submit_quiz")).toHaveLength(0);
    });

    it("does not keep a reader out because the earlier attempt could not be read", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      serveOnce({ attemptsFail: true });
      const wrapper = await openQuiz();
      expect(wrapper.find('[data-testid="start-quiz"]').exists()).toBe(true);
      expect(wrapper.find('[data-testid="quiz-taken"]').exists()).toBe(false);
    });

    it("says the answers were not counted when the database refuses a second attempt", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      // Not taken when the page opened; taken (in another tab) by hand-in.
      let taken = false;
      serveOnce({
        earlier: () => (taken ? [EARLIER] : []),
        submit: apiError(
          400,
          '{"code":"P0001","message":"quiz_already_taken"}'
        ),
      });
      const wrapper = await openQuiz();
      await startAndAnswer(wrapper);
      taken = true;
      await handIn(wrapper);

      const notice = wrapper.get('[data-testid="quiz-refused"]');
      expect(notice.attributes("role")).toBe("alert");
      expect(notice.text()).toContain(
        "this quiz can be taken once, and you have already taken it"
      );
      expect(wrapper.get('[data-testid="quiz-taken"]').text()).toContain(
        "Your score: 80%"
      );
      // Sending again cannot work, so it is not offered.
      expect(wrapper.find('[data-testid="submit-failed"]').exists()).toBe(
        false
      );
      expect(wrapper.find('[data-testid="start-quiz"]').exists()).toBe(false);
      expect(wrapper.text()).not.toMatch(/API Error|P0001|quiz_already_taken/);
    });

    it("still shows the refusal when the score cannot be read", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      serveOnce({
        submit: apiError(
          400,
          '{"code":"P0001","message":"quiz_already_taken"}'
        ),
      });
      const wrapper = await openQuiz();
      await startAndAnswer(wrapper);
      await handIn(wrapper);
      expect(wrapper.find('[data-testid="quiz-refused"]').exists()).toBe(true);
      expect(wrapper.get('[data-testid="quiz-taken"]').text()).toContain(
        "You have already taken this quiz"
      );
    });
  });

  it("keeps Try again, and reads no attempts, for a quiz that allows more", async () => {
    serve({ quiz: { ...QUIZ, allow_multiple_attempts: true } });
    const wrapper = await openQuiz();
    expect(wrapper.find('[data-testid="quiz-once"]').exists()).toBe(false);
    await startAndAnswer(wrapper);
    await handIn(wrapper);
    expect(wrapper.find('[data-testid="retry-btn"]').exists()).toBe(true);
    expect(tableCalls()).toEqual([]);
  });
});
