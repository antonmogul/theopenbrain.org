// OPENBRAIN-67: a quiz in progress is not lost by a stray click on the X or a
// failed send, and a student can't open a quiz that is hidden from students.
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
import ConfirmDialog from "@/components/dashboard/shared/ConfirmDialog.vue";

const QUIZ = {
  id: "quiz-1",
  title: "The retina",
  passing_score: 50,
  time_limit_minutes: null,
  quiz_questions: [
    {
      id: "q1",
      question_text: "Rods or cones in the fovea?",
      question_type: "multiple_choice",
      options: ["Rods", "Cones"],
      correct_answer: "Cones",
    },
  ],
};

// Answers every request the page makes; `fail` names the ones that reject.
function serve({ quiz = [QUIZ], fail = () => false } = {}) {
  authedRequest.mockImplementation(async (path, options = {}) => {
    const method = options.method || "GET";
    if (fail(path, method)) throw new Error('API Error 500: {"message":"x"}');
    if (path.startsWith("quizzes?")) return quiz;
    if (path === "quiz_attempts" && method === "POST") return [{ id: "att-1" }];
    return [];
  });
}

const calls = (method, start) =>
  authedRequest.mock.calls.filter(
    ([path, options = {}]) =>
      (options.method || "GET") === method && path.startsWith(start)
  );

async function openQuiz() {
  const wrapper = mount(QuizView, {
    global: { stubs: { Teleport: true } },
  });
  await flushPromises();
  return wrapper;
}

async function startAndAnswer(wrapper) {
  wrapper.findComponent(QuizIntro).vm.$emit("start");
  await flushPromises();
  wrapper.findComponent(QuizQuestion).vm.$emit("answer", "Cones");
  await flushPromises();
}

describe("QuizView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    leaveGuard = null;
  });

  it("only opens a quiz that is visible to students", async () => {
    serve({ quiz: [] });
    const wrapper = await openQuiz();
    expect(authedRequest.mock.calls[0][0]).toContain("is_published=eq.true");
    expect(wrapper.text()).toContain("This quiz isn't available");
    expect(wrapper.text()).not.toContain("API Error");
  });

  it("offers another try when the quiz can't be loaded", async () => {
    serve({ fail: (path) => path.startsWith("quizzes?") });
    const wrapper = await openQuiz();
    expect(wrapper.text()).toContain("We couldn't load this quiz");
    expect(wrapper.text()).not.toContain("API Error");

    serve();
    await wrapper.get('[data-testid="quiz-reload"]').trigger("click");
    await flushPromises();
    expect(wrapper.findComponent(QuizIntro).exists()).toBe(true);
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

  it("keeps the answers when sending fails, and sends them once", async () => {
    // The answers are stored, then saving the result fails.
    serve({
      fail: (path, method) =>
        method === "PATCH" && path.startsWith("quiz_attempts"),
    });
    const wrapper = await openQuiz();
    await startAndAnswer(wrapper);

    await wrapper.get('[data-testid="next-question"]').trigger("click");
    await wrapper.get('[data-testid="confirm-submit"]').trigger("click");
    await flushPromises();

    const notice = wrapper.get('[data-testid="submit-failed"]');
    expect(notice.attributes("role")).toBe("alert");
    expect(wrapper.text()).not.toContain("API Error");
    expect(wrapper.findComponent(QuizQuestion).props("selectedAnswer")).toBe(
      "Cones"
    );

    serve();
    await notice.get("button").trigger("click");
    await flushPromises();

    expect(calls("POST", "quiz_answers")).toHaveLength(1);
    expect(calls("PATCH", "quiz_attempts")).toHaveLength(2);
    expect(wrapper.findComponent(QuizResults).props("score")).toBe(100);
  });

  it("stays on the first page when the quiz can't start", async () => {
    serve({
      fail: (path, method) => path === "quiz_attempts" && method === "POST",
    });
    const wrapper = await openQuiz();
    wrapper.findComponent(QuizIntro).vm.$emit("start");
    await flushPromises();
    expect(wrapper.findComponent(QuizIntro).exists()).toBe(true);
    expect(wrapper.get('[role="alert"]').text()).toContain("didn't start");
  });
});
