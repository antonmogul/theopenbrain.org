// OPENBRAIN-73: what the study composables say when a request fails. Their
// `error` is printed as it is by the pages and the reader's sidebar panels,
// so it is a sentence for the reader; the server's reply ("API Error 500:
// {…}") stays in the console.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";

vi.mock("@/composables/useAuth", () => ({
  useAuth: () => ({ user: ref({ id: "student-1" }) }),
}));
vi.mock("@/services/api/client", () => ({ authedRequest: vi.fn() }));
import { authedRequest } from "@/services/api/client";
import {
  FLASHCARDS_LOAD_MESSAGE,
  useFlashcards,
} from "@/composables/useFlashcards";
import {
  LAB_LOAD_MESSAGE,
  LAB_MISSING_MESSAGE,
  useCodeLabs,
} from "@/composables/useCodeLabs";
import { quizErrorMessage, useQuizzes } from "@/composables/useQuizzes";
import { useStudentCourses } from "@/composables/useStudentCourses";

const serverError = () =>
  Object.assign(new Error('API Error 500: {"code":"XX000"}'), {
    status: 500,
    response: '{"code":"XX000"}',
  });
const RAW = /API Error|XX000|\{|\}/;
const posts = () =>
  authedRequest.mock.calls.filter(([, options]) => options?.method === "POST");

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("useFlashcards", () => {
  it("says the cards didn't load, and records no session", async () => {
    authedRequest.mockRejectedValue(serverError());
    const { error, startSession } = useFlashcards();

    await expect(startSession("module-1")).rejects.toThrow();

    expect(error.value).toBe(FLASHCARDS_LOAD_MESSAGE);
    expect(error.value).not.toMatch(RAW);
    expect(posts()).toEqual([]);
  });

  it("records no session for a chapter without cards", async () => {
    authedRequest.mockResolvedValue([]);
    const { error, hasCards, startSession } = useFlashcards();

    const started = await startSession("module-1");

    expect(started).toEqual({ session: null, cards: [] });
    expect(hasCards.value).toBe(false);
    expect(error.value).toBeNull();
    expect(posts()).toEqual([]);
  });

  it("starts a session when there are cards", async () => {
    authedRequest.mockImplementation(async (endpoint, options) => {
      if (options?.method === "POST") return [{ id: "session-1" }];
      if (endpoint.startsWith("flashcards?") && endpoint.endsWith("&offset=0"))
        return [{ id: "card-1", front: "Rod", back: "Dim light" }];
      return [];
    });
    const { error, hasCards, startSession } = useFlashcards();

    const started = await startSession("module-1");

    expect(started.session).toEqual({ id: "session-1" });
    expect(hasCards.value).toBe(true);
    expect(error.value).toBeNull();
    expect(posts()).toHaveLength(1);
    expect(JSON.parse(posts()[0][1].body).card_ids).toEqual(["card-1"]);
  });

  it("says the session didn't start when only that request fails", async () => {
    authedRequest.mockImplementation(async (endpoint, options) => {
      if (options?.method === "POST") throw serverError();
      if (endpoint.startsWith("flashcards?") && endpoint.endsWith("&offset=0"))
        return [{ id: "card-1" }];
      return [];
    });
    const { error, startSession } = useFlashcards();

    await expect(startSession("module-1")).rejects.toThrow();
    expect(error.value).toBe(FLASHCARDS_LOAD_MESSAGE);
  });

  it("says the dashboard's decks didn't load", async () => {
    authedRequest.mockRejectedValue(serverError());
    const { error, flashcardDecks, fetchAvailableDecks } = useFlashcards();

    await fetchAvailableDecks(["module-1"]);

    expect(flashcardDecks.value).toEqual([]);
    expect(error.value).toBe(
      "We couldn't load your flashcards. Check your connection and try again."
    );
  });
});

describe("useCodeLabs", () => {
  it("tells a lab that isn't there from a request that failed", async () => {
    const { error, loadFailure, loadLab } = useCodeLabs();

    authedRequest.mockResolvedValueOnce([]);
    await loadLab("lab-1");
    expect(loadFailure.value).toBe("missing");
    expect(error.value).toBe(LAB_MISSING_MESSAGE);

    authedRequest.mockRejectedValueOnce(serverError());
    await loadLab("lab-1");
    expect(loadFailure.value).toBe("network");
    expect(error.value).toBe(LAB_LOAD_MESSAGE);
    expect(error.value).not.toMatch(RAW);
  });

  it("clears the failure when the lab loads on another go", async () => {
    const { currentLab, error, loadFailure, loadLab } = useCodeLabs();
    authedRequest.mockRejectedValueOnce(serverError());
    await loadLab("lab-1");

    authedRequest.mockResolvedValue([
      { id: "lab-1", title: "Spikes", starter_code: "print(1)" },
    ]);
    await loadLab("lab-1");

    expect(error.value).toBeNull();
    expect(loadFailure.value).toBeNull();
    expect(currentLab.value.title).toBe("Spikes");
  });
});

