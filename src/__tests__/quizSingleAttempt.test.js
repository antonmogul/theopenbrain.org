// @vitest-environment node
// OPENBRAIN-73: 20261204220200_quiz_single_attempt.sql replaces submit_quiz()
// and nothing else, and its submit_quiz() is the one from
// 20261203700000_quiz_answers_server_side.sql with one marked block added.
// This holds the two files to that without a database: take the block out
// and the two functions are the same text.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (name) => readFileSync(`supabase/migrations/${name}.sql`, "utf8");
const original = read("20261203700000_quiz_answers_server_side");
const single = read("20261204220200_quiz_single_attempt");

// From "create or replace function public.submit_quiz(" to its closing "$$;".
function submitQuizOf(sql) {
  const start = sql.indexOf("create or replace function public.submit_quiz(");
  const end = sql.indexOf("\n$$;\n", start);
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  return sql.slice(start, end + "\n$$;\n".length);
}

const BLOCK = / {2}-- OPENBRAIN-73 ▼[\s\S]*? {2}-- OPENBRAIN-73 ▲\n\n/;

describe("20261204220200_quiz_single_attempt.sql", () => {
  it("is the earlier submit_quiz with one marked block added", () => {
    const now = submitQuizOf(single);
    expect(now.match(BLOCK)).not.toBeNull();
    expect(now.replace(BLOCK, "")).toBe(submitQuizOf(original));
  });

  it("refuses inside that block, before anything is written", () => {
    const now = submitQuizOf(single);
    const block = now.match(BLOCK)[0];
    expect(block).toContain("allow_multiple_attempts is false");
    expect(block).toContain("raise exception 'quiz_already_taken'");
    expect(block).toContain("a.status = 'completed'");
    expect(now.indexOf("quiz_already_taken")).toBeLessThan(
      now.indexOf("insert into quiz_attempts")
    );
    // After the checks that were already there.
    expect(now.indexOf("quiz_not_available")).toBeLessThan(
      now.indexOf("quiz_already_taken")
    );
  });

  it("creates or replaces submit_quiz and nothing else", () => {
    const statements = single
      .replace(/--.*$/gm, "")
      .match(
        /\b(create|alter|drop)\s+(or replace\s+)?(table|policy|function|trigger|index|view|type)\b[^\n(]*/gi
      );
    expect(statements.map((s) => s.trim())).toEqual([
      "create or replace function public.submit_quiz",
    ]);
    expect(single).not.toMatch(
      /\b(insert into|update|delete from)\s+public\./i
    );
  });
});
