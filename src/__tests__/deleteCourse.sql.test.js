// @vitest-environment node
/** Isolated execution test for 20261204220000_delete_course.sql
 * (OPENBRAIN-73, P5). Run with
 *   HISTORY_SQL_HARNESS=/absolute/path/to/@electric-sql/pglite npx vitest run \
 *     --pool=forks src/__tests__/deleteCourse.sql.test.js
 * It skips when that variable is absent, like the other *.sql.test.js files.
 *
 * It applies the REAL migrations that define the course and quiz tables and
 * their policies (the same list as quizAnswersServerSide.sql.test.js, plus
 * that migration itself), then this one, on the same small Supabase
 * stand-in: the anon and authenticated roles, auth.uid() read from
 * request.jwt.claim.sub, and Supabase's default grants. Each request runs
 * under SET ROLE with that claim. Not modelled: PostgREST itself (the 404
 * for a missing function) and production data.
 */
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const harness = process.env.HISTORY_SQL_HARNESS;
const migration = (name) =>
  readFileSync(`supabase/migrations/${name}.sql`, "utf8");
const deleteCourse = migration("20261204220000_delete_course");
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

const ALICE = "00000000-0000-0000-0000-00000000000a"; // student, in both courses
const BOB = "00000000-0000-0000-0000-00000000000b"; // student, in Pat's course
const CAROL = "00000000-0000-0000-0000-00000000000c"; // creator
const PAT = "00000000-0000-0000-0000-0000000000a1"; // professor, owns NEUR 101
const PRU = "00000000-0000-0000-0000-0000000000a2"; // professor, owns PSYC 200

let db;
let ids;

afterEach(async () => {
  if (db) await db.close();
  db = null;
});

