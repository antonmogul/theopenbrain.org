// @vitest-environment node
/** Isolated execution test for 20261203700000_quiz_answers_server_side.sql
 * (OPENBRAIN-70). Run with
 *   HISTORY_SQL_HARNESS=/absolute/path/to/@electric-sql/pglite npx vitest run \
 *     --pool=forks src/__tests__/quizAnswersServerSide.sql.test.js
 * It skips when that variable is absent, like the other *.sql.test.js files.
 *
 * It applies the REAL migrations that define the quiz tables and their
 * policies (the initial schema without its two CREATE EXTENSION lines;
 * highlight tags; the demo setup that adds is_published, user_id and
 * selected_answer; the RLS lockdown; creator reads), then this migration, on
 * the same small Supabase stand-in as trendingHighlightsSync.sql.test.js:
 * the anon and authenticated roles, auth.uid() read from
 * request.jwt.claim.sub, and Supabase's default grants. Each request runs
 * under SET ROLE with that claim, so RLS, grants and the SECURITY DEFINER
 * functions behave as they do behind PostgREST. Not modelled: PostgREST
 * itself (the 404 for a missing function, GET against a STABLE function)
 * and production data.
 */
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const harness = process.env.HISTORY_SQL_HARNESS;
const migration = (name) =>
  readFileSync(`supabase/migrations/${name}.sql`, "utf8");
const quizAnswers = migration("20261203700000_quiz_answers_server_side");
const schema = [
  migration("20250101000000_initial_schema").replace(
    /^CREATE EXTENSION .*$/gm,
    ""
  ),
  migration("20250220000000_add_highlight_tags"),
  migration("20250220000002_demo_features_setup"),
  migration("20260923000000_rls_lockdown_content_and_profiles"),
  migration("20260923020000_creator_reads_and_trending"),
];
const supabaseStandIn = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;
// The migrations turn RLS on for course_enrollments and give it no policy;
// production's were made by hand. The professor's read of their students'
// attempts joins through that table as the professor, so the test needs the
// read production has: a professor sees the enrolments of their own courses.
const enrolmentStandIn = `
create policy "Professors read their courses' enrolments" on course_enrollments
  for select to authenticated
  using (exists (select 1 from courses c where c.id = course_id and c.professor_id = auth.uid()));
`;

const ALICE = "00000000-0000-0000-0000-00000000000a"; // student, in Pat's course
const BOB = "00000000-0000-0000-0000-00000000000b"; // student
const CAROL = "00000000-0000-0000-0000-00000000000c"; // creator
const PAT = "00000000-0000-0000-0000-0000000000a1"; // professor, owns a quiz
const PRU = "00000000-0000-0000-0000-0000000000a2"; // another professor

// Answers nobody but the owners may see before a quiz is handed in.
const SECRET_MC = "Photoreceptors";
const SECRET_SHORT = "Rhodopsin";
const SECRET_OBJECT = "1";
const KEYWORD = "opsin-keyword";
// The keys an answer would travel under. Quoted, because the quiz itself has
// a show_correct_answers setting.
const ANSWER_KEYS = /"(correct_answer|answer_keywords|is_correct)"/;

let db;
let ids;

afterEach(async () => {
  if (db) await db.close();
  db = null;
});

