// @vitest-environment node
/** Isolated execution test for 20261204220100_course_enrolment_policies.sql
 * (OPENBRAIN-73). Run with
 *   HISTORY_SQL_HARNESS=/absolute/path/to/@electric-sql/pglite npx vitest run \
 *     --pool=forks src/__tests__/courseEnrolmentPolicies.sql.test.js
 * It skips when that variable is absent, like the other *.sql.test.js files.
 *
 * It applies the REAL migrations that define the course and quiz tables and
 * their policies (the same list as quizAnswersServerSide.sql.test.js, plus
 * that migration itself), then this one, on the same small Supabase
 * stand-in: the anon and authenticated roles, auth.uid() read from
 * request.jwt.claim.sub, and Supabase's default grants. Each request runs
 * under SET ROLE with that claim, as a student, another student, the
 * professor who owns the course, another professor, a creator and anon.
 * Not modelled: PostgREST itself and production data.
 */
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const harness = process.env.HISTORY_SQL_HARNESS;
const migration = (name) =>
  readFileSync(`supabase/migrations/${name}.sql`, "utf8");
const policies = migration("20261204220100_course_enrolment_policies");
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

const ALICE = "00000000-0000-0000-0000-00000000000a"; // student, in Pat's course
const BOB = "00000000-0000-0000-0000-00000000000b"; // student, in Pru's course
const CAROL = "00000000-0000-0000-0000-00000000000c"; // creator
const PAT = "00000000-0000-0000-0000-0000000000a1"; // professor, owns NEUR 101
const PRU = "00000000-0000-0000-0000-0000000000a2"; // professor, owns PSYC 200

let db;
let ids;

afterEach(async () => {
  if (db) await db.close();
  db = null;
});