async function setup({ sql = deleteCourse } = {}) {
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
  const chapter = (slug, order) =>
    one(
      "insert into modules (content_version_id, title, slug, order_index, status, created_by) values ($1, $2, $2, $3, 'published', $4) returning id",
      [version, slug, order, CAROL]
    );
  ids.history = await chapter("foundations-of-neuroscience", 1);
  ids.retina = await chapter("the-retina", 2);

  const course = (title, professor) =>
    one(
      "insert into courses (professor_id, title, is_published) values ($1, $2, true) returning id",
      [professor, title]
    );
  ids.pats = await course("NEUR 101", PAT);
  ids.prus = await course("PSYC 200", PRU);
  for (const [courseId, student] of [
    [ids.pats, ALICE],
    [ids.pats, BOB],
    [ids.prus, ALICE],
  ])
    await db.query(
      "insert into course_enrollments (course_id, student_id) values ($1, $2)",
      [courseId, student]
    );
  for (const [courseId, moduleId, order] of [
    [ids.pats, ids.history, 0],
    [ids.pats, ids.retina, 1],
    [ids.prus, ids.retina, 0],
  ])
    await db.query(
      "insert into course_modules (course_id, module_id, order_index) values ($1, $2, $3)",
      [courseId, moduleId, order]
    );

  // A quiz of each course, each taken once by Alice.
  for (const key of ["pats", "prus"]) {
    const quiz = await one(
      "insert into quizzes (title, course_id, is_published, created_by) values ($1, $2, true, $3) returning id",
      [`${key} quiz`, ids[key], key === "pats" ? PAT : PRU]
    );
    const question = await one(
      "insert into quiz_questions (quiz_id, order_index, question_type, question_text, correct_answer) values ($1, 0, 'true_false', 'Rods work in dim light.', 'True') returning id",
      [quiz]
    );
    const attempt = await one(
      "insert into quiz_attempts (quiz_id, student_id, user_id, status, score) values ($1, $2, $2, 'completed', 100) returning id",
      [quiz, ALICE]
    );
    await db.query(
      "insert into quiz_answers (attempt_id, question_id, answer_text, is_correct) values ($1, $2, 'True', true)",
      [attempt, question]
    );
    ids[`${key}Quiz`] = quiz;
  }
  // A chapter quiz that belongs to no course: it must survive.
  ids.chapterQuiz = await one(
    "insert into quizzes (title, module_id, is_published, created_by) values ('retina quiz', $1, true, $2) returning id",
    [ids.retina, CAROL]
  );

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
const remove = async (user, id) =>
  (await rows(user, "select public.delete_course($1) as result", [id]))[0]
    .result;
// Everything the owner sees, past RLS.
const count = async (text, params) =>
  Number(
    (await db.query(`select count(*) as n from ${text}`, params)).rows[0].n
  );

// What exists for a course, in every table a delete reaches.
const census = async (courseId) => ({
  courses: await count("courses where id = $1", [courseId]),
  enrolments: await count("course_enrollments where course_id = $1", [
    courseId,
  ]),
  chapters: await count("course_modules where course_id = $1", [courseId]),
  quizzes: await count("quizzes where course_id = $1", [courseId]),
});
const FULL_PATS = { courses: 1, enrolments: 2, chapters: 2, quizzes: 1 };
const FULL_PRUS = { courses: 1, enrolments: 1, chapters: 1, quizzes: 1 };
const GONE = { courses: 0, enrolments: 0, chapters: 0, quizzes: 0 };

describe.skipIf(!harness)(
  "delete_course (OPENBRAIN-73) in isolated PGlite",
  () => {
    it("deletes the owner's course and everything that hangs on it, and says how much", async () => {
      await setup();
      expect(await census(ids.pats)).toEqual(FULL_PATS);
      const result = await remove(PAT, ids.pats);
      expect(result).toEqual({
        course_id: ids.pats,
        title: "NEUR 101",
        students: 2,
        chapters: 2,
        quizzes: 1,
        attempts: 1,
      });
      expect(await census(ids.pats)).toEqual(GONE);
      // The quiz's questions and Alice's attempt and answers went with it.
      expect(
        await count("quiz_questions where quiz_id = $1", [ids.patsQuiz])
      ).toBe(0);
      expect(
        await count("quiz_attempts where quiz_id = $1", [ids.patsQuiz])
      ).toBe(0);
      expect(await count("quiz_answers")).toBe(1);
    });

    it("leaves the book, the people and every other course alone", async () => {
      await setup();
      await remove(PAT, ids.pats);
      expect(await census(ids.prus)).toEqual(FULL_PRUS);
      expect(await count("modules")).toBe(2);
      expect(await count("profiles")).toBe(5);
      expect(await count("quizzes where id = $1", [ids.chapterQuiz])).toBe(1);
      expect(
        await count("quiz_attempts where quiz_id = $1", [ids.prusQuiz])
      ).toBe(1);
    });

    it("refuses another professor, a student and a creator in the same words, and deletes nothing", async () => {
      await setup();
      for (const user of [PRU, ALICE, BOB, CAROL])
        await expect(remove(user, ids.pats), user).rejects.toThrow(
          /course_not_found/
        );
      expect(await census(ids.pats)).toEqual(FULL_PATS);
    });

    it("says the same for a course that is not there", async () => {
      await setup();
      await expect(
        remove(PAT, "00000000-0000-0000-0000-0000000000ff")
      ).rejects.toThrow(/course_not_found/);
      // Deleted once: the second call finds nothing.
      await remove(PAT, ids.pats);
      await expect(remove(PAT, ids.pats)).rejects.toThrow(/course_not_found/);
    });

    it("refuses the owner once they are no longer a professor", async () => {
      await setup();
      await db.query("update profiles set role = 'student' where id = $1", [
        PAT,
      ]);
      await expect(remove(PAT, ids.pats)).rejects.toThrow(/course_not_found/);
      expect(await census(ids.pats)).toEqual(FULL_PATS);
    });

    it("cannot be called signed out", async () => {
      await setup();
      await expect(remove(null, ids.pats)).rejects.toThrow(
        /permission denied for function delete_course/
      );
      expect(await census(ids.pats)).toEqual(FULL_PATS);
    });

    it("is all or nothing: a failure at the last step leaves every row", async () => {
      await setup();
      // The course row itself refuses to go.
      await db.exec(`
        create function refuse_course_delete() returns trigger language plpgsql as
          $$ begin raise exception 'the last step failed'; end $$;
        create trigger refuse_course_delete before delete on courses
          for each row execute function refuse_course_delete();
      `);
      await expect(remove(PAT, ids.pats)).rejects.toThrow(
        /the last step failed/
      );
      // The enrolments and the chapter list were deleted first, and are back.
      expect(await census(ids.pats)).toEqual(FULL_PATS);
    });

    it("is what the page's fallback does before the push: deleting the row takes the same rows", async () => {
      await setup({ sql: null });
      const gone = await rows(
        PAT,
        "delete from courses where id = $1 returning id",
        [ids.pats]
      );
      expect(gone).toHaveLength(1);
      expect(await census(ids.pats)).toEqual(GONE);
      expect(
        await count("quiz_attempts where quiz_id = $1", [ids.patsQuiz])
      ).toBe(0);
      // And for a course that isn't theirs it deletes nothing, without an error.
      expect(
        await rows(PAT, "delete from courses where id = $1 returning id", [
          ids.prus,
        ])
      ).toHaveLength(0);
      expect(await census(ids.prus)).toEqual(FULL_PRUS);
    });

    it("can be applied twice, and its self-check passes each time", async () => {
      await setup();
      await db.exec(deleteCourse);
      expect((await remove(PAT, ids.pats)).students).toBe(2);
    });

    it("has a self-check that fails the push when the owner check is missing", async () => {
      await setup({ sql: null });
      const unsafe = deleteCourse.replace(
        /\n {4}and professor_id = v_user\n/,
        "\n"
      );
      expect(unsafe).not.toBe(deleteCourse);
      await expect(db.exec(unsafe)).rejects.toThrow(
        /delete_course: the owner check is missing/
      );
    });
  }
);
