// OPENBRAIN-67: a quiz in progress is not lost by a stray click on the X or a
// failed send, and a student can't open a quiz that is hidden from students.
// OPENBRAIN-70: the database hands the quiz out without its answers and
// grades it; the page reads and writes the tables itself only while those
// functions are missing (before the migration is pushed).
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
// What the old direct read returned: the answer with the question.
const QUIZ_WITH_ANSWERS = {
  ...QUIZ,
  quiz_questions: [{ ...QUESTION, correct_answer: "Cones" }],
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
const missingFunction = () =>
  apiError(404, '{"code":"PGRST202","message":"Could not find the function"}');

/**
 * Answers every request the page makes. `pushed` says whether the migration
 * is in the database: true serves the functions, false answers them 404 and
 * serves the tables as they were. `fail` names the requests that reject.
 */
function serve({
  pushed = true,
  quiz = QUIZ,
  result = RESULT,
  fail = () => false,
} = {}) {
  authedRequest.mockImplementation(async (path, options = {}) => {
    const method = options.method || "GET";
    if (fail(path, method)) throw apiError(500);
    if (path.startsWith("rpc/")) {
      if (!pushed) throw missingFunction();
      if (path.startsWith("rpc/get_quiz")) return quiz;
      if (path === "rpc/submit_quiz") return result;
      return [];
    }
    if (pushed) {
      // The page has no business at the tables once the functions exist.
      throw apiError(403, '{"code":"42501","message":"permission denied"}');
    }
    if (path.startsWith("quizzes?")) return quiz ? [QUIZ_WITH_ANSWERS] : [];
    if (path === "quiz_attempts" && method === "POST") return [{ id: "att-1" }];
    return [];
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

  // Merging deploys the page; the migration is pushed afterwards. Until then
  // the functions answer 404 and the page works as it did.
  describe("before the migration is pushed", () => {
    it("reads the quiz from the table, visible ones only", async () => {
      serve({ pushed: false, quiz: null });
      const wrapper = await openQuiz();
      const [[path]] = calls("GET", "quizzes?");
      expect(path).toContain("is_published=eq.true");
      expect(wrapper.text()).toContain("This quiz isn't available");
    });

    it("grades in the page and stores the attempt itself", async () => {
      serve({ pushed: false });
      const wrapper = await openQuiz();
      await startAndAnswer(wrapper);
      expect(calls("POST", "quiz_attempts")).toHaveLength(1);
      await handIn(wrapper);

      expect(calls("POST", "quiz_answers")).toHaveLength(1);
      expect(calls("PATCH", "quiz_attempts?id=eq.att-1")).toHaveLength(1);
      expect(wrapper.findComponent(QuizResults).props()).toMatchObject({
        score: 100,
        passed: true,
        correctCount: 1,
      });
    });

    it("uses the database as soon as it can grade, even mid-quiz", async () => {
      serve({ pushed: false });
      const wrapper = await openQuiz();
      await startAndAnswer(wrapper);

      // The migration lands while the quiz is open.
      serve({ result: { ...RESULT, score: 100 } });
      await handIn(wrapper);
      expect(calls("POST", "rpc/submit_quiz")).toHaveLength(1);
      expect(calls("POST", "quiz_answers")).toEqual([]);
      expect(wrapper.findComponent(QuizResults).props("score")).toBe(100);
    });

    it("keeps the answers when sending fails, and sends them once", async () => {
      // The answers are stored, then saving the result fails.
      serve({
        pushed: false,
        fail: (path, method) =>
          method === "PATCH" && path.startsWith("quiz_attempts"),
      });
      const wrapper = await openQuiz();
      await startAndAnswer(wrapper);
      await handIn(wrapper);

      const notice = wrapper.get('[data-testid="submit-failed"]');
      expect(wrapper.findComponent(QuizQuestion).props("selectedAnswer")).toBe(
        "Cones"
      );

      serve({ pushed: false });
      await notice.get("button").trigger("click");
      await flushPromises();

      expect(calls("POST", "quiz_answers")).toHaveLength(1);
      expect(calls("PATCH", "quiz_attempts")).toHaveLength(2);
      expect(wrapper.findComponent(QuizResults).props("score")).toBe(100);
    });

    it("stays on the first page when the quiz can't start", async () => {
      serve({
        pushed: false,
        fail: (path, method) => path === "quiz_attempts" && method === "POST",
      });
      const wrapper = await openQuiz();
      wrapper.findComponent(QuizIntro).vm.$emit("start");
      await flushPromises();
      expect(wrapper.findComponent(QuizIntro).exists()).toBe(true);
      expect(wrapper.get('[role="alert"]').text()).toContain("didn't start");
    });
  });
});
