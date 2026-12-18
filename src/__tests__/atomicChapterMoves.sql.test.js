// @vitest-environment node
/** Isolated execution test for 20261204200000_atomic_chapter_moves.sql
 * (OPENBRAIN-71, E4). Run with
 *   HISTORY_SQL_HARNESS=/absolute/path/to/@electric-sql/pglite npx vitest run \
 *     --pool=forks src/__tests__/atomicChapterMoves.sql.test.js
 * It skips when that variable is absent, like the other *.sql.test.js files.
 *
 * It applies the REAL migrations that define the content tables and their
 * policies (the initial schema without its two CREATE EXTENSION lines, then
 * the RLS lockdown), then this migration, on the same small Supabase
 * stand-in as quizAnswersServerSide.sql.test.js: the anon and authenticated
 * roles, auth.uid() read from request.jwt.claim.sub, and Supabase's default
 * grants. Each request runs under SET ROLE with that claim, so RLS and the
 * SECURITY INVOKER functions behave as they do behind PostgREST. Not
 * modelled: PostgREST itself (the 404 while the function is missing, the 400
 * that carries 'move_stale') and production data.
 */
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const harness = process.env.HISTORY_SQL_HARNESS;
const migration = (name) =>
  readFileSync(`supabase/migrations/${name}.sql`, "utf8");
const positionMove = migration("20261218190000_move_paragraph_to");
const moves =
  migration("20261204200000_atomic_chapter_moves") + "\n" + positionMove;
