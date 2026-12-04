// @vitest-environment node
/** Isolated execution test for 20261204220200_quiz_single_attempt.sql
 * (OPENBRAIN-73). Run with
 *   HISTORY_SQL_HARNESS=/absolute/path/to/@electric-sql/pglite npx vitest run \
 *     --pool=forks src/__tests__/quizSingleAttempt.sql.test.js
 * It skips when that variable is absent, like the other *.sql.test.js files.
 *
 * It applies the REAL migrations that define the quiz tables and
 * submit_quiz() (the same list as quizAnswersServerSide.sql.test.js), then
 * this one, on the same small Supabase stand-in: the anon and authenticated
 * roles, auth.uid() read from request.jwt.claim.sub, and Supabase's default
 * grants. Each request runs under SET ROLE with that claim. Not modelled:
 * PostgREST itself, and two submissions arriving at the same instant (PGlite
 * has one connection; the advisory lock is what covers that).
 */
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const harness = process.env.HISTORY_SQL_HARNESS;
const migration = (name) =>
  readFileSync(`supabase/migrations/${name}.sql`, "utf8");
const singleAttempt = migration("20261204220200_quiz_single_attempt");
const schema = [
  migration("20250101000000_initial_schema").replace(
    /^CREATE EXTENSION .*$/gm,
    ""
  ),
  migration("20250220000000_add_highlight_tags"),
  migration("20250220000002_demo_features_setup"),
  migration("20260923000000_rls_lockdown_content_and_profiles"),
  migration("20260923020000_creator_reads_and_trending"),
  migration("20261203700000_quiz_answers_server_side"),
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

let db;
let ids;

afterEach(async () => {
  if (db) await db.close();
  db = null;
});

async function setup({ sql = singleAttempt } = {}) {
  const { PGlite } = require(harness);
  db = new PGlite();
  await db.exec(supabaseStandIn);
  for (const part of schema) await db.exec(part);
  ids = {};
  for (const [id, role] of [
    [ALICE, "student"],
    [BOB, "student"],
    [CAROL, "creator"],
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
  // once: one attempt. many: as often as you like. unset: the column is null.
  for (const [key, allow, published] of [
    ["once", false, true],
    ["many", true, true],
    ["unset", null, true],
    ["hiddenOnce", false, false],
  ]) {
    ids[key] = await one(
      "insert into quizzes (title, module_id, is_published, allow_multiple_attempts, passing_score, created_by) values ($1, $2, $3, $4, 50, $5) returning id",
      [key, ids.retina, published, allow, CAROL]
    );
    ids[`${key}Q1`] = await one(
      "insert into quiz_questions (quiz_id, order_index, question_type, question_text, correct_answer) values ($1, 0, 'true_false', 'Rods work in dim light.', 'True') returning id",
      [ids[key]]
    );
    ids[`${key}Q2`] = await one(
      "insert into quiz_questions (quiz_id, order_index, question_type, question_text, correct_answer) values ($1, 1, 'short_answer', 'The pit at the centre of the retina?', 'Fovea') returning id",
      [ids[key]]
    );
  }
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
const submit = async (user, key, first = "True", second = " fovea ") =>
  as(
    user,
    async () =>
      (
        await db.query("select public.submit_quiz($1, $2, null) as result", [
          ids[key],
          JSON.stringify({
            [ids[`${key}Q1`]]: first,
            [ids[`${key}Q2`]]: second,
          }),
        ])
      ).rows[0].result
  );
// Everything the owner sees, past RLS.
const count = async (text, params) =>
  Number(
    (await db.query(`select count(*) as n from ${text}`, params)).rows[0].n
  );
const attempts = (key, user) =>
  count("quiz_attempts where quiz_id = $1 and student_id = $2", [
    ids[key],
    user,
  ]);

describe.skipIf(!harness)(
  "submit_quiz and allow_multiple_attempts (OPENBRAIN-73) in isolated PGlite",
  () => {
    it("before the migration, a one-attempt quiz could be taken again and again", async () => {
      await setup({ sql: null });
      await submit(ALICE, "once");
      await submit(ALICE, "once", "False");
      expect(await attempts("once", ALICE)).toBe(2);
    });

    it("grades and stores the first attempt at a one-attempt quiz as before", async () => {
      await setup();
      const result = await submit(ALICE, "once");
      expect(result).toMatchObject({
        score: 100,
        passed: true,
        correct_count: 2,
        total: 2,
        passing_score: 50,
        answers_shown: true,
      });
      expect(result.feedback).toHaveLength(2);
      expect(Object.keys(result).sort()).toEqual([
        "answers_shown",
        "attempt_id",
        "correct_count",
        "feedback",
        "passed",
        "passing_score",
        "score",
        "time_taken_seconds",
        "total",
      ]);
      expect(await attempts("once", ALICE)).toBe(1);
      expect(
        await count("quiz_answers where attempt_id = $1", [result.attempt_id])
      ).toBe(2);
    });

    it("refuses a second attempt with quiz_already_taken and writes nothing", async () => {
      await setup();
      const first = await submit(ALICE, "once", "False", "nope");
      expect(first.score).toBe(0);
      const before = {
        attempts: await count("quiz_attempts"),
        answers: await count("quiz_answers"),
      };
      await expect(submit(ALICE, "once")).rejects.toThrow("quiz_already_taken");
      await expect(submit(ALICE, "once")).rejects.toMatchObject({
        code: "P0001",
      });
      expect({
        attempts: await count("quiz_attempts"),
        answers: await count("quiz_answers"),
      }).toEqual(before);
      // The score that stands is the first one.
      expect(
        (
          await db.query(
            "select score from quiz_attempts where quiz_id = $1 and student_id = $2",
            [ids.once, ALICE]
          )
        ).rows
      ).toEqual([{ score: 0 }]);
    });

    it("is per reader: another student still takes it, once", async () => {
      await setup();
      await submit(ALICE, "once");
      expect((await submit(BOB, "once")).score).toBe(100);
      await expect(submit(BOB, "once")).rejects.toThrow("quiz_already_taken");
      expect(await attempts("once", BOB)).toBe(1);
    });

    it("is per quiz: the same student takes another quiz", async () => {
      await setup();
      await submit(ALICE, "once");
      expect((await submit(ALICE, "many")).score).toBe(100);
    });

    it("leaves a quiz that allows it, or says nothing, open to any number of attempts", async () => {
      await setup();
      for (const key of ["many", "unset"]) {
        await submit(ALICE, key);
        await submit(ALICE, key, "False");
        await submit(ALICE, key);
        expect(await attempts(key, ALICE)).toBe(3);
      }
    });

    it("does not count an attempt that was started and never handed in", async () => {
      await setup();
      await db.query(
        "insert into quiz_attempts (quiz_id, student_id, user_id, status) values ($1, $2, $2, 'in_progress')",
        [ids.once, ALICE]
      );
      expect((await submit(ALICE, "once")).score).toBe(100);
      await expect(submit(ALICE, "once")).rejects.toThrow("quiz_already_taken");
    });

    it("opens again when the quiz is changed to allow more attempts", async () => {
      await setup();
      await submit(ALICE, "once");
      await db.query(
        "update quizzes set allow_multiple_attempts = true where id = $1",
        [ids.once]
      );
      expect((await submit(ALICE, "once")).score).toBe(100);
      expect(await attempts("once", ALICE)).toBe(2);
    });

    it("holds a creator to it as well", async () => {
      await setup();
      await submit(CAROL, "once");
      await expect(submit(CAROL, "once")).rejects.toThrow("quiz_already_taken");
    });

    it("still says a hidden quiz is not available, taken or not", async () => {
      await setup();
      await db.query(
        "insert into quiz_attempts (quiz_id, student_id, user_id, status, score) values ($1, $2, $2, 'completed', 90)",
        [ids.hiddenOnce, ALICE]
      );
      await expect(submit(ALICE, "hiddenOnce")).rejects.toThrow(
        "quiz_not_available"
      );
      await expect(submit(BOB, "hiddenOnce")).rejects.toThrow(
        "quiz_not_available"
      );
    });

    it("is still closed to anon", async () => {
      await setup();
      await expect(submit(null, "once")).rejects.toThrow(/permission denied/);
    });

    it("can be run twice", async () => {
      await setup();
      await db.exec(singleAttempt);
      await submit(ALICE, "once");
      await expect(submit(ALICE, "once")).rejects.toThrow("quiz_already_taken");
      expect(await count("pg_proc where proname = 'submit_quiz'")).toBe(1);
    });

    it("fails its own check if the refusal is taken out", async () => {
      await setup({ sql: null });
      const without = singleAttempt.replace(
        / {2}-- OPENBRAIN-73 ▼[\s\S]*? {2}-- OPENBRAIN-73 ▲\n\n/,
        ""
      );
      expect(without).not.toBe(singleAttempt);
      await expect(db.exec(without)).rejects.toThrow(
        /single-attempt refusal is missing/
      );
    });
  }
);