describe("useQuizzes", () => {
  it("has a sentence for each way a quiz request fails", () => {
    expect(quizErrorMessage(serverError())).toBe(
      "We couldn't load this quiz. Check your connection and try again."
    );
    expect(quizErrorMessage(serverError(), "list")).toBe(
      "We couldn't load the quizzes. Check your connection and try again."
    );
    expect(quizErrorMessage(serverError(), "submit")).toBe(
      "Your answers weren't handed in. Check your connection and try again."
    );
    expect(quizErrorMessage(new Error("Quiz not found"))).toMatch(
      /^This quiz isn't available\./
    );
    // The database's refusal of a second go at a once-only quiz.
    const refused = Object.assign(new Error("API Error 400"), {
      status: 400,
      response: '{"code":"P0001","message":"quiz_already_taken"}',
    });
    expect(quizErrorMessage(refused, "submit")).toBe(
      "This quiz can be taken once, and you have already taken it."
    );
  });

  it("keeps the thrown error for its caller and a sentence in `error`", async () => {
    authedRequest.mockRejectedValue(serverError());
    const { error, fetchQuiz } = useQuizzes();

    await expect(fetchQuiz("quiz-1")).rejects.toThrow(/API Error 500/);
    expect(error.value).not.toMatch(RAW);
    expect(error.value).toMatch(/^We couldn't load this quiz\./);
  });

  it("says the dashboard's quizzes didn't load", async () => {
    authedRequest.mockRejectedValue(serverError());
    const { error, availableQuizzes, fetchAvailableQuizzes } = useQuizzes();

    await fetchAvailableQuizzes(["module-1"]);

    expect(availableQuizzes.value).toEqual([]);
    expect(error.value).toMatch(/^We couldn't load the quizzes\./);
  });
});

describe("useStudentCourses", () => {
  it("keeps the same chapter's completion and resume position separate by course", async () => {
    const module = { id: "m1", slug: "vision", order_index: 3 };
    authedRequest.mockResolvedValueOnce(
      ["a", "b", "c"].map((id) => ({
        course: { id, modules: [{ module, order_index: 1 }] },
      }))
    );
    const { courses, continueReading, fetchEnrolledCourses } =
      useStudentCourses();
    await fetchEnrolledCourses(
      Promise.resolve([
        {
          module_id: "m1",
          course_id: "a",
          is_completed: true,
          last_accessed_at: "2026-09-05T00:00:00Z",
        },
        {
          module_id: "m1",
          course_id: "c",
          scroll_position: 43,
          last_accessed_at: "2026-09-03T00:00:00Z",
        },
        { module_id: "m1", course_id: null, is_completed: true },
      ])
    );
    expect(courses.value.map((row) => row.course.progressPercent)).toEqual([
      100, 0, 0,
    ]);
    expect(courses.value[1].course.modules[0].progress).toBeNull();
    expect(continueReading.value).toMatchObject({
      course: { id: "c" },
      module: { id: "m1" },
      scrollPosition: 43,
    });
  });

  it("excludes hidden courses and chapters from links, resume and completion totals", async () => {
    const chapter = {
      id: "m1",
      title: "Vision",
      slug: "vision",
      order_index: 3,
    };
    authedRequest
      .mockResolvedValueOnce([
        { course: null },
        {
          course: {
            modules: [
              { module: null },
              { module: { id: "m2" } },
              { module: chapter, order_index: 1 },
            ],
          },
        },
      ])
      .mockResolvedValueOnce([
        { id: "r1", module_id: "m1", is_completed: true },
      ])
      .mockResolvedValueOnce([]);
    const { courses, continueReading, fetchEnrolledCourses } =
      useStudentCourses();
    await fetchEnrolledCourses();
    expect(courses.value).toHaveLength(1);
    expect(courses.value[0].course).toMatchObject({
      totalModules: 1,
      progressPercent: 100,
    });
    expect(continueReading.value).toBeNull();
  });

  it("says the courses didn't load", async () => {
    authedRequest.mockRejectedValue(serverError());
    const { courses, error, fetchEnrolledCourses } = useStudentCourses();

    await fetchEnrolledCourses();

    expect(courses.value).toEqual([]);
    expect(error.value).toBe(
      "We couldn't load your courses. Check your connection and try again."
    );
  });
});
