import { describe, expect, it } from "vitest";
import {
  blockPositions,
  dropPosition,
  movePlan,
  canPosition,
} from "../blockOrder";

const rows = [0, 0, 0, "header", 1, 1, 2, 2, 0, 0].map((level, i) => ({
  id: String(i),
  section_id: "one",
  subsection_level: level === "header" ? 1 : level,
  is_subsection_header: level === "header",
}));
describe("block positioning", () => {
  it("only offers continuous peers within the section", () => {
    expect(blockPositions(rows, "1").map((o) => o.index)).toEqual([0, 1, 2]);
    expect(blockPositions(rows, "4").map((o) => o.index)).toEqual([4, 5]);
    expect(blockPositions(rows, "7").map((o) => o.index)).toEqual([6, 7]);
    expect(blockPositions(rows, "3")).toEqual([]);
    expect(canPosition(rows, 3)).toBe(false);
    expect(movePlan(rows, "0", 8)).toBeNull();
    expect(movePlan(rows, "0", 0)).toBeNull();
    expect(movePlan(rows, "9", -1)).toBeNull();
    expect(movePlan(rows, "1", 1.5)).toBeNull();
    expect(
      movePlan([rows[0], { ...rows[1], section_id: "two" }], "0", 1)
    ).toBeNull();
  });
  it("maps the two halves of a target to gaps and keeps no-op drops inert", () => {
    expect(dropPosition(0, 2, false)).toBe(1);
    expect(dropPosition(0, 2, true)).toBe(2);
    expect(dropPosition(2, 0, false)).toBe(0);
    expect(dropPosition(2, 0, true)).toBe(1);
    expect(dropPosition(2, 1, true)).toBe(2);
    expect(dropPosition(0, 1, false)).toBe(0);
  });
  it("preserves all row identities and the relative order of other blocks", () => {
    for (let n = 2; n < 18; n++) {
      const originals = Array.from({ length: n }, (_, i) => ({
        ...rows[0],
        id: String(i),
      }));
      for (const { id } of originals) {
        for (let to = 0; to < n; to++) {
          if (Number(id) === to) continue;
          const { range, order, from } = movePlan(originals, id, to);
          const newOrder = originals.map((row) => row.id);
          newOrder.splice(Math.min(from, to), range.length, ...order);
          expect(newOrder[to]).toBe(id);
          expect(newOrder.filter((x) => x !== id)).toEqual(
            originals.map((row) => row.id).filter((x) => x !== id)
          );
          expect(
            movePlan(
              newOrder.map((x) => originals[Number(x)]),
              id,
              from
            ).order
          ).toEqual(range.map((row) => row.id));
        }
      }
    }
  });
});
