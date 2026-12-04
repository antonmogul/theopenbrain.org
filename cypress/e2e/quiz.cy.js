// Quiz E2E Tests
// These tests validate the quiz taking flow for students

describe("Quiz Flow", () => {
  // The question table is closed to readers (OPENBRAIN-70): the number of
  // questions on a quiz card comes from rpc/quiz_question_counts.
  beforeEach(() => {
    cy.intercept("GET", "**/rest/v1/rpc/quiz_question_counts*", {
      statusCode: 200,
      body: [
        { quiz_id: "quiz-1", question_count: 5 },
        { quiz_id: "quiz-2", question_count: 10 },
      ],
    });
  });

  describe("Quiz List", () => {
    it("displays available quizzes on student dashboard", () => {
      // Set up intercepts BEFORE visiting
      cy.intercept("GET", "**/rest/v1/quizzes*", {
        statusCode: 200,
        body: [
          {
            id: "quiz-1",
            title: "Chapter 1 Quiz",
            description: "Test your knowledge of Chapter 1",
            time_limit_minutes: 10,
            passing_score: 70,
            is_published: true,
          },
          {
            id: "quiz-2",
            title: "Chapter 2 Quiz",
            description: "Test your knowledge of Chapter 2",
            time_limit_minutes: 15,
            passing_score: 80,
            is_published: true,
          },
        ],
      }).as("getQuizzes");

      // Intercept other dashboard data
      cy.intercept("GET", "**/rest/v1/modules*", {
        statusCode: 200,
        body: [],
      }).as("getModules");

      cy.intercept("GET", "**/rest/v1/flashcards*", {
        statusCode: 200,
        body: [],
      }).as("getFlashcards");

      cy.intercept("GET", "**/rest/v1/quiz_attempts*", {
        statusCode: 200,
        body: [],
      }).as("getAttempts");

      cy.intercept("GET", "**/rest/v1/student_courses*", {
        statusCode: 200,
        body: [],
      }).as("getCourses");

      // Visit with auth already set
      const mockSession = {
        access_token: "mock-token",
        user: { id: "test-user-id", email: "test@example.com" },
        expires_at: Math.floor(Date.now() / 1000) + 3600,
      };

      cy.intercept("GET", "**/rest/v1/profiles*", {
        statusCode: 200,
        body: [
          { id: "test-user-id", role: "student", full_name: "Test Student" },
        ],
      }).as("getProfile");

      cy.visit("/student", {
        onBeforeLoad(win) {
          win.localStorage.setItem(
            "sb-ocenwbkdzmxhsvwlornp-auth-token",
            JSON.stringify(mockSession)
          );
        },
      });

      // Check quizzes section exists
      cy.contains("Quizzes", { timeout: 10000 }).should("be.visible");
      cy.contains("Chapter 1 Quiz").should("be.visible");
    });

    it("navigates to quiz detail when clicking a quiz", () => {
      cy.intercept("GET", "**/rest/v1/quizzes*", {
        statusCode: 200,
        body: [
          {
            id: "quiz-1",
            title: "Chapter 1 Quiz",
            is_published: true,
          },
        ],
      }).as("getQuizzes");

      cy.intercept("GET", "**/rest/v1/modules*", { statusCode: 200, body: [] });
      cy.intercept("GET", "**/rest/v1/flashcards*", {
        statusCode: 200,
        body: [],
      });
      cy.intercept("GET", "**/rest/v1/quiz_attempts*", {
        statusCode: 200,
        body: [],
      });
      cy.intercept("GET", "**/rest/v1/student_courses*", {
        statusCode: 200,
        body: [],
      });
      cy.intercept("GET", "**/rest/v1/profiles*", {
        statusCode: 200,
        body: [{ id: "test-user-id", role: "student" }],
      });

      const mockSession = {
        access_token: "mock-token",
        user: { id: "test-user-id", email: "test@example.com" },
        expires_at: Math.floor(Date.now() / 1000) + 3600,
      };

      cy.visit("/student", {
        onBeforeLoad(win) {
          win.localStorage.setItem(
            "sb-ocenwbkdzmxhsvwlornp-auth-token",
            JSON.stringify(mockSession)
          );
        },
      });

      // Click on a quiz card
      cy.contains("Chapter 1 Quiz", { timeout: 10000 }).click();

      // Should navigate to quiz page
      cy.url().should("include", "/quiz/quiz-1");
    });
  });

  describe("Taking a Quiz", () => {
    const mockSession = {
      access_token: "mock-token",
      user: { id: "test-user-id", email: "test@example.com" },
      expires_at: Math.floor(Date.now() / 1000) + 3600,
    };

    // OPENBRAIN-70: the quiz comes from rpc/get_quiz without its answers and
    // is graded by rpc/submit_quiz. The page writes no attempt or answer row.
    const QUESTIONS = [
      {
        id: "q1",
        question_text: "What is the retina?",
        question_type: "multiple_choice",
        options: ["A layer of the eye", "A bone", "A muscle", "A nerve"],
        order_index: 1,
      },
      {
        id: "q2",
        question_text: "The retina contains photoreceptors.",
        question_type: "true_false",
        order_index: 2,
      },
      {
        id: "q3",
        question_text: "Name the two types of photoreceptors.",
        question_type: "short_answer",
        order_index: 3,
      },
    ];
    const CORRECT = {
      q1: "A layer of the eye",
      q2: "True",
      q3: "rods and cones",
    };

    const setupQuizIntercepts = () => {
      cy.intercept("GET", "**/rest/v1/rpc/get_quiz?p_quiz_id=quiz-1*", {
        statusCode: 200,
        body: {
          id: "quiz-1",
          title: "Chapter 1 Quiz",
          description: "Test your knowledge",
          time_limit_minutes: 10,
          passing_score: 70,
          quiz_questions: QUESTIONS,
        },
      }).as("getQuiz");

      cy.intercept("POST", "**/rest/v1/rpc/submit_quiz", (req) => {
        const given = req.body.p_answers || {};
        const feedback = QUESTIONS.map((q) => ({
          question_id: q.id,
          is_correct: given[q.id] === CORRECT[q.id],
          correct_answer: CORRECT[q.id],
        }));
        const correct = feedback.filter((f) => f.is_correct).length;
        const score = Math.round((correct * 100) / QUESTIONS.length);
        req.reply({
          statusCode: 200,
          body: {
            attempt_id: "attempt-1",
            score,
            passed: score >= 70,
            correct_count: correct,
            total: QUESTIONS.length,
            passing_score: 70,
            time_taken_seconds: 30,
            answers_shown: true,
            feedback,
          },
        });
      }).as("submitQuiz");

      cy.intercept("GET", "**/rest/v1/profiles*", {
        statusCode: 200,
        body: [{ id: "test-user-id", role: "student" }],
      });
    };

    it("displays quiz intro screen", () => {
      setupQuizIntercepts();

      cy.visit("/quiz/quiz-1", {
        onBeforeLoad(win) {
          win.localStorage.setItem(
            "sb-ocenwbkdzmxhsvwlornp-auth-token",
            JSON.stringify(mockSession)
          );
        },
      });

      cy.wait("@getQuiz");

      // Check intro screen elements
      cy.contains("Chapter 1 Quiz").should("be.visible");
      cy.contains("Start quiz").should("be.visible");
      cy.contains("10 minutes").should("be.visible");
    });

    it("starts quiz and shows first question", () => {
      setupQuizIntercepts();

      cy.visit("/quiz/quiz-1", {
        onBeforeLoad(win) {
          win.localStorage.setItem(
            "sb-ocenwbkdzmxhsvwlornp-auth-token",
            JSON.stringify(mockSession)
          );
        },
      });

      cy.wait("@getQuiz");

      // Click start
      cy.contains("Start quiz").click();

      // First question should be visible
      cy.contains("What is the retina?").should("be.visible");
      cy.get('[data-testid="quiz-progress"]').should("be.visible");
    });

    it("allows answering multiple choice questions", () => {
      setupQuizIntercepts();

      cy.visit("/quiz/quiz-1", {
        onBeforeLoad(win) {
          win.localStorage.setItem(
            "sb-ocenwbkdzmxhsvwlornp-auth-token",
            JSON.stringify(mockSession)
          );
        },
      });

      cy.wait("@getQuiz");
      cy.contains("Start quiz").click();

      // Select an answer
      cy.contains("A layer of the eye").click();

      // Answer should be highlighted
      cy.contains("A layer of the eye")
        .parent()
        .should("have.class", "selected");
    });

    it("navigates between questions", () => {
      setupQuizIntercepts();

      cy.visit("/quiz/quiz-1", {
        onBeforeLoad(win) {
          win.localStorage.setItem(
            "sb-ocenwbkdzmxhsvwlornp-auth-token",
            JSON.stringify(mockSession)
          );
        },
      });

      cy.wait("@getQuiz");
      cy.contains("Start quiz").click();

      // Answer first question
      cy.contains("A layer of the eye").click();

      // Go to next question
      cy.contains("Next").click();

      // Second question should show
      cy.contains("The retina contains photoreceptors").should("be.visible");

      // Go back
      cy.contains("Previous").click();

      // First question should show again
      cy.contains("What is the retina?").should("be.visible");
    });

    it("shows timer countdown", () => {
      setupQuizIntercepts();

      cy.visit("/quiz/quiz-1", {
        onBeforeLoad(win) {
          win.localStorage.setItem(
            "sb-ocenwbkdzmxhsvwlornp-auth-token",
            JSON.stringify(mockSession)
          );
        },
      });

      cy.wait("@getQuiz");
      cy.contains("Start quiz").click();

      // Timer should be visible
      cy.get('[data-testid="quiz-timer"]').should("be.visible");
      cy.get('[data-testid="quiz-timer"]').should("contain", "10:00");
    });

    it("submits quiz and shows results", () => {
      setupQuizIntercepts();

      cy.visit("/quiz/quiz-1", {
        onBeforeLoad(win) {
          win.localStorage.setItem(
            "sb-ocenwbkdzmxhsvwlornp-auth-token",
            JSON.stringify(mockSession)
          );
        },
      });

      cy.wait("@getQuiz");
      cy.contains("Start quiz").click();

      // Answer questions
      cy.contains("A layer of the eye").click();
      cy.contains("Next").click();

      cy.contains("True").click();
      cy.contains("Next").click();

      cy.get('input[type="text"]').type("rods and cones");

      // Submit quiz
      cy.contains("Submit quiz").click();

      // Confirm submission
      cy.contains("Confirm").click();

      cy.wait("@submitQuiz");

      // Results should show
      cy.get('[data-testid="quiz-results"]').should("be.visible");
      cy.contains("Quiz Complete").should("be.visible");
    });

    it("shows correct/incorrect feedback in review mode", () => {
      setupQuizIntercepts();

      cy.visit("/quiz/quiz-1", {
        onBeforeLoad(win) {
          win.localStorage.setItem(
            "sb-ocenwbkdzmxhsvwlornp-auth-token",
            JSON.stringify(mockSession)
          );
        },
      });

      cy.wait("@getQuiz");
      cy.contains("Start quiz").click();

      // Answer first question correctly
      cy.contains("A layer of the eye").click();
      cy.contains("Next").click();

      // Answer second question incorrectly
      cy.contains("False").click();
      cy.contains("Next").click();

      // Answer third question
      cy.get('input[type="text"]').type("rods and cones");

      // Submit
      cy.contains("Submit quiz").click();
      cy.contains("Confirm").click();

      cy.wait("@submitQuiz");

      // Click review
      cy.contains("Review answers").click();

      // Should show correct/incorrect indicators
      cy.get('[data-testid="answer-correct"]').should("exist");
      cy.get('[data-testid="answer-incorrect"]').should("exist");
    });
  });

  describe("Quiz History", () => {
    const mockSession = {
      access_token: "mock-token",
      user: { id: "test-user-id", email: "test@example.com" },
      expires_at: Math.floor(Date.now() / 1000) + 3600,
    };

    it("displays recent quiz attempts on dashboard", () => {
      cy.intercept("GET", "**/rest/v1/quiz_attempts*", {
        statusCode: 200,
        body: [
          {
            id: "attempt-1",
            quiz_id: "quiz-1",
            score: 80,
            passed: true,
            completed_at: new Date().toISOString(),
            quiz: { id: "quiz-1", title: "Chapter 1 Quiz" },
          },
          {
            id: "attempt-2",
            quiz_id: "quiz-1",
            score: 60,
            passed: false,
            completed_at: new Date(Date.now() - 86400000).toISOString(),
            quiz: { id: "quiz-1", title: "Chapter 1 Quiz" },
          },
        ],
      }).as("getAttempts");

      cy.intercept("GET", "**/rest/v1/quizzes*", { statusCode: 200, body: [] });
      cy.intercept("GET", "**/rest/v1/modules*", { statusCode: 200, body: [] });
      cy.intercept("GET", "**/rest/v1/flashcards*", {
        statusCode: 200,
        body: [],
      });
      cy.intercept("GET", "**/rest/v1/student_courses*", {
        statusCode: 200,
        body: [],
      });
      cy.intercept("GET", "**/rest/v1/profiles*", {
        statusCode: 200,
        body: [{ id: "test-user-id", role: "student" }],
      });

      cy.visit("/student", {
        onBeforeLoad(win) {
          win.localStorage.setItem(
            "sb-ocenwbkdzmxhsvwlornp-auth-token",
            JSON.stringify(mockSession)
          );
        },
      });

      // Check recent scores section
      cy.contains("Recent Quiz Scores", { timeout: 10000 }).should(
        "be.visible"
      );
      cy.contains("80%").should("be.visible");
    });

    it("shows best score on quiz card", () => {
      cy.intercept("GET", "**/rest/v1/quizzes*", {
        statusCode: 200,
        body: [
          {
            id: "quiz-1",
            title: "Chapter 1 Quiz",
          },
        ],
      }).as("getQuizzes");

      cy.intercept("GET", "**/rest/v1/quiz_attempts*", {
        statusCode: 200,
        body: [
          { id: "attempt-1", quiz_id: "quiz-1", score: 80 },
          { id: "attempt-2", quiz_id: "quiz-1", score: 60 },
        ],
      }).as("getAttempts");

      cy.intercept("GET", "**/rest/v1/modules*", { statusCode: 200, body: [] });
      cy.intercept("GET", "**/rest/v1/flashcards*", {
        statusCode: 200,
        body: [],
      });
      cy.intercept("GET", "**/rest/v1/student_courses*", {
        statusCode: 200,
        body: [],
      });
      cy.intercept("GET", "**/rest/v1/profiles*", {
        statusCode: 200,
        body: [{ id: "test-user-id", role: "student" }],
      });

      cy.visit("/student", {
        onBeforeLoad(win) {
          win.localStorage.setItem(
            "sb-ocenwbkdzmxhsvwlornp-auth-token",
            JSON.stringify(mockSession)
          );
        },
      });

      // Best score should show on quiz card
      cy.contains("Best: 80%", { timeout: 10000 }).should("be.visible");
    });
  });
});