const schema = [
  migration("20250101000000_initial_schema").replace(
    /^CREATE EXTENSION .*$/gm,
    ""
  ),
  migration("20260923000000_rls_lockdown_content_and_profiles"),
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

const CAROL = "00000000-0000-0000-0000-00000000000c"; // creator
const ALICE = "00000000-0000-0000-0000-00000000000a"; // student
const PAT = "00000000-0000-0000-0000-0000000000a1"; // professor

let db;
let ids;

afterEach(async () => {
  if (db) await db.close();
  db = null;
});

async function setup({ sql = moves } = {}) {
  const { PGlite } = require(harness);
  db = new PGlite();
  await db.exec(supabaseStandIn);
  for (const part of schema) await db.exec(part);
  ids = {};
  for (const [id, role] of [
    [CAROL, "creator"],
    [ALICE, "student"],
    [PAT, "professor"],
  ]) {
    const email = `${role}@uni.edu`;
    await db.query("insert into auth.users (id, email) values ($1, $2)", [
      id,
      email,
    ]);
    await db.query(
      "insert into profiles (id, email, full_name, role) values ($1, $2, $3, $4)",
      [id, email, role, role]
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
  const section = (moduleId, slug, order) =>
    one(
      "insert into sections (module_id, title, slug, order_index) values ($1, $2, $2, $3) returning id",
      [moduleId, slug, order]
    );
  const paragraph = (sectionId, text, order) =>
    one(
      "insert into paragraphs (section_id, content, content_text, order_index) values ($1, $2, $3, $4) returning id",
      [
        sectionId,
        JSON.stringify({ blocks: [{ type: "text", content: text }] }),
        text,
        order,
      ]
    );
  ids.retina = await chapter("the-retina", 2);
  ids.history = await chapter("history", 1);
  ids.s1 = await section(ids.retina, "rods", 0);
  ids.s2 = await section(ids.retina, "cones", 1);
  ids.s3 = await section(ids.retina, "fovea", 2);
  ids.other = await section(ids.history, "galen", 0);
  ids.a = await paragraph(ids.s1, "A", 0);
  ids.b = await paragraph(ids.s1, "B", 1);
  ids.c = await paragraph(ids.s1, "C", 2);
  ids.z = await paragraph(ids.s2, "Z", 0);
  // The rows were all made "long ago", so a move's new updated_at differs.
  await db.exec(`
    alter table paragraphs disable trigger user;
    alter table sections disable trigger user;
    update paragraphs set updated_at = '2026-12-01T10:00:00Z';
    update sections set updated_at = '2026-12-01T10:00:00Z';
    alter table paragraphs enable trigger user;
    alter table sections enable trigger user;
  `);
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
// Everything the owner sees, past RLS.
const stored = async (text, params) => (await db.query(text, params)).rows;

const LOADED = "2026-12-01T10:00:00Z";
const movePara = (user, a, b, at = LOADED, otherAt = LOADED) =>
  rows(user, "select * from public.move_paragraph($1, $2, $3, $4)", [
    a,
    b,
    at,
    otherAt,
  ]);
const moveSec = (user, a, b, at = LOADED, otherAt = LOADED) =>
  rows(user, "select * from public.move_section($1, $2, $3, $4)", [
    a,
    b,
    at,
    otherAt,
  ]);
const blockOrder = async (sectionId = ids.s1) =>
  (
    await stored(
      "select content_text from paragraphs where section_id = $1 order by order_index",
      [sectionId]
    )
  )
    .map((r) => r.content_text)
    .join("");
const sectionOrder = async () =>
  (
    await stored(
      "select slug from sections where module_id = $1 order by order_index",
      [ids.retina]
    )
  ).map((r) => r.slug);
const untouched = async (table) =>
  (
    await stored(
      `select count(*)::int as n from ${table} where updated_at <> $1`,
      [LOADED]
    )
  )[0].n === 0;

describe.skipIf(!harness)(
  "a move is one transaction (OPENBRAIN-71) in isolated PGlite",
  () => {
    describe("blocks", () => {
      it("swaps two neighbours and returns both as they are now", async () => {
        await setup();
        const moved = await movePara(CAROL, ids.b, ids.a);
        expect(await blockOrder()).toBe("BAC");
        expect(moved.map((r) => [r.id, r.order_index])).toEqual([
          [ids.b, 0],
          [ids.a, 1],
        ]);
        // The whole row comes back, with the version the next save or move
        // is conditional on.
        expect(moved[0].content.blocks[0].content).toBe("B");
        for (const r of moved)
          expect(new Date(r.updated_at).getTime()).toBeGreaterThan(
            new Date(LOADED).getTime()
          );
        // No row is left parked, and the third block was not touched.
        const all = await stored(
          "select order_index, updated_at from paragraphs where section_id = $1 order by order_index",
          [ids.s1]
        );
        expect(all.map((r) => r.order_index)).toEqual([0, 1, 2]);
        expect(new Date(all[2].updated_at).toISOString()).toBe(
          new Date(LOADED).toISOString()
        );
      });

      it("moves back with the versions the first move returned", async () => {
        await setup();
        const [b, a] = await movePara(CAROL, ids.b, ids.a);
        await movePara(CAROL, ids.a, ids.b, a.updated_at, b.updated_at);
        expect(await blockOrder()).toBe("ABC");
      });

      it("refuses a row that changed since the editor loaded it, either one", async () => {
        await setup();
        await db.query(
          "update paragraphs set content_text = 'B' where id = $1",
          [ids.b]
        ); // the trigger moves updated_at, as another editor's save would
        await expect(movePara(CAROL, ids.b, ids.a)).rejects.toThrow(
          /move_stale/
        );
        await expect(movePara(CAROL, ids.a, ids.b)).rejects.toThrow(
          /move_stale/
        );
        expect(await blockOrder()).toBe("ABC");
      });

      it("refuses two blocks that are no longer neighbours, a block in another section, a missing block and a block with itself", async () => {
        await setup();
        await expect(movePara(CAROL, ids.a, ids.c)).rejects.toThrow(
          /move_stale/
        );
        await expect(movePara(CAROL, ids.a, ids.z)).rejects.toThrow(
          /move_stale/
        );
        await expect(movePara(CAROL, ids.a, CAROL)).rejects.toThrow(
          /move_stale/
        );
        await expect(movePara(CAROL, ids.a, ids.a)).rejects.toThrow(
          /move_stale/
        );
        expect(await blockOrder()).toBe("ABC");
        expect(await untouched("paragraphs")).toBe(true);
      });

      it("leaves the order as it was when a step fails half way", async () => {
        await setup();
        // The second write of the swap fails, after the first row has
        // stepped aside.
        await db.exec(`
          create function fail_second_step() returns trigger language plpgsql as $$
          begin
            if new.id = '${ids.a}' and new.order_index = 1 then
              raise exception 'disk on fire';
            end if;
            return new;
          end $$;
          create trigger fail_second_step before update on paragraphs
            for each row execute function fail_second_step();
        `);
        await expect(movePara(CAROL, ids.b, ids.a)).rejects.toThrow(
          /disk on fire/
        );
        expect(await blockOrder()).toBe("ABC");
        expect(await untouched("paragraphs")).toBe(true);
      });

      it("is for creators: a student, a professor and anon are refused and nothing moves", async () => {
        await setup();
        await expect(movePara(ALICE, ids.b, ids.a)).rejects.toThrow(
          /Only creators/
        );
        await expect(movePara(PAT, ids.b, ids.a)).rejects.toThrow(
          /Only creators/
        );
        await expect(movePara(null, ids.b, ids.a)).rejects.toThrow(
          /permission denied/
        );
        expect(await blockOrder()).toBe("ABC");
      });
    });

    describe("move a block to a position", () => {
      const run = async (
        user,
        id,
        order = [ids.a, ids.b, ids.c],
        versions = order.map(() => LOADED)
      ) =>
        (
          await rows(
            user,
            "select public.move_paragraph_to($1,$2,$3) as changes",
            [id, order, versions]
          )
        )[0].changes;
      it("rotates across gaps, and moves back with the returned versions and original identities", async () => {
        await setup();
        await db.exec(positionMove);
        await db.exec(`alter table paragraphs disable trigger user;
           update paragraphs set order_index = 10 where id='${ids.c}';
           alter table paragraphs enable trigger user;`);
        const changed = await run(CAROL, ids.a);
        expect(changed.map((r) => [r.id, r.order_index])).toEqual([
          [ids.b, 0],
          [ids.c, 1],
          [ids.a, 10],
        ]);
        expect(await blockOrder()).toBe("BCA");
        expect(await blockOrder(ids.s2)).toBe("Z");
        await run(
          CAROL,
          ids.a,
          changed.map((r) => r.id),
          changed.map((r) => r.updated_at)
        );
        expect(await blockOrder()).toBe("ABC");
        const after = await stored(
          "select id,content_text,order_index from paragraphs where section_id=$1 order by order_index",
          [ids.s1]
        );
        expect(after.map((r) => [r.id, r.content_text, r.order_index])).toEqual(
          [
            [ids.a, "A", 0],
            [ids.b, "B", 1],
            [ids.c, "C", 10],
          ]
        );
      });
      it("refuses stale, malformed, reordered, partial and cross-section moves without writing", async () => {
        await setup();
        const { a, b, c, z } = ids;
        for (const args of [
          [b],
          [z],
          [a, []],
          [a, [a]],
          [a, [a, a, c]],
          [a, [a, c]],
          [a, [a, c, b]],
          [a, [a, z]],
          [a, [a, b, c], [LOADED]],
          [a, [a, b, c], [LOADED, null, LOADED]],
        ]) {
          await expect(run(CAROL, ...args)).rejects.toThrow(/move_stale/);
        }
        expect(await untouched("paragraphs")).toBe(true);
        await db.query("update paragraphs set content_text='B' where id=$1", [
          b,
        ]);
        await expect(run(CAROL, a)).rejects.toThrow(/move_stale/);
        expect(await blockOrder()).toBe("ABC");
      });
      it("keeps subsection headers and boundaries in place", async () => {
        await setup();
        await db.exec(`alter table paragraphs disable trigger user;
           update paragraphs set subsection_level=1 where id='${ids.b}';`);
        await expect(run(CAROL, ids.a)).rejects.toThrow(/move_stale/);
        await db.exec(`update paragraphs set subsection_level=0,is_subsection_header=true where id='${ids.b}';
           alter table paragraphs enable trigger user;`);
        await expect(run(CAROL, ids.c)).rejects.toThrow(/move_stale/);
        expect(await blockOrder()).toBe("ABC");
      });
      it("allows only creators, and rolls back a failure after two writes", async () => {
        await setup();
        for (const user of [ALICE, PAT])
          await expect(run(user, ids.a)).rejects.toThrow(/Only creators/);
        await expect(run(null, ids.a)).rejects.toThrow(/permission denied/);
        await db.exec(`create function stop_rotation() returns trigger language plpgsql as $$
          begin if new.id='${ids.c}' then raise exception 'interrupted'; end if; return new; end $$;
          create trigger stop_rotation before update on paragraphs for each row execute function stop_rotation();`);
        await expect(run(CAROL, ids.a)).rejects.toThrow(/interrupted/);
        expect(await blockOrder()).toBe("ABC");
        expect(await untouched("paragraphs")).toBe(true);
      });
    });

    describe("sections", () => {
      it("swaps two neighbours and returns both as they are now", async () => {
        await setup();
        const moved = await moveSec(CAROL, ids.s2, ids.s1);
        expect(await sectionOrder()).toEqual(["cones", "rods", "fovea"]);
        expect(moved.map((r) => [r.id, r.order_index])).toEqual([
          [ids.s2, 0],
          [ids.s1, 1],
        ]);
        // Their blocks go with them, untouched.
        expect(await blockOrder(ids.s1)).toBe("ABC");
        expect(await untouched("paragraphs")).toBe(true);
        await moveSec(
          CAROL,
          ids.s1,
          ids.s2,
          moved[1].updated_at,
          moved[0].updated_at
        );
        expect(await sectionOrder()).toEqual(["rods", "cones", "fovea"]);
      });

      it("refuses a renamed section, sections that are not neighbours and a section of another chapter", async () => {
        await setup();
        await expect(moveSec(CAROL, ids.s1, ids.s3)).rejects.toThrow(
          /move_stale/
        );
        await expect(moveSec(CAROL, ids.s1, ids.other)).rejects.toThrow(
          /move_stale/
        );
        await db.query("update sections set title = 'Rods!' where id = $1", [
          ids.s1,
        ]);
        await expect(moveSec(CAROL, ids.s2, ids.s1)).rejects.toThrow(
          /move_stale/
        );
        expect(await sectionOrder()).toEqual(["rods", "cones", "fovea"]);
      });

      it("is for creators", async () => {
        await setup();
        await expect(moveSec(ALICE, ids.s2, ids.s1)).rejects.toThrow(
          /Only creators/
        );
        await expect(moveSec(null, ids.s2, ids.s1)).rejects.toThrow(
          /permission denied/
        );
        expect(await sectionOrder()).toEqual(["rods", "cones", "fovea"]);
      });
    });

    it("can be pushed twice, and changes no row and no policy", async () => {
      await setup();
      const policies = async () =>
        stored(
          "select tablename, policyname, cmd, qual from pg_policies where schemaname = 'public' order by 1, 2"
        );
      const before = await policies();
      await db.exec(moves);
      expect(await policies()).toEqual(before);
      expect(await untouched("paragraphs")).toBe(true);
      expect(await untouched("sections")).toBe(true);
      await movePara(CAROL, ids.b, ids.a);
      expect(await blockOrder()).toBe("BAC");
    });
  }
);