async function setup({ before, sql = quizAnswers } = {}) {
  const { PGlite } = require(harness);
  db = new PGlite();
  await db.exec(supabaseStandIn);
  for (const part of schema) await db.exec(part);
  await db.exec(enrolmentStandIn);
  ids = {};
  for (const [id, role] of [
    [ALICE, "student"],
    [BOB, "student"],
    [CAROL, "creator"],
    [PAT, "professor"],
    [PRU, "professor"],
  ]) {
    const email = `${role}-${id.slice(-2)}@uni.edu`;
    await db.query("insert into auth.users (id, email) values ($1, $2)", [
      id,
      email,
    ]);
    await db.query(
      "insert into profiles (id, email, full_name, role) values ($1, $2, $3, $4)",
      [id, email, `Person ${id.slice(-2)}`, role]
    );
  }
  const one = async (text, params) => (await db.query(text, params)).rows[0].id;
  const version = await one(
    "insert into content_versions (version_number, status, created_by) values ('1.0', 'published', $1) returning id",
    [CAROL]
  );
  const chapter = (slug, status, order) =>
    one(
      "insert into modules (content_version_id, title, slug, order_index, status, created_by) values ($1, $2, $2, $3, $4, $5) returning id",
      [version, slug, order, status, CAROL]
    );
  ids.retina = await chapter("the-retina", "published", 2);
  ids.stress = await chapter("stress", "draft", 4);
  ids.course = await one(
    "insert into courses (professor_id, title, is_published) values ($1, 'NEUR 101', true) returning id",
    [PAT]
  );
  await db.query(
    "insert into course_enrollments (course_id, student_id) values ($1, $2)",
    [ids.course, ALICE]
  );

  const quiz = (key, fields) =>
    one(
      `insert into quizzes (title, module_id, course_id, is_published, show_correct_answers, passing_score, created_by)
       values ($1, $2, $3, $4, $5, 70, $6) returning id`,
      [
        key,
        fields.module ?? null,
        fields.course ?? null,
        fields.published,
        fields.show ?? true,
        fields.by ?? CAROL,
      ]
    );
  const question = (quizId, order, type, text, options, answer, points = 1) =>
    one(
      `insert into quiz_questions (quiz_id, order_index, question_type, question_text, options, correct_answer, answer_keywords, points)
       values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
      [
        quizId,
        order,
        type,
        text,
        options === null ? null : JSON.stringify(options),
        answer,
        type === "short_answer" ? [KEYWORD] : null,
        points,
      ]
    );

  // The quiz readers take: visible, in a published chapter.
  ids.open = await quiz("open", { module: ids.retina, published: true });
  ids.q1 = await question(
    ids.open,
    0,
    "multiple_choice",
    "Which cells catch light?",
    ["Ganglion cells", SECRET_MC, "Amacrine cells"],
    SECRET_MC
  );
  ids.q2 = await question(
    ids.open,
    1,
    "true_false",
    "Rods work in dim light.",
    null,
    "True"
  );
  ids.q3 = await question(
    ids.open,
    2,
    "short_answer",
    "Name the rod pigment.",
    null,
    SECRET_SHORT,
    2
  );
  // The older seed's shape: options as objects, the answer an option id. An
  // extra key on an option must not reach the reader.
  ids.q4 = await question(
    ids.open,
    3,
    "multiple_choice",
    "Where is acuity highest?",
    [
      { id: 0, text: "Periphery", is_correct: false },
      { id: 1, text: "Fovea", is_correct: true },
    ],
    SECRET_OBJECT
  );

  // Marked hidden, in a published chapter.
  ids.hidden = await quiz("hidden", { module: ids.retina, published: false });
  ids.hiddenQ = await question(
    ids.hidden,
    0,
    "true_false",
    "Hidden?",
    null,
    "True"
  );
  // Marked visible, in a chapter that is still a draft.
  ids.draft = await quiz("draft-chapter", {
    module: ids.stress,
    published: true,
  });
  await question(ids.draft, 0, "true_false", "Draft?", null, "False");
  // Pat's own quiz for the course, which does not show its answers.
  ids.pats = await quiz("pats", {
    course: ids.course,
    published: true,
    show: false,
    by: PAT,
  });
  ids.patsQ = await question(
    ids.pats,
    0,
    "true_false",
    "Course question?",
    null,
    "False"
  );

  if (before) await before();
  if (sql) await db.exec(sql);
}

// One PostgREST-style request: anon (user null) or a signed-in user.
async function as(user, fn) {
  await db.exec(user ? "set role authenticated" : "set role anon");
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [
    user || "",
  ]);
  try {
    return await fn();
  } finally {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub', '', false)");
  }
}

const rows = (user, text, params) =>
  as(user, async () => (await db.query(text, params)).rows);
const getQuiz = async (user, id) =>
  (await rows(user, "select public.get_quiz($1) as quiz", [id]))[0].quiz;
const submit = async (user, id, answers, startedAt = null) =>
  (
    await rows(user, "select public.submit_quiz($1, $2, $3) as result", [
      id,
      JSON.stringify(answers),
      startedAt,
    ])
  )[0].result;
// Everything the owner sees, past RLS.
const stored = async (text, params) => (await db.query(text, params)).rows;

const ALL_RIGHT = () => ({
  [ids.q1]: SECRET_MC,
  [ids.q2]: "True",
  [ids.q3]: "  rhodopsin ",
  [ids.q4]: SECRET_OBJECT,
});

describe.skipIf(!harness)(
  "quiz answers stay on the server (OPENBRAIN-70) in isolated PGlite",
  () => {
    it("shows the hole it closes: before, anon reads every answer", async () => {
      let before;
      await setup({
        before: async () => {
          before = await rows(
            null,
            "select correct_answer from quiz_questions order by correct_answer"
          );
        },
      });
      expect(before.map((r) => r.correct_answer)).toContain(SECRET_MC);
      expect(before.length).toBe(7);
    });

    describe("anon", () => {
      it("cannot read quiz_questions, its answer column, attempts or answers", async () => {
        await setup();
        for (const text of [
          "select * from quiz_questions",
          "select correct_answer from quiz_questions",
          "select id from quiz_questions",
          "select count(*) from quiz_questions",
          "select * from quiz_attempts",
          "select * from quiz_answers",
          "select q.title, qq.correct_answer from quizzes q join quiz_questions qq on qq.quiz_id = q.id",
        ])
          await expect(rows(null, text), text).rejects.toThrow(
            /permission denied/
          );
        await expect(
          rows(null, "update quiz_questions set correct_answer = 'x'")
        ).rejects.toThrow(/permission denied/);
      });

      it("gets an open quiz's questions with no answer in them, by any field", async () => {
        await setup();
        const quiz = await getQuiz(null, ids.open);
        expect(quiz.title).toBe("open");
        expect(quiz.quiz_questions.map((q) => q.id)).toEqual([
          ids.q1,
          ids.q2,
          ids.q3,
          ids.q4,
        ]);
        for (const q of quiz.quiz_questions)
          expect(Object.keys(q).sort()).toEqual([
            "id",
            "options",
            "order_index",
            "points",
            "question_text",
            "question_type",
            "quiz_id",
          ]);
        // String options pass through; object options keep id and text only.
        expect(quiz.quiz_questions[0].options).toEqual([
          "Ganglion cells",
          SECRET_MC,
          "Amacrine cells",
        ]);
        expect(quiz.quiz_questions[3].options).toEqual([
          { id: 0, text: "Periphery" },
          { id: 1, text: "Fovea" },
        ]);
        const text = JSON.stringify(quiz);
        expect(text).not.toMatch(ANSWER_KEYS);
        expect(text).not.toContain(SECRET_SHORT);
        expect(text).not.toContain(KEYWORD);
      });

      it("gets nothing for a hidden quiz, a draft chapter's quiz or a made-up id", async () => {
        await setup();
        expect(await getQuiz(null, ids.hidden)).toBe(null);
        expect(await getQuiz(null, ids.draft)).toBe(null);
        expect(
          await getQuiz(null, "00000000-0000-0000-0000-0000000000ff")
        ).toBe(null);
      });

      it("lists only open quizzes and counts only their questions", async () => {
        await setup();
        const listed = await rows(
          null,
          "select title from quizzes order by title"
        );
        expect(listed.map((r) => r.title)).toEqual(["open", "pats"]);
        const counts = await rows(
          null,
          "select * from public.quiz_question_counts($1::uuid[]) order by question_count",
          [[ids.open, ids.hidden, ids.draft, ids.pats]]
        );
        expect(counts).toEqual([
          { quiz_id: ids.pats, question_count: 1 },
          { quiz_id: ids.open, question_count: 4 },
        ]);
      });

      it("cannot hand in a quiz, so cannot buy the answers with a blank attempt", async () => {
        await setup();
        await expect(submit(null, ids.open, {})).rejects.toThrow(
          /permission denied/
        );
        expect(await stored("select id from quiz_attempts")).toEqual([]);
      });
    });

    describe("a student", () => {
      it("reads no question row and no answer before handing in", async () => {
        await setup();
        expect(await rows(ALICE, "select * from quiz_questions")).toEqual([]);
        expect(
          await rows(
            ALICE,
            "select qq.correct_answer from quizzes q join quiz_questions qq on qq.quiz_id = q.id"
          )
        ).toEqual([]);
        const quiz = await getQuiz(ALICE, ids.open);
        expect(JSON.stringify(quiz)).not.toMatch(ANSWER_KEYS);
        expect(await getQuiz(ALICE, ids.hidden)).toBe(null);
        expect(
          (await rows(ALICE, "select title from quizzes order by title")).map(
            (r) => r.title
          )
        ).toEqual(["open", "pats"]);
      });

      it("is graded on the server and sees the answers only in the result", async () => {
        await setup();
        const result = await submit(ALICE, ids.open, {
          [ids.q1]: "Ganglion cells", // wrong
          [ids.q2]: "True",
          [ids.q3]: "  rhodopsin ", // case and spaces don't matter
          // q4 left out: wrong
          "00000000-0000-0000-0000-0000000000ee": "not a question",
        });
        expect(result).toMatchObject({
          score: 50,
          passed: false,
          correct_count: 2,
          total: 4,
          passing_score: 70,
          answers_shown: true,
        });
        expect(result.feedback).toEqual([
          { question_id: ids.q1, is_correct: false, correct_answer: SECRET_MC },
          { question_id: ids.q2, is_correct: true, correct_answer: "True" },
          {
            question_id: ids.q3,
            is_correct: true,
            correct_answer: SECRET_SHORT,
          },
          {
            question_id: ids.q4,
            is_correct: false,
            correct_answer: SECRET_OBJECT,
          },
        ]);

        // Stored for Alice, finished, out of 100.
        const [attempt] = await stored("select * from quiz_attempts");
        expect(attempt).toMatchObject({
          id: result.attempt_id,
          quiz_id: ids.open,
          student_id: ALICE,
          user_id: ALICE,
          status: "completed",
          score: 50,
          total_points: 100,
          passed: false,
        });
        expect(attempt.completed_at).not.toBe(null);
        const answers = await stored(
          "select question_id, selected_answer, is_correct, points_earned from quiz_answers order by created_at, question_id"
        );
        expect(answers).toHaveLength(4);
        expect(answers.find((a) => a.question_id === ids.q3)).toMatchObject({
          is_correct: true,
          points_earned: 2,
        });
        expect(answers.find((a) => a.question_id === ids.q4)).toMatchObject({
          selected_answer: null,
          is_correct: false,
          points_earned: 0,
        });
      });

      it("passes with every answer right, and the time taken is kept", async () => {
        await setup();
        const started = new Date(Date.now() - 90_000).toISOString();
        const result = await submit(ALICE, ids.open, ALL_RIGHT(), started);
        expect(result).toMatchObject({ score: 100, passed: true, total: 4 });
        expect(result.time_taken_seconds).toBeGreaterThanOrEqual(89);
        expect(result.time_taken_seconds).toBeLessThan(120);
        // A start time in the future is ignored, not trusted.
        const odd = await submit(
          ALICE,
          ids.open,
          ALL_RIGHT(),
          new Date(Date.now() + 3_600_000).toISOString()
        );
        expect(odd.time_taken_seconds).toBe(null);
      });

      it("gets right and wrong but no answers when the quiz does not show them", async () => {
        await setup();
        const result = await submit(ALICE, ids.pats, { [ids.patsQ]: "True" });
        expect(result.answers_shown).toBe(false);
        expect(result.feedback).toEqual([
          { question_id: ids.patsQ, is_correct: false },
        ]);
        expect(JSON.stringify(result)).not.toMatch(/"correct_answer"/);
      });

      it("cannot hand in a hidden quiz or one in a draft chapter", async () => {
        await setup();
        await expect(submit(ALICE, ids.hidden, {})).rejects.toThrow(
          /quiz_not_available/
        );
        await expect(submit(ALICE, ids.draft, {})).rejects.toThrow(
          /quiz_not_available/
        );
        await expect(submit(ALICE, ids.open, ["True"])).rejects.toThrow(
          /answers must be an object/
        );
        expect(await stored("select id from quiz_attempts")).toEqual([]);
      });

      it("cannot write a score: attempts and answers are read only", async () => {
        await setup();
        const { attempt_id: attempt } = await submit(ALICE, ids.open, {});
        await expect(
          rows(
            ALICE,
            "insert into quiz_attempts (quiz_id, student_id, score, passed) values ($1, $2, 100, true)",
            [ids.open, ALICE]
          )
        ).rejects.toThrow(/row-level security/);
        await rows(
          ALICE,
          "update quiz_attempts set score = 100, passed = true where id = $1",
          [attempt]
        );
        await rows(ALICE, "update quiz_answers set is_correct = true");
        await rows(ALICE, "delete from quiz_attempts where id = $1", [attempt]);
        await expect(
          rows(
            ALICE,
            "insert into quiz_answers (attempt_id, question_id, is_correct) values ($1, $2, true)",
            [attempt, ids.q1]
          )
        ).rejects.toThrow(/row-level security/);
        expect(
          await stored(
            "select score, passed from quiz_attempts where id = $1",
            [attempt]
          )
        ).toEqual([{ score: 0, passed: false }]);
        expect(
          await stored(
            "select count(*)::int as n from quiz_answers where is_correct"
          )
        ).toEqual([{ n: 0 }]);
      });

      it("reads their own attempts and answers, and nobody else's", async () => {
        await setup();
        await submit(ALICE, ids.open, ALL_RIGHT());
        expect(await rows(ALICE, "select score from quiz_attempts")).toEqual([
          { score: 100 },
        ]);
        expect(
          await rows(ALICE, "select count(*)::int as n from quiz_answers")
        ).toEqual([{ n: 4 }]);
        expect(await rows(BOB, "select * from quiz_attempts")).toEqual([]);
        expect(await rows(BOB, "select * from quiz_answers")).toEqual([]);
        // Having finished gives no access to the question rows either.
        expect(await rows(ALICE, "select * from quiz_questions")).toEqual([]);
      });
    });

    describe("a professor", () => {
      it("reads and edits the questions of their own quiz only", async () => {
        await setup();
        expect(
          await rows(PAT, "select quiz_id, correct_answer from quiz_questions")
        ).toEqual([{ quiz_id: ids.pats, correct_answer: "False" }]);
        await rows(
          PAT,
          "update quiz_questions set correct_answer = 'True' where id = $1",
          [ids.patsQ]
        );
        await rows(
          PAT,
          `insert into quiz_questions (quiz_id, order_index, question_type, question_text, correct_answer)
           values ($1, 1, 'true_false', 'Another?', 'True')`,
          [ids.pats]
        );
        expect(
          await stored(
            "select correct_answer from quiz_questions where quiz_id = $1 order by order_index",
            [ids.pats]
          )
        ).toEqual([{ correct_answer: "True" }, { correct_answer: "True" }]);

        // Not the book's quiz, and not another professor's.
        await rows(PAT, "update quiz_questions set correct_answer = 'x'");
        await expect(
          rows(
            PAT,
            `insert into quiz_questions (quiz_id, order_index, question_type, question_text, correct_answer)
             values ($1, 9, 'true_false', 'Sneak', 'True')`,
            [ids.open]
          )
        ).rejects.toThrow(/row-level security/);
        expect(
          await stored(
            "select correct_answer from quiz_questions where id = $1",
            [ids.q1]
          )
        ).toEqual([{ correct_answer: SECRET_MC }]);
        expect(await rows(PRU, "select * from quiz_questions")).toEqual([]);
        await rows(PRU, "update quizzes set title = 'mine now' where id = $1", [
          ids.pats,
        ]);
        expect(
          await stored("select title from quizzes where id = $1", [ids.pats])
        ).toEqual([{ title: "pats" }]);
      });

      it("makes, hides and deletes their own quiz, and sees it while hidden", async () => {
        await setup();
        const [{ id }] = await rows(
          PAT,
          "insert into quizzes (title, course_id, is_published, created_by) values ('draft of mine', $1, false, $2) returning id",
          [ids.course, PAT]
        );
        expect(
          (await rows(PAT, "select title from quizzes order by title")).map(
            (r) => r.title
          )
        ).toEqual(["draft of mine", "open", "pats"]);
        // Hidden from another professor and from students.
        for (const user of [PRU, ALICE])
          expect(
            (await rows(user, "select title from quizzes order by title")).map(
              (r) => r.title
            )
          ).toEqual(["open", "pats"]);
        // Not in someone else's name.
        await expect(
          rows(
            PRU,
            "insert into quizzes (title, is_published, created_by) values ('forged', true, $1)",
            [PAT]
          )
        ).rejects.toThrow(/row-level security/);
        await rows(PAT, "delete from quizzes where id = $1", [id]);
        expect(
          await stored("select id from quizzes where id = $1", [id])
        ).toEqual([]);
      });

      it("reads their students' attempts, and counts their hidden quiz's questions", async () => {
        await setup();
        await submit(ALICE, ids.pats, { [ids.patsQ]: "False" });
        await submit(BOB, ids.open, {});
        expect(
          await rows(PAT, "select student_id, score from quiz_attempts")
        ).toEqual([{ student_id: ALICE, score: 100 }]);
        expect(await rows(PRU, "select * from quiz_attempts")).toEqual([]);

        await db.query(
          "update quizzes set is_published = false where id = $1",
          [ids.pats]
        );
        const count = (user) =>
          rows(
            user,
            "select question_count from public.quiz_question_counts($1::uuid[])",
            [[ids.pats]]
          );
        expect(await count(PAT)).toEqual([{ question_count: 1 }]);
        expect(await count(PRU)).toEqual([]);
        expect(await count(ALICE)).toEqual([]);
      });
    });

    describe("a creator", () => {
      it("reads every quiz and question, hidden ones too, and edits them", async () => {
        await setup();
        expect(
          (await rows(CAROL, "select title from quizzes order by title")).map(
            (r) => r.title
          )
        ).toEqual(["draft-chapter", "hidden", "open", "pats"]);
        expect(
          await rows(CAROL, "select count(*)::int as n from quiz_questions")
        ).toEqual([{ n: 7 }]);
        await rows(
          CAROL,
          "update quiz_questions set correct_answer = 'False' where id = $1",
          [ids.hiddenQ]
        );
        await rows(
          CAROL,
          "update quizzes set is_published = true where id = $1",
          [ids.hidden]
        );
        expect(
          await stored(
            "select correct_answer from quiz_questions where id = $1",
            [ids.hiddenQ]
          )
        ).toEqual([{ correct_answer: "False" }]);
        // Now that it is visible, readers get it, still without the answer.
        const quiz = await getQuiz(null, ids.hidden);
        expect(quiz.quiz_questions).toHaveLength(1);
        expect(JSON.stringify(quiz)).not.toMatch(ANSWER_KEYS);
      });

      it("reads every attempt, and deleting a quiz takes its attempts and answers", async () => {
        await setup();
        await submit(ALICE, ids.open, ALL_RIGHT());
        await submit(BOB, ids.open, {});
        expect(
          await rows(CAROL, "select count(*)::int as n from quiz_attempts")
        ).toEqual([{ n: 2 }]);
        await rows(CAROL, "delete from quizzes where id = $1", [ids.open]);
        expect(
          await stored(
            "select (select count(*) from quiz_attempts)::int as attempts, (select count(*) from quiz_answers)::int as answers"
          )
        ).toEqual([{ attempts: 0, answers: 0 }]);
      });
    });

    describe("the migration itself", () => {
      it("runs twice and leaves the same policies", async () => {
        await setup();
        const policies = () =>
          stored(
            `select tablename, policyname, cmd from pg_policies
              where schemaname = 'public' and tablename like 'quiz%'
              order by tablename, policyname`
          );
        const first = await policies();
        await db.exec(quizAnswers);
        expect(await policies()).toEqual(first);
        expect(first.map((p) => `${p.tablename}: ${p.policyname} (${p.cmd})`))
          .toMatchInlineSnapshot(`
          [
            "quiz_answers: Readers read their own quiz answers (SELECT)",
            "quiz_attempts: Creators read quiz attempts (SELECT)",
            "quiz_attempts: Professors read their students' quiz attempts (SELECT)",
            "quiz_attempts: Readers read their own quiz attempts (SELECT)",
            "quiz_questions: Creators manage quiz questions (ALL)",
            "quiz_questions: Professors manage their own quiz questions (ALL)",
            "quizzes: Creators manage quizzes (ALL)",
            "quizzes: Professors manage their own quizzes (ALL)",
            "quizzes: Read open quizzes (SELECT)",
          ]
        `);
      });

      it("removes a read policy somebody added by hand", async () => {
        await setup({
          before: () =>
            db.exec(
              `create policy "Hand made" on quiz_questions for select using (true)`
            ),
        });
        expect(await rows(ALICE, "select * from quiz_questions")).toEqual([]);
      });

      it("fails, changing nothing, if anon could still read the questions", async () => {
        const leaky = quizAnswers.replace(
          "revoke all on public.quiz_questions from anon;",
          ""
        );
        expect(leaky).not.toBe(quizAnswers);
        await setup({ sql: null });
        await expect(db.exec(`begin;\n${leaky}\ncommit;`)).rejects.toThrow(
          /anon can still read quiz_questions/
        );
        await db.exec("rollback");
      });

      it("fails if an open policy on the questions is left in place", async () => {
        const leaky = quizAnswers.replace(
          "revoke all on public.quiz_questions from anon;",
          `revoke all on public.quiz_questions from anon;
           create policy "Left open" on public.quiz_questions for select to authenticated using (true);`
        );
        await setup({ sql: null });
        await expect(db.exec(leaky)).rejects.toThrow(
          /unexpected or open policies on quiz_questions/
        );
      });
    });
  }
);
