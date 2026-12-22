// @vitest-environment node
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { it, expect } from "vitest";

const harness = process.env.HISTORY_SQL_HARNESS;
const migration = (name) =>
  readFileSync(`supabase/migrations/${name}.sql`, "utf8");
it.skipIf(!harness)(
  "enforces account rules, isolation, suggestion threshold and current consent",
  async () => {
    const { PGlite } = createRequire(import.meta.url)(harness);
    const db = new PGlite();
    const query = async (sql) => (await db.query(sql)).rows;
    const id = (n) => `00000000-0000-0000-0000-00000000000${n}`;
    const login = (n) =>
      db.exec(`set role authenticated; set request.reader='${id(n)}'`);
    const signup = (n, extra = {}) =>
      db.query(`insert into auth.users values ($1,$2,$3)`, [
        id(n),
        n + "@example.test",
        JSON.stringify({
          full_name: "Reader",
          terms: true,
          privacy: true,
          policy_version: "2026-12-22",
          ...extra,
        }),
      ]);
    try {
      await db.exec(`
 create role anon; create role authenticated;
 create schema auth;
 create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb);
 create function auth.uid() returns uuid language sql as $$select current_setting('request.reader')::uuid$$;
 grant usage on schema auth to authenticated;
 create table profiles(id uuid primary key,email text,full_name text,role text);
 ${migration("20260903000200_profiles_on_signup")}
 ${migration("20260923000000_rls_lockdown_content_and_profiles").match(/create or replace function public.has_any_role[^]*?grant execute on function public.is_creator\(\) to anon, authenticated;/)[0]}
 ${migration("20261212090000_reader_signup")}
 ${migration("20261222100000_age_gate_14_policy_2026_12_22")}
 `);
      for (const invalid of [
        { terms: false },
        { privacy: false },
        { full_name: " " },
        { policy_version: "old" },
      ])
        await expect(signup(1, invalid)).rejects.toThrow(/requirements/);
      expect(
        await query(
          "select min_signup_age, policy_version from signup_settings"
        )
      ).toEqual([{ min_signup_age: 14, policy_version: "2026-12-22" }]);
      await expect(signup(1)).rejects.toThrow(/requirements/);
      await expect(signup(1, { age: 13 })).rejects.toThrow(/requirements/);
      await signup(1, { age: 14 });
      await db.exec("delete from consents; delete from auth.users");
      await db.exec("update signup_settings set min_signup_age=null");
      await signup(1);
      expect(await query("select kind from consents")).toHaveLength(2);
      await db.exec("update profiles set role='creator'");
      await login(1);
      await db.exec("update signup_settings set min_signup_age=16; reset role");
      await expect(signup(2)).rejects.toThrow(/requirements/);
      await expect(signup(2, { age: 14 })).rejects.toThrow(/requirements/);
      for (const n of [2, 3, 4]) {
        await signup(n, { age: 16 });
        await login(n);
        await db.exec(
          `select save_reader('studies','{"role":"Teacher or professor","institution":"${n === 2 ? " McGill " : "mcgill"}"}')`
        );
        expect(await query("select * from institution_names('Mc')")).toEqual(
          n === 4 ? [{ name: "mcgill" }] : []
        );
        expect(await query("select * from profile_details")).toHaveLength(1);
        expect(
          await query("select age_threshold from consents where kind='age'")
        ).toEqual([{ age_threshold: 16 }]);
        await db.exec("reset role");
      }
      expect(
        await query(
          "select distinct role from profiles where role <> 'creator'"
        )
      ).toEqual([{ role: "student" }]);
      await login(4);
      await db.exec("update signup_settings set min_signup_age=null");
      expect(await query("select min_signup_age from signup_settings")).toEqual(
        [{ min_signup_age: 16 }]
      );
      await expect(query("select reader_report()")).rejects.toThrow(/Creators/);
      await expect(query("delete from consents")).rejects.toThrow(/permission/);
      for (const granted of [true, false]) {
        await login(4);
        await db.exec(
          `select save_reader('contact','{"policy_version":"2026-12-22","chapters":false,"feedback":false,"interview":false,"news":${granted}}')`
        );
        await login(1);
        const [{ reader_report: report }] = await query(
          "select reader_report()"
        );
        expect(report.contacts).toEqual(
          granted ? [{ kind: "news", email: "4@example.test" }] : null
        );
        expect(report.counts).toContainEqual({
          field: "Institution",
          answer: "mcgill",
          total: 3,
        });
      }
      await login(4);
      expect(
        await query(
          "select granted from consents where kind='news' order by id"
        )
      ).toEqual([{ granted: true }, { granted: false }]);
    } finally {
      await db.close();
    }
  },
  20000
);
