// @vitest-environment node
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { it, expect } from "vitest";

const harness = process.env.HISTORY_SQL_HARNESS;
const migration = (name) =>
  readFileSync(`supabase/migrations/${name}.sql`, "utf8");
it.skipIf(!harness)(
  "isolates professor requests and atomically consumes and decides invitations",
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
          policy_version: "PENDING-LEGAL",
          ...extra,
        }),
      ]);
    try {
      await db.exec(`
 create role service_role; create role anon; create role authenticated;
 create schema auth;
 create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb);
 create function auth.uid() returns uuid language sql as $$select current_setting('request.reader',true)::uuid$$;
 grant usage on schema auth to authenticated;
 create table profiles(id uuid primary key,email text,full_name text,role text);
 ${migration("20260903000200_profiles_on_signup")}
 ${migration("20260923000000_rls_lockdown_content_and_profiles").match(/create or replace function public.has_any_role[^]*?grant execute on function public.is_creator\(\) to anon, authenticated;/)[0]}
 ${migration("20261212090000_reader_signup")}
 grant select,update on public.profiles to authenticated;
 `);
      for (const n of [1, 2, 3]) await signup(n);
      const lockdown = migration(
        "20260923000000_rls_lockdown_content_and_profiles"
      );
      await db.exec(
        lockdown.match(
          /create or replace function public.guard_profile_role[^]*?execute function public.guard_profile_role\(\);/
        )[0]
      );
      await db.exec(`update profiles set role='creator' where id='${id(1)}'`);
      await db.exec(migration("20261212100000_professor_invites"));
      const make = async (email = "") =>
        (
          await query(
            `select make_professor_invite('${email}','Faculty') as token`
          )
        )[0].token;
      const redeem = (token) =>
        query(`select redeem_professor_invite('${token}')`);
      const decide = (status) =>
        query(
          `select decide_professor(invite_id,'${status}') from professor_requests where status='pending'`
        );
      const direct =
        "update profiles set role='professor' where role='student'";
      await login(1);
      await expect(query(direct)).rejects.toThrow(/Approval/);
      const expired = await make(),
        target = await make(" 2@Example.Test "),
        open = await make();
      await db.exec(
        `reset role; update professor_invites set expires_at=now() where token_hash=sha256(convert_to('${expired}','UTF8')); set role anon`
      );
      await expect(redeem(open)).rejects.toThrow(/permission/);
      await login(3);
      await expect(query(direct)).rejects.toThrow(/Only a creator/);
      await db.exec(
        "update profiles set email='2@example.test' where id=auth.uid()"
      );
      await expect(make()).rejects.toThrow(/Creators/);
      await expect(redeem(target)).rejects.toThrow(/unavailable/);
      await expect(redeem(expired)).rejects.toThrow(/unavailable/);
      await login(2);
      await redeem(target);
      await expect(redeem(open)).rejects.toThrow(/duplicate/);
      await expect(decide("approved")).rejects.toThrow(/Creators/);
      await expect(
        query("update professor_requests set status='approved'")
      ).rejects.toThrow(/permission/);
      await expect(query("select * from professor_mail")).rejects.toThrow(
        /permission/
      );
      expect(await query("select * from professor_invites")).toEqual([]);
      expect(await query("select * from pending_professors()")).toEqual([]);
      expect(await query("select status from professor_requests")).toEqual([
        { status: "pending" },
      ]);
      await login(3);
      expect(await query("select * from professor_requests")).toEqual([]);
      await redeem(open);
      await login(1);
      const rows = await query("select * from pending_professors()");
      expect(rows).toHaveLength(2);
      const approve = `select decide_professor('${rows.find((r) => r.email === "2@example.test").invite_id}','approved')`;
      await query(approve);
      await expect(query(approve)).rejects.toThrow(/unavailable/);
      await decide("declined");
      await login(3);
      await expect(redeem(open)).rejects.toThrow(/unavailable/);
      await db.exec("reset role");
      expect(await query("select role from profiles order by id")).toEqual(
        ["creator", "professor", "student"].map((role) => ({ role }))
      );
      expect(
        await query("select decision from professor_mail order by recipient")
      ).toEqual([{ decision: "approved" }, { decision: "declined" }]);
    } finally {
      await db.close();
    }
  },
  30000
);