async function setup({ sql = policies } = {}) {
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
  ids.attention = await chapter("attention-and-working-memory", 3);

  const course = (title, professor, published = true) =>
    one(
      "insert into courses (professor_id, title, is_published) values ($1, $2, $3) returning id",
      [professor, title, published]
    );
  ids.pats = await course("NEUR 101", PAT);
  ids.prus = await course("PSYC 200", PRU);
  ids.draft = await course("NEUR 300 (not open yet)", PAT, false);

  // As the table owner, past RLS: what a working app would have stored.
  ids.aliceInPats = await one(
    "insert into course_enrollments (course_id, student_id) values ($1, $2) returning id",
    [ids.pats, ALICE]
  );
  ids.bobInPrus = await one(
    "insert into course_enrollments (course_id, student_id) values ($1, $2) returning id",
    [ids.prus, BOB]
  );
  ids.patsHistory = await one(
    "insert into course_modules (course_id, module_id, order_index) values ($1, $2, 0) returning id",
    [ids.pats, ids.history]
  );
  ids.prusRetina = await one(
    "insert into course_modules (course_id, module_id, order_index) values ($1, $2, 0) returning id",
    [ids.prus, ids.retina]
  );
  ids.draftRetina = await one(
    "insert into course_modules (course_id, module_id, order_index) values ($1, $2, 0) returning id",
    [ids.draft, ids.retina]
  );

  // Alice has taken a quiz of Pat's course.
  ids.quiz = await one(
    "insert into quizzes (title, course_id, is_published, created_by) values ('Week 1', $1, true, $2) returning id",
    [ids.pats, PAT]
  );
  await db.query(
    "insert into quiz_attempts (quiz_id, student_id, user_id, status, score) values ($1, $2, $2, 'completed', 100)",
    [ids.quiz, ALICE]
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
// How many rows a write reached.
const changed = (user, text, params) =>
  as(user, async () => (await db.query(text, params)).affectedRows);
// Everything the owner sees, past RLS.
const count = async (text, params) =>
  Number(
    (await db.query(`select count(*) as n from ${text}`, params)).rows[0].n
  );

const enrol = (user, courseId, studentId = user) =>
  changed(
    user,
    "insert into course_enrollments (course_id, student_id) values ($1, $2)",
    [courseId, studentId]
  );
const enrolmentsSeen = async (user) =>
  (await rows(user, "select id from course_enrollments order by id"))
    .map((r) => r.id)
    .sort();
const chaptersSeen = async (user) =>
  (await rows(user, "select id from course_modules order by id"))
    .map((r) => r.id)
    .sort();
const addChapter = (user, courseId, moduleId, order = 5) =>
  changed(
    user,
    "insert into course_modules (course_id, module_id, order_index) values ($1, $2, $3)",
    [courseId, moduleId, order]
  );
const REFUSED = /row-level security|permission denied/;

describe.skipIf(!harness)(
  "course enrolment and course chapter policies (OPENBRAIN-73) in isolated PGlite",
  () => {
    describe("before the migration: what production does today", () => {
      it("refuses a student's enrolment and shows nobody any enrolment", async () => {
        await setup({ sql: null });
        await expect(enrol(BOB, ids.pats)).rejects.toThrow(REFUSED);
        expect(await enrolmentsSeen(ALICE)).toEqual([]);
        expect(await enrolmentsSeen(PAT)).toEqual([]);
        expect(await enrolmentsSeen(CAROL)).toEqual([]);
      });

      it("refuses the professor's own chapter", async () => {
        await setup({ sql: null });
        await expect(addChapter(PAT, ids.pats, ids.retina)).rejects.toThrow(
          REFUSED
        );
      });
    });

    describe("a student", () => {
      it("enrols themselves in a published course and reads that enrolment", async () => {
        await setup();
        expect(await enrol(BOB, ids.pats)).toBe(1);
        expect(
          await count(
            "course_enrollments where course_id = $1 and student_id = $2",
            [ids.pats, BOB]
          )
        ).toBe(1);
        expect(await enrolmentsSeen(BOB)).toHaveLength(2);
      });

      it("cannot enrol anyone else", async () => {
        await setup();
        await expect(enrol(ALICE, ids.prus, BOB)).rejects.toThrow(REFUSED);
        await expect(enrol(ALICE, ids.pats, CAROL)).rejects.toThrow(REFUSED);
      });

      it("cannot enrol in a course that is not published", async () => {
        await setup();
        await expect(enrol(ALICE, ids.draft)).rejects.toThrow(REFUSED);
        expect(
          await count("course_enrollments where course_id = $1", [ids.draft])
        ).toBe(0);
      });

      it("reads their own enrolments only", async () => {
        await setup();
        expect(await enrolmentsSeen(ALICE)).toEqual([ids.aliceInPats]);
        expect(await enrolmentsSeen(BOB)).toEqual([ids.bobInPrus]);
      });

      it("can change no column of an enrolment, their own included", async () => {
        await setup();
        const before = (
          await db.query("select * from course_enrollments order by id")
        ).rows;
        expect(
          await changed(
            ALICE,
            "update course_enrollments set last_accessed_at = now(), enrolled_at = now() - interval '1 year' where id = $1",
            [ids.aliceInPats]
          )
        ).toBe(0);
        // Not into another course, and not onto another student.
        expect(
          await changed(
            ALICE,
            "update course_enrollments set course_id = $2 where id = $1",
            [ids.aliceInPats, ids.draft]
          )
        ).toBe(0);
        expect(
          await changed(
            ALICE,
            "update course_enrollments set student_id = $2 where id = $1",
            [ids.bobInPrus, ALICE]
          )
        ).toBe(0);
        expect(
          (await db.query("select * from course_enrollments order by id")).rows
        ).toEqual(before);
      });

      it("leaves their own course, and nobody else's", async () => {
        await setup();
        expect(
          await changed(ALICE, "delete from course_enrollments where id = $1", [
            ids.bobInPrus,
          ])
        ).toBe(0);
        expect(
          await changed(ALICE, "delete from course_enrollments where id = $1", [
            ids.aliceInPats,
          ])
        ).toBe(1);
        expect(await count("course_enrollments")).toBe(1);
      });

      it("reads the chapters of a course they are in, and writes none", async () => {
        await setup();
        expect(await chaptersSeen(ALICE)).toEqual([ids.patsHistory]);
        expect(await chaptersSeen(BOB)).toEqual([ids.prusRetina]);
        await expect(addChapter(ALICE, ids.pats, ids.retina)).rejects.toThrow(
          REFUSED
        );
        expect(
          await changed(
            ALICE,
            "update course_modules set order_index = 9 where id = $1",
            [ids.patsHistory]
          )
        ).toBe(0);
        expect(
          await changed(ALICE, "delete from course_modules where id = $1", [
            ids.patsHistory,
          ])
        ).toBe(0);
        expect(await count("course_modules")).toBe(3);
      });

      it("sees a course's chapters as soon as they enrol", async () => {
        await setup();
        await enrol(ALICE, ids.prus);
        expect(await chaptersSeen(ALICE)).toEqual(
          [ids.patsHistory, ids.prusRetina].sort()
        );
      });
    });

    describe("the professor who owns the course", () => {
      it("reads the enrolments of their courses, not of another professor's", async () => {
        await setup();
        expect(await enrolmentsSeen(PAT)).toEqual([ids.aliceInPats]);
        expect(await enrolmentsSeen(PRU)).toEqual([ids.bobInPrus]);
      });

      it("removes a student from their course, and none from another's", async () => {
        await setup();
        expect(
          await changed(PAT, "delete from course_enrollments where id = $1", [
            ids.bobInPrus,
          ])
        ).toBe(0);
        expect(
          await changed(PAT, "delete from course_enrollments where id = $1", [
            ids.aliceInPats,
          ])
        ).toBe(1);
        expect(await count("course_enrollments")).toBe(1);
      });

      it("cannot enrol a student, or change an enrolment", async () => {
        await setup();
        await expect(enrol(PAT, ids.pats, BOB)).rejects.toThrow(REFUSED);
        expect(
          await changed(
            PAT,
            "update course_enrollments set last_accessed_at = now() where id = $1",
            [ids.aliceInPats]
          )
        ).toBe(0);
      });

      it("adds, reorders and removes chapters of their own course, a draft one too", async () => {
        await setup();
        expect(await addChapter(PAT, ids.pats, ids.retina, 1)).toBe(1);
        expect(await addChapter(PAT, ids.draft, ids.history, 1)).toBe(1);
        expect(
          await changed(
            PAT,
            "update course_modules set order_index = 7, custom_title = 'Week 1' where id = $1",
            [ids.patsHistory]
          )
        ).toBe(1);
        expect(
          await changed(
            PAT,
            "delete from course_modules where course_id = $1 and module_id = $2",
            [ids.pats, ids.retina]
          )
        ).toBe(1);
        expect(
          await count("course_modules where course_id = $1", [ids.pats])
        ).toBe(1);
      });

      it("cannot touch another professor's chapters, or move one of theirs there", async () => {
        await setup();
        await expect(addChapter(PAT, ids.prus, ids.history)).rejects.toThrow(
          REFUSED
        );
        expect(
          await changed(
            PAT,
            "update course_modules set order_index = 9 where id = $1",
            [ids.prusRetina]
          )
        ).toBe(0);
        expect(
          await changed(PAT, "delete from course_modules where id = $1", [
            ids.prusRetina,
          ])
        ).toBe(0);
        // An update may not leave the row in a course they do not own.
        await expect(
          changed(
            PAT,
            "update course_modules set course_id = $2 where id = $1",
            [ids.patsHistory, ids.prus]
          )
        ).rejects.toThrow(REFUSED);
        expect(
          await count("course_modules where course_id = $1", [ids.prus])
        ).toBe(1);
      });

      it("stops owning the course when they are no longer a professor", async () => {
        await setup();
        await db.query("update profiles set role = 'student' where id = $1", [
          PAT,
        ]);
        expect(await enrolmentsSeen(PAT)).toEqual([]);
        await expect(addChapter(PAT, ids.pats, ids.retina)).rejects.toThrow(
          REFUSED
        );
        expect(
          await changed(PAT, "delete from course_enrollments where id = $1", [
            ids.aliceInPats,
          ])
        ).toBe(0);
      });

      it("reads their students' quiz attempts, which the enrolment policy had hidden", async () => {
        await setup({ sql: null });
        expect(await rows(PAT, "select id from quiz_attempts")).toHaveLength(0);
        await db.exec(policies);
        expect(await rows(PAT, "select id from quiz_attempts")).toHaveLength(1);
        expect(await rows(PRU, "select id from quiz_attempts")).toHaveLength(0);
      });
    });

    describe("a creator", () => {
      it("reads and removes any enrolment, and adds or changes none", async () => {
        await setup();
        expect(await enrolmentsSeen(CAROL)).toEqual(
          [ids.aliceInPats, ids.bobInPrus].sort()
        );
        await expect(enrol(CAROL, ids.pats, BOB)).rejects.toThrow(REFUSED);
        expect(
          await changed(
            CAROL,
            "update course_enrollments set last_accessed_at = now() where id = $1",
            [ids.aliceInPats]
          )
        ).toBe(0);
        expect(
          await changed(CAROL, "delete from course_enrollments where id = $1", [
            ids.bobInPrus,
          ])
        ).toBe(1);
      });

      it("reads, adds, changes and removes the chapters of any course", async () => {
        await setup();
        expect(await chaptersSeen(CAROL)).toEqual(
          [ids.patsHistory, ids.prusRetina, ids.draftRetina].sort()
        );
        expect(await addChapter(CAROL, ids.prus, ids.attention, 3)).toBe(1);
        expect(
          await changed(
            CAROL,
            "update course_modules set order_index = 8 where id = $1",
            [ids.prusRetina]
          )
        ).toBe(1);
        expect(
          await changed(CAROL, "delete from course_modules where id = $1", [
            ids.patsHistory,
          ])
        ).toBe(1);
      });
    });

    describe("anon", () => {
      it("reads no enrolment and no course chapter, of a published course or a draft", async () => {
        await setup();
        expect(await enrolmentsSeen(null)).toEqual([]);
        expect(await chaptersSeen(null)).toEqual([]);
      });

      it("writes nothing", async () => {
        await setup();
        await expect(enrol(null, ids.pats, ALICE)).rejects.toThrow(REFUSED);
        await expect(addChapter(null, ids.pats, ids.retina)).rejects.toThrow(
          REFUSED
        );
        expect(await changed(null, "delete from course_enrollments")).toBe(0);
        expect(await changed(null, "delete from course_modules")).toBe(0);
        expect(
          await changed(null, "update course_modules set order_index = 9")
        ).toBe(0);
        expect(await count("course_enrollments")).toBe(2);
        expect(await count("course_modules")).toBe(3);
      });

      it("cannot ask who owns a course", async () => {
        await setup();
        await expect(
          rows(null, "select public.owns_course($1)", [ids.pats])
        ).rejects.toThrow(/permission denied/);
      });
    });

    describe("the migration itself", () => {
      const names = async () =>
        (
          await db.query(
            "select tablename || ': ' || policyname as p from pg_policies where schemaname = 'public' and tablename in ('course_enrollments', 'course_modules') order by 1"
          )
        ).rows.map((r) => r.p);

      it("leaves exactly these policies, and the same ones when run twice", async () => {
        await setup();
        const once = await names();
        expect(once).toEqual([
          "course_enrollments: Creators read enrolments",
          "course_enrollments: Creators remove enrolments",
          "course_enrollments: Professors read their courses' enrolments",
          "course_enrollments: Professors remove students from their courses",
          "course_enrollments: Students enrol themselves in published courses",
          "course_enrollments: Students leave their own courses",
          "course_enrollments: Students read their own enrolments",
          "course_modules: Creators manage course chapters",
          "course_modules: Enrolled students can view course modules",
          "course_modules: Professors add chapters to their courses",
          "course_modules: Professors change their courses' chapters",
          "course_modules: Professors remove chapters from their courses",
        ]);
        await db.exec(policies);
        expect(await names()).toEqual(once);
      });

      it("drops a policy somebody added by hand", async () => {
        await setup({ sql: null });
        await db.exec(
          'create policy "Anyone edits enrolments" on course_enrollments for all using (true) with check (true)'
        );
        await db.exec(policies);
        expect(await names()).not.toContain(
          "course_enrollments: Anyone edits enrolments"
        );
        expect(await enrolmentsSeen(null)).toEqual([]);
      });

      it("keeps the chapters' SELECT policy word for word", async () => {
        await setup({ sql: null });
        const definition = async () =>
          (
            await db.query(
              "select qual, roles::text as roles from pg_policies where tablename = 'course_modules' and policyname = 'Enrolled students can view course modules'"
            )
          ).rows[0];
        const before = await definition();
        await db.exec(policies);
        expect(await definition()).toEqual(before);
      });

      it("fails its own check if an UPDATE policy on enrolments slips in", async () => {
        await setup({ sql: null });
        const withUpdate = policies.replace(
          "-- No UPDATE policy, on purpose",
          `create policy "Students edit their enrolments" on public.course_enrollments for update to authenticated using (student_id = auth.uid());\n-- No UPDATE policy, on purpose`
        );
        expect(withUpdate).not.toBe(policies);
        await expect(db.exec(withUpdate)).rejects.toThrow(
          /expected 7 policies|a policy allows UPDATE/
        );
      });

      it("fails its own check if an enrolment is no longer tied to its student", async () => {
        await setup({ sql: null });
        const anyStudent = policies.replace(
          "student_id = auth.uid()\n    and exists (",
          "exists ("
        );
        expect(anyStudent).not.toBe(policies);
        await expect(db.exec(anyStudent)).rejects.toThrow(
          /does not tie the row to its student/
        );
      });
    });
  }
);
