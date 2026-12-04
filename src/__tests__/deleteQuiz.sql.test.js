// @vitest-environment node
/** Isolated execution test for 20261204210000_delete_quiz.sql (OPENBRAIN-72,
 * D5). Run with
 *   HISTORY_SQL_HARNESS=/absolute/path/to/@electric-sql/pglite npx vitest run \
 *     --pool=forks src/__tests__/deleteQuiz.sql.test.js
 * It skips when that variable is absent, like the other *.sql.test.js files.
 *
 * Same stand-in as quizAnswersServerSide.sql.test.js: the real migrations
 * that define the quiz tables and their policies, the anon and authenticated
 * roles, and auth.uid() read from request.jwt.claim.sub, each request under
 * SET ROLE. Not modelled: PostgREST (the 404 while the function is missing,
 * the 403 it makes of 42501) and production data.
 */
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const harness = process.env.HISTORY_SQL_HARNESS;
const migration = (name) =>
  readFileSync(`supabase/migrations/${name}.sql`, "utf8");
const deleteQuiz = migration("20261204210000_delete_quiz");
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

const ALICE = "00000000-0000-0000-0000-00000000000a"; // student
const BOB = "00000000-0000-0000-0000-00000000000b"; // student
const CAROL = "00000000-0000-0000-0000-00000000000c"; // creator
const PAT = "00000000-0000-0000-0000-0000000000a1"; // professor, owns a quiz
const PRU = "00000000-0000-0000-0000-0000000000a2"; // another professor

let db;
let ids;

afterEach(async () => {
  if (db) await db.close();
  db = null;
});

async function setup({ withQuizAnswers = true, sql = deleteQuiz } = {}) {
  const { PGlite } = require(harness);
  db = new PGlite();
  await db.exec(supabaseStandIn);
  for (const part of schema) await db.exec(part);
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
  ids.retina = await one(
    "insert into modules (content_version_id, title, slug, order_index, status, created_by) values ($1, 'The Retina', 'the-retina', 2, 'published', $2) returning id",
    [version, CAROL]
  );
  ids.course = await one(
    "insert into courses (professor_id, title, is_published) values ($1, 'NEUR 101', true) returning id",
    [PAT]
  );

  // A quiz with `questions` questions, each answered by every student named.
  const quiz = async (title, { module, course, by, questions, takenBy }) => {
    const id = await one(
      "insert into quizzes (title, module_id, course_id, is_published, created_by) values ($1, $2, $3, true, $4) returning id",
      [title, module ?? null, course ?? null, by]
    );
    const questionIds = [];
    for (let i = 0; i < questions; i++)
      questionIds.push(
        await one(
          "insert into quiz_questions (quiz_id, order_index, question_type, question_text, correct_answer) values ($1, $2, 'true_false', $3, 'True') returning id",
          [id, i, `${title} question ${i + 1}`]
        )
      );
    for (const student of takenBy) {
      const attempt = await one(
        "insert into quiz_attempts (quiz_id, student_id, score, total_points, status) values ($1, $2, 100, 100, 'completed') returning id",
        [id, student]
      );
      for (const question of questionIds)
        await db.query(
          "insert into quiz_answers (attempt_id, question_id, is_correct) values ($1, $2, true)",
          [attempt, question]
        );
    }
    return id;
  };
  ids.retinaQuiz = await quiz("Retina quiz", {
    module: ids.retina,
    by: CAROL,
    questions: 3,
    takenBy: [ALICE, BOB],
  });
  ids.patsQuiz = await quiz("Pat's quiz", {
    course: ids.course,
    by: PAT,
    questions: 2,
    takenBy: [ALICE],
  });

  if (withQuizAnswers) await db.exec(quizAnswers);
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
const call = async (user, quizId) =>
  as(
    user,
    async () =>
      (await db.query("select public.delete_quiz($1) as gone", [quizId]))
        .rows[0].gone
  );
// What is left of a quiz, past RLS: [quizzes, questions, attempts, answers].
async function left(quizId) {
  const count = async (text) =>
    Number((await db.query(text, [quizId])).rows[0].n);
  return [
    await count("select count(*) n from quizzes where id = $1"),
    await count("select count(*) n from quiz_questions where quiz_id = $1"),
    await count("select count(*) n from quiz_attempts where quiz_id = $1"),
    await count(
      "select count(*) n from quiz_answers a join quiz_attempts t on t.id = a.attempt_id where t.quiz_id = $1"
    ),
  ];
}

describe.skipIf(!harness)(
  "delete_quiz deletes a quiz whole (OPENBRAIN-72) in isolated PGlite",
  () => {
    it("a creator deletes a quiz with its questions, attempts and answers, and nothing else", async () => {
      await setup();
      expect(await left(ids.retinaQuiz)).toEqual([1, 3, 2, 6]);

      const gone = await call(CAROL, ids.retinaQuiz);

      expect(gone).toEqual({
        id: ids.retinaQuiz,
        title: "Retina quiz",
        questions: 3,
        attempts: 2,
      });
      expect(await left(ids.retinaQuiz)).toEqual([0, 0, 0, 0]);
      expect(await left(ids.patsQuiz)).toEqual([1, 2, 1, 2]);
    });

    it("the professor who owns a quiz deletes it; a creator may delete it too", async () => {
      await setup();
      expect((await call(PAT, ids.patsQuiz)).attempts).toBe(1);
      expect(await left(ids.patsQuiz)).toEqual([0, 0, 0, 0]);

      await setup();
      expect((await call(CAROL, ids.patsQuiz)).questions).toBe(2);
      expect(await left(ids.patsQuiz)).toEqual([0, 0, 0, 0]);
    });

    it.each([
      ["another professor", PRU, "patsQuiz"],
      ["a professor, of a chapter's quiz", PAT, "retinaQuiz"],
      ["a student who took it", ALICE, "retinaQuiz"],
    ])(
      "%s is refused with 42501 and nothing is deleted",
      async (_who, user, key) => {
        await setup();
        const before = await left(ids[key]);
        await expect(call(user, ids[key])).rejects.toMatchObject({
          code: "42501",
        });
        expect(await left(ids[key])).toEqual(before);
      }
    );

    it("anon cannot call it at all", async () => {
      await setup();
      await expect(call(null, ids.retinaQuiz)).rejects.toThrow(
        /permission denied for function delete_quiz/
      );
      expect(await left(ids.retinaQuiz)).toEqual([1, 3, 2, 6]);
    });

    it("answers null for a quiz that is already gone, to anyone signed in", async () => {
      await setup();
      const missing = "00000000-0000-0000-0000-0000000000ff";
      expect(await call(CAROL, missing)).toBe(null);
      expect(await call(ALICE, missing)).toBe(null);
      await call(CAROL, ids.retinaQuiz);
      expect(await call(CAROL, ids.retinaQuiz)).toBe(null);
    });

    it("is all or nothing: a failure at the last step leaves the quiz whole", async () => {
      await setup();
      await db.exec(`
        create function refuse_quiz_delete() returns trigger language plpgsql as
          $$ begin raise exception 'simulated failure'; end $$;
        create trigger refuse_quiz_delete before delete on quizzes
          for each row execute function refuse_quiz_delete();
      `);
      await expect(call(CAROL, ids.retinaQuiz)).rejects.toThrow(
        /simulated failure/
      );
      expect(await left(ids.retinaQuiz)).toEqual([1, 3, 2, 6]);
    });

    it("does not lean on the foreign keys' cascade", async () => {
      await setup();
      // The keys as RESTRICT: a plain delete of the quiz row would be refused.
      await db.exec(`
        alter table quiz_questions drop constraint quiz_questions_quiz_id_fkey,
          add constraint quiz_questions_quiz_id_fkey foreign key (quiz_id) references quizzes(id);
        alter table quiz_attempts drop constraint quiz_attempts_quiz_id_fkey,
          add constraint quiz_attempts_quiz_id_fkey foreign key (quiz_id) references quizzes(id);
        alter table quiz_answers drop constraint quiz_answers_attempt_id_fkey,
          add constraint quiz_answers_attempt_id_fkey foreign key (attempt_id) references quiz_attempts(id);
        alter table quiz_answers drop constraint quiz_answers_question_id_fkey,
          add constraint quiz_answers_question_id_fkey foreign key (question_id) references quiz_questions(id);
      `);
      await call(CAROL, ids.retinaQuiz);
      expect(await left(ids.retinaQuiz)).toEqual([0, 0, 0, 0]);
    });

    it("before the push: the dashboard's one DELETE of the quiz row takes the rest with it", async () => {
      // What deleteQuizWhole falls back to while the function answers 404.
      await setup({ sql: null });
      await as(CAROL, () =>
        db.query("delete from quizzes where id = $1", [ids.retinaQuiz])
      );
      expect(await left(ids.retinaQuiz)).toEqual([0, 0, 0, 0]);
      // And a student's same request deletes nothing (RLS), without an error.
      await as(ALICE, () =>
        db.query("delete from quizzes where id = $1", [ids.patsQuiz])
      );
      expect(await left(ids.patsQuiz)).toEqual([1, 2, 1, 2]);
    });

    it("can be pushed twice, and changes no table, policy or grant on a table", async () => {
      await setup({ sql: null });
      const snapshot = async () => ({
        policies: (
          await db.query(
            "select tablename, policyname, cmd, qual, with_check from pg_policies where schemaname = 'public' order by 1, 2"
          )
        ).rows,
        grants: (
          await db.query(
            "select table_name, grantee, privilege_type from information_schema.role_table_grants where table_schema = 'public' order by 1, 2, 3"
          )
        ).rows,
      });
      const before = await snapshot();
      await db.exec(deleteQuiz);
      await db.exec(deleteQuiz);
      expect(await snapshot()).toEqual(before);
      expect((await call(CAROL, ids.retinaQuiz)).questions).toBe(3);
    });

    it("refuses to be pushed before 20261203700000, which it needs", async () => {
      await expect(setup({ withQuizAnswers: false })).rejects.toThrow(
        /needs is_creator\(\) and owns_quiz\(uuid\)/
      );
    });
  }
);
