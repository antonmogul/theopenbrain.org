import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/services/api/client", () => ({ authedRequest: vi.fn() }));
import { authedRequest } from "@/services/api/client";
import {
  useChapterEditor,
  blocksToPlainText,
  SaveConflict,
  MoveStale,
} from "@/composables/useChapterEditor";

// What PostgREST answers for a function that isn't in the database: the
// fakes below are the database before 20261204200000_atomic_chapter_moves
// is pushed, unless a test adds the functions (withMoveFunctions).
function notPushed() {
  const err = new Error("API Error 404: Could not find the function");
  err.status = 404;
  err.response = '{"code":"PGRST202"}';
  return err;
}

const stored = {
  content: {
    blocks: [{ type: "text", content: "Old" }],
    animationFlags: { transition: true },
  },
  content_text: "Old",
};

function api({ refuse = false } = {}) {
  const patches = [];
  authedRequest.mockImplementation(async (path, init = {}) => {
    if (path.startsWith("modules?"))
      return [{ id: "m1", slug: "s", status: "draft" }];
    if (path.startsWith("sections?")) return [{ id: "s1", order_index: 0 }];
    if (path.startsWith("animations?")) return [];
    if (path.startsWith("paragraphs?section_id"))
      return [{ id: "p1", section_id: "s1", order_index: 0, ...stored }];
    if (path.startsWith("paragraphs?id=eq.p1&select"))
      return [refuse ? stored : (patches.at(-1) ?? stored)];
    if (init.method === "PATCH") {
      const body = JSON.parse(init.body);
      patches.push(body);
      return refuse ? [] : [{ id: "p1", section_id: "s1", ...body }];
    }
    return [];
  });
  return patches;
}

describe("useChapterEditor (OPENBRAIN-60)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("saves blocks once, keeps other content keys, and can undo", async () => {
    const patches = api();
    const ed = useChapterEditor("s");
    await ed.load();
    await ed.saveBlocks("p1", [
      { type: "text", content: "New <em>words</em>" },
      { type: "citation_ref", number: 2 },
    ]);
    expect(patches).toHaveLength(1);
    expect(patches[0].content).toEqual({
      blocks: [
        { type: "text", content: "New <em>words</em>" },
        { type: "citation_ref", number: 2 },
      ],
      animationFlags: { transition: true },
    });
    expect(patches[0].content_text).toBe("New words2");
    expect(ed.paragraphs.value[0].content_text).toBe("New words2");
    expect(ed.undoStack.value).toHaveLength(1);

    await ed.undo();
    expect(patches).toHaveLength(2);
    expect(patches[1].content).toEqual(stored.content);
    expect(ed.undoStack.value).toHaveLength(0);
  });

  it("reports a refused save and records no undo", async () => {
    api({ refuse: true });
    const ed = useChapterEditor("s");
    await ed.load();
    await expect(
      ed.saveBlocks("p1", [{ type: "text", content: "x" }])
    ).rejects.toThrow(/didn't allow/);
    expect(ed.undoStack.value).toHaveLength(0);
  });

  it("groups paragraphs by section in order", async () => {
    api();
    const ed = useChapterEditor("s");
    await ed.load();
    expect(ed.paragraphsBySection.value.get("s1")).toHaveLength(1);
    expect(ed.stats.value.sections).toBe(1);
  });
});

describe("blocksToPlainText", () => {
  it("is what the reader shows, without tags", () => {
    expect(
      blocksToPlainText([
        { type: "text", content: "Rods <b>and</b> cones" },
        { type: "figure_placeholder", number: "F" },
      ])
    ).toBe("Rods and conesFigure F");
  });
});

// An in-memory paragraphs table that enforces UNIQUE (section_id,
// order_index) after every write, like Postgres, so ordering bugs fail.
function fakeTable(initial, media = []) {
  const rows = initial.map((r) => ({ ...r }));
  const unique = () => {
    const seen = new Set();
    for (const r of rows) {
      const k = `${r.section_id}:${r.order_index}`;
      if (seen.has(k)) throw new Error(`API Error 409: duplicate key ${k}`);
      seen.add(k);
    }
  };
  authedRequest.mockImplementation(async (path, init = {}) => {
    if (path.startsWith("rpc/")) throw notPushed();
    if (path.startsWith("modules?")) return [{ id: "m1", status: "draft" }];
    if (path.startsWith("sections?")) return [{ id: "s1", order_index: 0 }];
    if (path.startsWith("animations?")) return media;
    if (path === "animations" && init.method === "POST") {
      const r = { id: `media-${media.length}`, ...JSON.parse(init.body) };
      media.push(r);
      return [r];
    }
    if (path.startsWith("paragraphs?section_id"))
      return rows.map((r) => ({ ...r }));
    const id = (path.match(/id=eq\.([^&]+)/) || [])[1];
    if (init.method === "PATCH") {
      const r = rows.find((x) => x.id === id);
      Object.assign(r, JSON.parse(init.body));
      unique();
      return [{ ...r }];
    }
    if (init.method === "POST") {
      const body = JSON.parse(init.body);
      const r = { id: body.id || `new-${rows.length}`, ...body };
      rows.push(r);
      unique();
      return [{ ...r }];
    }
    if (init.method === "DELETE") {
      const i = rows.findIndex((x) => x.id === id);
      const [r] = rows.splice(i, 1);
      return [r];
    }
    if (path.includes("select=content")) {
      const r = rows.find((x) => x.id === id);
      return [{ content: r.content, content_text: r.content_text }];
    }
    return [];
  });
  const order = () =>
    rows
      .slice()
      .sort((a, b) => a.order_index - b.order_index)
      .map((r) => r.id);
  return { rows, order };
}

const seed = () =>
  ["a", "b", "c"].map((id, i) => ({
    id,
    section_id: "s1",
    order_index: i,
    content: { blocks: [{ type: "text", content: id }] },
    content_text: id,
    subsection_level: id === "c" ? 1 : 0,
  }));

describe("useChapterEditor structure edits (OPENBRAIN-61)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("inserts in the middle without breaking the unique order, and undoes", async () => {
    const t = fakeTable(seed());
    const ed = useChapterEditor("s");
    await ed.load();
    const row = await ed.insertParagraph("s1", 1, [
      { type: "text", content: "new" },
    ]);
    expect(t.order()).toEqual(["a", row.id, "b", "c"]);
    expect(row.subsection_level).toBe(0); // takes the level of the row before
    await ed.undo();
    expect(t.order()).toEqual(["a", "b", "c"]);
    expect(t.rows.map((r) => r.order_index).sort()).toEqual([0, 1, 2]);
  });

  it("appends at the end and inherits the previous row's subsection", async () => {
    const t = fakeTable(seed());
    const ed = useChapterEditor("s");
    await ed.load();
    const row = await ed.insertParagraph("s1", 3, [
      { type: "text", content: "z" },
    ]);
    expect(t.order()).toEqual(["a", "b", "c", row.id]);
    expect(row.subsection_level).toBe(1);
  });

  it("moves a block down and back up with undo", async () => {
    const t = fakeTable(seed());
    const ed = useChapterEditor("s");
    await ed.load();
    await ed.moveParagraph("a", 1);
    expect(t.order()).toEqual(["b", "a", "c"]);
    await ed.undo();
    expect(t.order()).toEqual(["a", "b", "c"]);
  });

  it("deletes a block and undo puts the same row back in place", async () => {
    const t = fakeTable(seed());
    const ed = useChapterEditor("s");
    await ed.load();
    await ed.deleteParagraph("b");
    expect(t.order()).toEqual(["a", "c"]);
    await ed.undo();
    expect(t.order()).toEqual(["a", "b", "c"]);
    expect(t.rows.find((r) => r.id === "b").content_text).toBe("b");
  });

  it("guards both figure placement and undo against a competing choice", async () => {
    const t = fakeTable(seed());
    const ed = useChapterEditor("s");
    await ed.load();
    await ed.setFigure("a", "plate", "scroll");
    const latest = () =>
      authedRequest.mock.calls
        .filter(([, init]) => init?.method === "PATCH")
        .at(-1)[0];
    expect(latest()).toContain(
      "&animation_id=is.null&animation_trigger=is.null"
    );
    await ed.undo();
    expect(latest()).toContain(
      "&animation_id=eq.plate&animation_trigger=eq.scroll"
    );
    expect(t.rows[0].animation_id).toBeNull();
  });

  it("sets and removes a figure, with undo", async () => {
    const t = fakeTable(seed());
    const ed = useChapterEditor("s");
    await ed.load();
    await ed.setFigure("a", "anim-1", "auto");
    expect(t.rows[0]).toMatchObject({
      animation_id: "anim-1",
      animation_trigger: "auto",
    });
    await ed.setFigure("a", null);
    expect(t.rows[0]).toMatchObject({
      animation_id: null,
      animation_trigger: null,
    });
    await ed.undo();
    expect(t.rows[0].animation_id).toBe("anim-1");
  });
});

describe("useChapterEditor figure timing (OPENBRAIN-131)", () => {
  beforeEach(() => vi.clearAllMocks());
  const blocks = [{ type: "text", content: "Figure 1. The guru." }];
  const figureRow = () => [
    {
      id: "f",
      section_id: "s1",
      order_index: 0,
      content: { blocks, animationFlags: { transition: true } },
      content_text: "Figure 1. The guru.",
      animation_id: "img-guru",
      animation_trigger: "auto",
    },
  ];
  const patchCount = () =>
    authedRequest.mock.calls.filter(([, init]) => init?.method === "PATCH")
      .length;

  it("merges the hold into animationFlags, keeping blocks and flags; undo restores", async () => {
    const t = fakeTable(figureRow());
    const ed = useChapterEditor("s");
    await ed.load();
    await ed.setFigureHold("f", 1);
    expect(t.rows[0].content).toEqual({
      blocks,
      animationFlags: { transition: true, hold: 1 },
    });
    // The block page shows it straight away.
    expect(ed.paragraphs.value[0].content.animationFlags.hold).toBe(1);
    expect(ed.undoStack.value.at(-1).label).toBe("Figure timing");

    // An authored 0 ("with its paragraph") is stored as 0, not dropped.
    await ed.setFigureHold("f", 0);
    expect(t.rows[0].content.animationFlags).toEqual({
      transition: true,
      hold: 0,
    });
    await ed.undo();
    expect(t.rows[0].content.animationFlags.hold).toBe(1);
    await ed.undo();
    expect(t.rows[0].content).toEqual(figureRow()[0].content);
    expect(ed.undoStack.value).toHaveLength(0);
  });

  it("Automatic (null or the select's empty value) removes the hold", async () => {
    const t = fakeTable(figureRow());
    t.rows[0].content.animationFlags.hold = "next";
    const ed = useChapterEditor("s");
    await ed.load();
    await ed.setFigureHold("f", null);
    expect(t.rows[0].content).toEqual(figureRow()[0].content);
    t.rows[0].content.animationFlags.hold = 2;
    await ed.setFigureHold("f", "");
    expect(t.rows[0].content.animationFlags).not.toHaveProperty("hold");
    await ed.undo();
    expect(t.rows[0].content.animationFlags.hold).toBe(2);
  });

  it("undo puts back only the hold, keeping an edit made since", async () => {
    const t = fakeTable(figureRow());
    const ed = useChapterEditor("s");
    await ed.load();
    await ed.setFigureHold("f", "next");
    // Someone edits the text in the reader meanwhile.
    const edited = [{ type: "text", content: "Figure 1. The guru, again." }];
    t.rows[0].content = { ...t.rows[0].content, blocks: edited };
    await ed.undo();
    expect(t.rows[0].content).toEqual({
      blocks: edited,
      animationFlags: { transition: true },
    });
  });

  it("never undoes another editor's newer figure timing", async () => {
    const t = fakeTable(figureRow());
    const ed = useChapterEditor("s");
    await ed.load();
    await ed.setFigureHold("f", 1);
    t.rows[0].content.animationFlags.hold = 2;
    await expect(ed.undo()).rejects.toThrow(/timing.*changed/i);
    expect(t.rows[0].content.animationFlags.hold).toBe(2);
    expect(patchCount()).toBe(1);
  });

  it("does not erase text saved between reading and writing a figure timing", async () => {
    const t = versionedTable(figureRow());
    const ed = useChapterEditor("s");
    await ed.load();
    const later = [{ type: "text", content: "Just saved in the reader" }];
    t.failWrites(() => {
      t.rows[0].updated_at = "later";
      t.rows[0].content.blocks = later;
      return false;
    });
    await expect(ed.setFigureHold("f", "next")).rejects.toThrow(/didn't allow/);
    expect(t.rows[0].content.blocks).toEqual(later);
    expect(t.writes).toHaveLength(0);
    expect(ed.undoStack.value).toHaveLength(0);
  });

  it("refuses a value that isn't a timing, saving nothing", async () => {
    fakeTable(figureRow());
    const ed = useChapterEditor("s");
    await ed.load();
    const before = patchCount();
    await expect(ed.setFigureHold("f", 5)).rejects.toThrow(/figure timings/);
    await expect(ed.setFigureHold("f", "forever")).rejects.toThrow();
    expect(patchCount()).toBe(before);
    expect(ed.undoStack.value).toHaveLength(0);
  });

  it("a text undo keeps a hold set since in another tab", async () => {
    const t = fakeTable(figureRow());
    const ed = useChapterEditor("s");
    await ed.load();
    await ed.saveBlocks("f", [{ type: "text", content: "New words" }]);
    // Another tab (or the reader) sets the figure's hold meanwhile.
    const other = useChapterEditor("s");
    await other.load();
    await other.setFigureHold("f", "next");
    await ed.undo();
    expect(t.rows[0].content).toEqual({
      blocks,
      animationFlags: { transition: true, hold: "next" },
    });
    expect(t.rows[0].content_text).toBe("Figure 1. The guru.");
  });

  it("a later text save keeps the hold", async () => {
    const t = fakeTable(figureRow());
    const ed = useChapterEditor("s");
    await ed.load();
    await ed.setFigureHold("f", 0.5);
    await ed.saveBlocks("f", [{ type: "text", content: "New words" }]);
    expect(t.rows[0].content.animationFlags).toEqual({
      transition: true,
      hold: 0.5,
    });
  });

  it("a figure swap keeps the hold: it belongs to the paragraph", async () => {
    const t = fakeTable(figureRow());
    const ed = useChapterEditor("s");
    await ed.load();
    await ed.setFigureHold("f", 2);
    await ed.setFigure("f", "img-other", "auto");
    expect(t.rows[0].animation_id).toBe("img-other");
    expect(t.rows[0].content.animationFlags.hold).toBe(2);
  });
});

// Sections with UNIQUE (module_id, order_index) and (module_id, slug).
function fakeSections(initial, paragraphs = []) {
  const rows = initial.map((r) => ({ ...r }));
  const unique = () => {
    for (const key of ["order_index", "slug"]) {
      const seen = new Set();
      for (const r of rows) {
        const k = `${r.module_id}:${r[key]}`;
        if (seen.has(k))
          throw new Error(`API Error 409: duplicate ${key} ${k}`);
        seen.add(k);
      }
    }
  };
  authedRequest.mockImplementation(async (path, init = {}) => {
    if (path.startsWith("rpc/")) throw notPushed();
    if (path.startsWith("modules?"))
      return [{ id: "m1", slug: "c", status: "draft" }];
    if (path.startsWith("animations?")) return [];
    if (path.startsWith("paragraphs?")) return paragraphs;
    if (path.startsWith("sections?module_id"))
      return rows
        .map((r) => ({ ...r }))
        .sort((a, b) => a.order_index - b.order_index);
    const id = (path.match(/id=eq\.([^&]+)/) || [])[1];
    if (init.method === "PATCH") {
      const r = rows.find((x) => x.id === id);
      Object.assign(r, JSON.parse(init.body));
      unique();
      return [{ ...r }];
    }
    if (init.method === "POST") {
      const body = JSON.parse(init.body);
      const r = { id: body.id || `sec-${rows.length}`, ...body };
      rows.push(r);
      unique();
      return [{ ...r }];
    }
    if (init.method === "DELETE") {
      const i = rows.findIndex((x) => x.id === id);
      return rows.splice(i, 1);
    }
    return [];
  });
  const order = () =>
    rows
      .slice()
      .sort((a, b) => a.order_index - b.order_index)
      .map((r) => r.id);
  return { rows, order };
}

const secSeed = () =>
  [
    ["introduction", "Introduction"],
    ["story", "The story of attention"],
    ["measured", "Attention is measured"],
  ].map(([slug, title], i) => ({
    id: slug,
    module_id: "m1",
    slug,
    title,
    order_index: i,
  }));

describe("useChapterEditor sections (OPENBRAIN-62)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("adds a section in the middle with a unique slug, and undoes", async () => {
    const t = fakeSections(secSeed());
    const ed = useChapterEditor("c");
    await ed.load();
    const created = await ed.addSection(1, "The story of attention");
    expect(created.slug).toBe("the-story-of-attention");
    expect(t.order()).toEqual([
      "introduction",
      created.id,
      "story",
      "measured",
    ]);
    const again = await ed.addSection(4, "Introduction");
    expect(again.slug).toBe("introduction-section"); // reserved slug avoided
    await ed.undo();
    await ed.undo();
    expect(t.order()).toEqual(["introduction", "story", "measured"]);
  });

  it("renames, moves and undoes", async () => {
    const t = fakeSections(secSeed());
    const ed = useChapterEditor("c");
    await ed.load();
    await ed.renameSection("story", "A history of attention");
    expect(t.rows.find((r) => r.id === "story").title).toBe(
      "A history of attention"
    );
    await ed.moveSection("measured", -1);
    expect(t.order()).toEqual(["introduction", "measured", "story"]);
    await ed.undo();
    expect(t.order()).toEqual(["introduction", "story", "measured"]);
    await ed.undo();
    expect(t.rows.find((r) => r.id === "story").title).toBe(
      "The story of attention"
    );
  });

  it("only deletes empty sections, and undo brings one back", async () => {
    const t = fakeSections(secSeed(), [
      { id: "p", section_id: "story", order_index: 0, content: { blocks: [] } },
    ]);
    const ed = useChapterEditor("c");
    await ed.load();
    await expect(ed.deleteSection("story")).rejects.toThrow(/blocks first/);
    await ed.deleteSection("measured");
    expect(t.order()).toEqual(["introduction", "story"]);
    await ed.undo();
    expect(t.order()).toEqual(["introduction", "story", "measured"]);
  });
});

describe("useChapterEditor cover (OPENBRAIN-67)", () => {
  beforeEach(() => vi.clearAllMocks());

  function coverApi({ refuse = false } = {}) {
    const patches = [];
    authedRequest.mockImplementation(async (path, init = {}) => {
      if (path.startsWith("modules?id=eq.m1") && init.method === "PATCH") {
        const body = JSON.parse(init.body);
        patches.push(body);
        return refuse ? [] : [{ id: "m1", ...body }];
      }
      if (path.startsWith("modules?"))
        return [{ id: "m1", slug: "s", cover_image_url: "/old.jpg" }];
      return [];
    });
    return patches;
  }

  it("sets the cover and undo restores the previous one", async () => {
    const patches = coverApi();
    const ed = useChapterEditor("s");
    await ed.load();
    await ed.setCover("https://x.supabase.co/new.jpg");
    expect(patches).toEqual([
      { cover_image_url: "https://x.supabase.co/new.jpg" },
    ]);
    expect(ed.module.value.cover_image_url).toBe(
      "https://x.supabase.co/new.jpg"
    );
    await ed.undo();
    expect(patches[1]).toEqual({ cover_image_url: "/old.jpg" });
    expect(ed.module.value.cover_image_url).toBe("/old.jpg");
  });

  it("edits and undoes the unified cover while preserving reactive art", async () => {
    const patches = coverApi();
    const ed = useChapterEditor("s");
    await ed.load();
    const cover = { image: "/seed.webp", reactive: { lottie: "/eyes.json" } };
    ed.module.value.cover = cover;
    await ed.setCover("/own.webp");
    expect(patches[0]).toEqual({
      cover_image_url: "/own.webp",
      cover: { ...cover, image: "/own.webp" },
    });
    await ed.undo();
    expect(ed.module.value.cover).toEqual(cover);
    await ed.setCover(null);
    expect(ed.module.value.cover).toEqual({ ...cover, image: null });
  });

  it("resets to the default with null, and reports a refused save", async () => {
    const patches = coverApi();
    const ed = useChapterEditor("s");
    await ed.load();
    await ed.setCover(null);
    expect(patches).toEqual([{ cover_image_url: null }]);

    coverApi({ refuse: true });
    await expect(ed.setCover("/x.jpg")).rejects.toThrow(/didn't allow/);
    expect(ed.undoStack.value).toHaveLength(1);
  });
});

describe("useChapterEditor subsections (OPENBRAIN-70)", () => {
  beforeEach(() => vi.clearAllMocks());

  const flat = () =>
    ["a", "b", "c", "d"].map((id, i) => ({
      id,
      section_id: "s1",
      order_index: i,
      content: { blocks: [{ type: "text", content: id }] },
      content_text: id,
      is_subsection_header: false,
      subsection_level: 0,
    }));
  const levels = (t) =>
    t.rows
      .slice()
      .sort((x, y) => x.order_index - y.order_index)
      .map((r) => (r.is_subsection_header ? "H" : r.subsection_level));

  it("adds a heading and the blocks below join it, with one undo", async () => {
    const t = fakeTable(flat());
    const ed = useChapterEditor("s");
    await ed.load();
    const { row, adopted } = await ed.insertSubsection("s1", 2, [
      { type: "text", content: "Methods" },
    ]);
    expect(adopted).toBe(2);
    expect(t.order()).toEqual(["a", "b", row.id, "c", "d"]);
    expect(levels(t)).toEqual([0, 0, "H", 1, 1]);
    expect(ed.undoStack.value.map((u) => u.label)).toEqual(["Add subsection"]);
    await ed.undo();
    expect(t.order()).toEqual(["a", "b", "c", "d"]);
    expect(levels(t)).toEqual([0, 0, 0, 0]);
  });

  it("stops adopting at the next subsection heading", async () => {
    const rows = flat();
    rows[3] = { ...rows[3], is_subsection_header: true, subsection_level: 1 };
    const t = fakeTable(rows);
    const ed = useChapterEditor("s");
    await ed.load();
    await ed.insertSubsection("s1", 1, [{ type: "text", content: "H1" }]);
    expect(levels(t)).toEqual([0, "H", 1, 1, "H"]);
  });

  it("indents only under a subsection, outdents, and undoes", async () => {
    const t = fakeTable(flat());
    const ed = useChapterEditor("s");
    await ed.load();
    expect(ed.canIndent("b")).toBe(false); // no subsection above
    await ed.insertSubsection("s1", 1, [{ type: "text", content: "H" }]);
    // Taking c out takes d (after it in the subsection) out too.
    expect(await ed.shiftLevel("c", -1)).toBe(2);
    expect(levels(t)).toEqual([0, "H", 1, 0, 0]);
    expect(ed.canIndent("c")).toBe(true);
    await ed.undo();
    expect(levels(t)).toEqual([0, "H", 1, 1, 1]);
    await ed.shiftLevel("c", 1); // one deeper
    expect(levels(t)).toEqual([0, "H", 1, 2, 1]);
    expect(ed.canIndent("c")).toBe(false); // 2 is the deepest
  });

  it("ungroups a subsection and undo regroups it", async () => {
    const t = fakeTable(flat());
    const ed = useChapterEditor("s");
    await ed.load();
    const { row } = await ed.insertSubsection("s1", 1, [
      { type: "text", content: "H" },
    ]);
    await ed.shiftLevel("c", 1);
    await ed.ungroupSubsection(row.id);
    expect(levels(t)).toEqual([0, 0, 0, 0, 0]);
    await ed.undo();
    expect(levels(t)).toEqual([0, "H", 1, 2, 1]);
  });
});

describe("useChapterEditor chapter details (OPENBRAIN-70 C1, C2)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("conditions renaming a section and undoing it on the title's version", async () => {
    const section = { id: "s1", title: "First", updated_at: "v1" };
    authedRequest.mockImplementation(async (path, init = {}) => {
      if (path.startsWith("modules?")) return [{ id: "m1" }];
      if (!path.startsWith("sections?")) return [];
      if (init.method === "PATCH") {
        if (!path.endsWith("&updated_at=eq." + section.updated_at)) return [];
        Object.assign(section, JSON.parse(init.body), { updated_at: "v2" });
      }
      return [{ ...section }];
    });
    const ed = useChapterEditor("s");
    await ed.load();
    await ed.renameSection("s1", "Second");
    expect(section.title).toBe("Second");
    Object.assign(section, { title: "Reader's change", updated_at: "v3" });
    await expect(ed.undo()).rejects.toThrow(/changed/);
    await expect(ed.renameSection("s1", "Third")).rejects.toThrow(/changed/);
    expect(section.title).toBe("Reader's change");
  });

  it("checks the loaded version for details, cover and undo, keeping a concurrent save intact", async () => {
    const row = {
      id: "m1",
      title: "Before",
      updated_at: "2026-12-18T00:00:00+00:00",
    };
    authedRequest.mockImplementation(async (path, init = {}) => {
      if (!path.startsWith("modules?")) return [];
      if (init.method === "PATCH") {
        const filter = new URLSearchParams(path.split("?")[1]);
        if (filter.get("updated_at") !== "eq." + row.updated_at) return [];
        Object.assign(row, JSON.parse(init.body), {
          updated_at: row.updated_at + "1",
        });
      }
      return [{ ...row }];
    });
    const ed = useChapterEditor("s");
    await ed.load();
    await ed.setDetails({ title: "First save" });
    expect(ed.undoStack.value.at(-1).affectsDetails).toBe(true);
    await ed.setCover("/a.jpg");
    await ed.undo();
    expect(row.cover_image_url).toBeNull();
    row.title = "Their version";
    row.updated_at = "another update";
    await expect(ed.undo()).rejects.toThrow(/changed/);
    await expect(ed.setDetails({ title: "Mine" })).rejects.toThrow(/changed/);
    await expect(ed.setCover("/b.jpg")).rejects.toThrow(/changed/);
    expect(row).toMatchObject({
      title: "Their version",
      cover_image_url: null,
    });
    expect(ed.undoStack.value).toHaveLength(1);
  });

  it("saves title, subtitle and authors, and undo restores them", async () => {
    const patches = [];
    authedRequest.mockImplementation(async (path, init = {}) => {
      if (path.startsWith("modules?id=eq.m1") && init.method === "PATCH") {
        const body = JSON.parse(init.body);
        patches.push(body);
        return [{ id: "m1", ...body }];
      }
      if (path.startsWith("modules?"))
        return [{ id: "m1", title: "Old", description: "Long", authors: null }];
      return [];
    });
    const ed = useChapterEditor("s");
    await ed.load();
    const authors = [{ name: "Stuart Trenholm", affiliation: "MNI" }];
    await ed.setDetails({ title: "New", description: "Short", authors });
    expect(patches[0]).toEqual({ title: "New", description: "Short", authors });
    expect(ed.module.value.authors).toEqual(authors);
    await ed.undo();
    expect(patches[1]).toEqual({
      title: "Old",
      description: "Long",
      authors: null,
    });
    expect(ed.module.value.title).toBe("Old");
  });
});

describe("useChapterEditor figures: panel or text (OPENBRAIN-70 B2)", () => {
  beforeEach(() => vi.clearAllMocks());

  const skull = {
    id: "fig1",
    media_type: "image",
    title: "Incan skull",
    image_file_url: "/img/fig01-01.jpg",
    config: {
      caption: "An Incan skull.",
      images: [{ src: "/img/fig01-01.jpg", alt: "A trepanned skull" }],
    },
  };
  const rowsWith = () => {
    const r = seed().map((x) => ({ ...x, subsection_level: 0 }));
    r[0].animation_id = "fig1";
    return r;
  };

  it("moves a panel figure into the text after its paragraph, one undo", async () => {
    const t = fakeTable(rowsWith(), [skull]);
    const ed = useChapterEditor("s");
    await ed.load();
    const { row } = await ed.figureToText("a");
    expect(t.order()).toEqual(["a", row.id, "b", "c"]);
    expect(t.rows.find((r) => r.id === "a").animation_id).toBeNull();
    expect(row.content.blocks[0]).toMatchObject({
      type: "image",
      src: "/img/fig01-01.jpg",
      alt: "A trepanned skull",
      caption: "An Incan skull.",
    });
    expect(ed.undoStack.value.map((u) => u.label)).toEqual([
      "Figure into text",
    ]);
    await ed.undo();
    expect(t.order()).toEqual(["a", "b", "c"]);
    expect(t.rows.find((r) => r.id === "a").animation_id).toBe("fig1");
  });

  it("moves an image block into the panel of the paragraph before it", async () => {
    const r = seed().map((x) => ({ ...x, subsection_level: 0 }));
    r[1].content = {
      blocks: [
        { type: "image", src: "/img/new.jpg", alt: "New", caption: "Cap" },
      ],
    };
    const media = [];
    const t = fakeTable(r, media);
    const ed = useChapterEditor("s");
    await ed.load();
    const { host } = await ed.imageToPanel("b");
    expect(host.id).toBe("a");
    expect(t.order()).toEqual(["a", "c"]);
    expect(media).toHaveLength(1); // added to the library
    expect(t.rows.find((x) => x.id === "a").animation_id).toBe(media[0].id);
    await ed.undo();
    expect(t.order()).toEqual(["a", "b", "c"]);
    expect(t.rows.find((x) => x.id === "a").animation_id ?? null).toBeNull();
  });

  it("refuses to move a non-image figure into the text", async () => {
    fakeTable(rowsWith(), [{ ...skull, media_type: "lottie" }]);
    const ed = useChapterEditor("s");
    await ed.load();
    await expect(ed.figureToText("a")).rejects.toThrow(/Only image figures/);
  });
});

describe("useChapterEditor figure frames (OPENBRAIN-70 B3)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("saves frames, caption and title; undo restores them", async () => {
    const media = [
      {
        id: "fig2",
        media_type: "image",
        title: "Methods",
        image_file_url: "/a.jpg",
        config: { placeholder: true, images: [{ src: "/a.jpg" }] },
      },
    ];
    const patches = [];
    authedRequest.mockImplementation(async (path, init = {}) => {
      if (path.startsWith("modules?")) return [{ id: "m1" }];
      if (path.startsWith("animations?id=eq.fig2") && init.method === "PATCH") {
        const body = JSON.parse(init.body);
        patches.push(body);
        return [{ ...media[0], ...body }];
      }
      if (path.startsWith("animations?")) return media;
      return [];
    });
    const ed = useChapterEditor("s");
    await ed.load();
    await ed.setFigureFrames("fig2", {
      title: "Trepanation",
      caption: "Four methods",
      images: [
        { src: "/b.jpg", alt: "B", caption: "" },
        { src: "/a.jpg", alt: "", caption: "First" },
      ],
    });
    expect(patches[0]).toMatchObject({
      title: "Trepanation",
      image_file_url: "/b.jpg",
      config: {
        placeholder: true, // other config keys are kept
        caption: "Four methods",
        images: [
          { src: "/b.jpg", alt: "B" },
          { src: "/a.jpg", caption: "First" },
        ],
      },
    });
    await ed.undo();
    expect(patches[1]).toMatchObject({
      title: "Methods",
      image_file_url: "/a.jpg",
      config: { placeholder: true, images: [{ src: "/a.jpg" }] },
    });
    await expect(
      ed.setFigureFrames("fig2", { title: "x", caption: "", images: [] })
    ).rejects.toThrow(/at least one image/);
  });
});

describe("useChapterEditor figure widgets (OPENBRAIN-80)", () => {
  beforeEach(() => vi.clearAllMocks());

  function widgetApi() {
    const media = [
      {
        id: "rx",
        media_type: "lottie",
        title: "Refraction errors",
        animation_key: "animationImpairedVision",
        config: { toggle: "Corrected", fullscreen: true },
      },
    ];
    const patches = [];
    authedRequest.mockImplementation(async (path, init = {}) => {
      if (path.startsWith("modules?")) return [{ id: "m1" }];
      if (path.startsWith("animations?id=eq.rx") && init.method === "PATCH") {
        const body = JSON.parse(init.body);
        patches.push(body);
        Object.assign(media[0], body);
        return [{ ...media[0] }];
      }
      if (path.startsWith("animations?")) return media.map((m) => ({ ...m }));
      if (path.startsWith("animation_states?animation_id=eq.rx"))
        return [
          { state_label: "Step 1", state_description: "Normal eye" },
          { state_label: "Step 2", state_description: null },
        ];
      return [];
    });
    return { patches, media };
  }

  it("reads the state labels, falling back to the label", async () => {
    widgetApi();
    const ed = useChapterEditor("s");
    await ed.load();
    expect(await ed.loadFigureStates("rx")).toEqual(["Normal eye", "Step 2"]);
  });

  it("saves title and content into config, keeping its flags; undo restores", async () => {
    const { patches, media } = widgetApi();
    const ed = useChapterEditor("s");
    await ed.load();
    // Changed elsewhere after this page loaded: kept, not overwritten.
    media[0].config = { ...media[0].config, note: "added elsewhere" };
    await ed.setFigureContent("rx", {
      title: " Refraction ",
      content: { toggle: "With glasses" },
    });
    expect(patches[0]).toMatchObject({
      title: "Refraction",
      config: {
        toggle: "Corrected",
        fullscreen: true,
        note: "added elsewhere",
        content: { toggle: "With glasses" },
      },
    });
    await ed.undo();
    expect(patches[1]).toMatchObject({
      title: "Refraction errors",
      config: { toggle: "Corrected", fullscreen: true },
    });
    expect(patches[1].config).not.toHaveProperty("content");
    await expect(
      ed.setFigureContent("rx", { title: " ", content: {} })
    ).rejects.toThrow(/needs a title/);
  });
});

describe("useChapterEditor box placement (OPENBRAIN-70 A3, A4)", () => {
  beforeEach(() => vi.clearAllMocks());

  function boxApi() {
    const secs = [
      { id: "s1", slug: "where-is-my-mind", order_index: 1 },
      { id: "bx", slug: "box-descartes", order_index: 6 },
    ];
    const patches = [];
    authedRequest.mockImplementation(async (path, init = {}) => {
      if (path.startsWith("modules?")) return [{ id: "m1" }];
      if (path.startsWith("sections?id=eq.") && init.method === "PATCH") {
        const id = path.match(/id=eq\.([^&]+)/)[1];
        const body = JSON.parse(init.body);
        patches.push(body);
        const r = secs.find((x) => x.id === id);
        Object.assign(r, body);
        return [{ ...r }];
      }
      if (path.startsWith("sections?")) return secs.map((x) => ({ ...x }));
      if (path === "sections" && init.method === "POST") {
        const r = { id: "new", ...JSON.parse(init.body) };
        secs.push(r);
        return [r];
      }
      return [];
    });
    return { secs, patches };
  }

  it("places a box under a section after a paragraph, and undoes", async () => {
    const { patches } = boxApi();
    const ed = useChapterEditor("s");
    await ed.load();
    await ed.setBoxPlacement("bx", { parentId: "s1", anchorParagraphId: "p9" });
    expect(patches[0]).toMatchObject({
      parent_section_id: "s1",
      anchor_paragraph_id: "p9",
    });
    await ed.undo();
    expect(patches[1]).toMatchObject({
      parent_section_id: null,
      anchor_paragraph_id: null,
    });
  });

  it("drops the anchor without a parent, and refuses ordinary sections", async () => {
    const { patches } = boxApi();
    const ed = useChapterEditor("s");
    await ed.load();
    await ed.setBoxPlacement("bx", { parentId: null, anchorParagraphId: "p9" });
    expect(patches[0].anchor_paragraph_id).toBeNull();
    await expect(ed.setBoxPlacement("s1", { parentId: "bx" })).rejects.toThrow(
      /Only breakout boxes/
    );
  });

  it("adds a new breakout box with a box- slug", async () => {
    const { secs } = boxApi();
    const ed = useChapterEditor("s");
    await ed.load();
    await ed.addSection(2, "Humoral theory", { box: true });
    expect(secs.find((x) => x.id === "new").slug).toBe("box-humoral-theory");
  });
});

describe("the chapter's own media (OPENBRAIN-71)", () => {
  beforeEach(() => vi.clearAllMocks());

  const bucket = "https://x.supabase.co/storage/v1/object/public/chapter-media";
  const library = [
    { id: "fig", media_type: "lottie", animation_key: "animationFig1" },
    { id: "sec-fig", media_type: "video", video_file_url: "Glaucoma" },
    { id: "inline", media_type: "image", image_file_url: "GABAergic" },
    {
      id: "card",
      media_type: "image",
      image_file_url: `${bucket}/modules/another/card.webp`,
    },
    {
      id: "uploaded",
      media_type: "image",
      image_file_url: `${bucket}/modules/the-retina/9f.webp`,
    },
    {
      id: "elsewhere",
      media_type: "image",
      image_file_url: `${bucket}/modules/stress/1c.webp`,
    },
    { id: "unused", media_type: "lottie", animation_key: "animationOther" },
  ];

  it("is what the chapter uses, and what was uploaded from it", async () => {
    authedRequest.mockImplementation(async (path) => {
      if (path.startsWith("modules?"))
        return [{ id: "m1", slug: "the-retina", status: "draft" }];
      if (path.startsWith("sections?"))
        return [
          {
            id: "s1",
            order_index: 0,
            animation_id: "sec-fig",
            box_card: { image: { src: library[3].image_file_url, alt: "" } },
          },
        ];
      if (path.startsWith("animations?")) return library;
      if (path.startsWith("paragraphs?section_id"))
        return [
          {
            id: "a",
            section_id: "s1",
            order_index: 0,
            animation_id: "fig",
            content: {
              blocks: [
                { type: "text", content: "a" },
                { type: "image", src: "GABAergic", alt: "" },
              ],
            },
          },
        ];
      return [];
    });
    const ed = useChapterEditor("the-retina");
    await ed.load();
    expect([...ed.chapterMediaIds.value].sort()).toEqual(
      ["card", "fig", "inline", "sec-fig", "uploaded"].sort()
    );
  });
});

describe("videos (OPENBRAIN-70 D2)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("adds a YouTube video to the library once, then reuses it", async () => {
    const media = [];
    fakeTable(seed(), media);
    const ed = useChapterEditor("s");
    await ed.load();
    const a = await ed.addYouTubeMedia("g4-6A8u8QBc", "History of neuro");
    const b = await ed.addYouTubeMedia("g4-6A8u8QBc", "Again");
    expect(a.id).toBe(b.id);
    expect(media).toHaveLength(1);
    expect(media[0]).toMatchObject({
      media_type: "youtube",
      youtube_id: "g4-6A8u8QBc",
      animation_key: "youtube-g4-6A8u8QBc",
    });
  });
});

describe("widgets as panel figures (OPENBRAIN-70 B5)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("adds one library row per widget and sets it as the figure", async () => {
    const media = [];
    const t = fakeTable(seed(), media);
    const ed = useChapterEditor("s");
    await ed.load();
    const m = await ed.setPanelWidget("a", {
      widgetId: "phrenology",
      title: "Phrenology",
    });
    await ed.setPanelWidget("b", { widgetId: "phrenology", title: "Again" });
    expect(media).toHaveLength(1);
    expect(m).toMatchObject({
      media_type: "widget",
      animation_key: "widget-phrenology",
      config: { widgetId: "phrenology" },
    });
    expect(t.rows.find((r) => r.id === "a").animation_id).toBe(m.id);
    expect(t.rows.find((r) => r.id === "b").animation_id).toBe(m.id);
  });

  it("explains the missing database update", async () => {
    fakeTable(seed(), []);
    const ed = useChapterEditor("s");
    await ed.load();
    authedRequest.mockImplementationOnce(async () => {
      throw new Error(
        'API Error 400: new row violates check constraint "animations_media_type_check"'
      );
    });
    await expect(
      ed.setPanelWidget("a", { widgetId: "phrenology" })
    ).rejects.toThrow(/OPENBRAIN-70 database update/);
  });
});

// OPENBRAIN-67. A paragraphs table that behaves like the database for a
// conditional save: a PATCH filtered on updated_at matches only that
// version, and every update moves updated_at (the table's trigger).
function versionedTable(initial) {
  const rows = initial.map((r, i) => ({ updated_at: `t0-${i}`, ...r }));
  let clock = 0;
  const writes = [];
  let failWrite = () => false;
  authedRequest.mockImplementation(async (path, init = {}) => {
    if (path.startsWith("rpc/")) throw notPushed();
    if (path.startsWith("modules?")) return [{ id: "m1", status: "published" }];
    if (path.startsWith("sections?")) return [{ id: "s1", order_index: 0 }];
    if (path.startsWith("animations?")) return [];
    if (path.startsWith("paragraphs?section_id"))
      return rows.map((r) => structuredClone(r));
    const id = (path.match(/id=eq\.([^&]+)/) || [])[1];
    const version = (path.match(/updated_at=eq\.([^&]+)/) || [])[1];
    const row = rows.find((r) => r.id === id);
    if (init.method === "PATCH") {
      const body = JSON.parse(init.body);
      if (failWrite(id, body)) throw new Error("API Error 500: offline");
      if (!row) return [];
      if (version && decodeURIComponent(version) !== row.updated_at) return [];
      Object.assign(row, body, { updated_at: `t${++clock}` });
      const seen = new Set();
      for (const r of rows) {
        if (seen.has(r.order_index))
          throw new Error(`API Error 409: duplicate key ${r.order_index}`);
        seen.add(r.order_index);
      }
      writes.push({ id, body });
      return [structuredClone(row)];
    }
    return row ? [structuredClone(row)] : [];
  });
  return {
    rows,
    writes,
    failWrites: (when) => (failWrite = when),
    order: () =>
      rows
        .slice()
        .sort((a, b) => a.order_index - b.order_index)
        .map((r) => r.id),
  };
}

const para = (id, order_index, text) => ({
  id,
  section_id: "s1",
  order_index,
  content: { blocks: [{ type: "text", content: text }] },
  content_text: text,
});
const text = (content) => [{ type: "text", content }];

describe("saving over a newer version (OPENBRAIN-67)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("sends the save as a PATCH on the version that was loaded", async () => {
    const t = versionedTable([para("a", 0, "Old")]);
    const ed = useChapterEditor("s");
    await ed.load();
    await ed.saveBlocks("a", text("Mine"));
    const patch = authedRequest.mock.calls.find(
      ([, init]) => init?.method === "PATCH"
    );
    expect(patch[0]).toBe("paragraphs?id=eq.a&updated_at=eq.t0-0");
    expect(t.rows[0].content_text).toBe("Mine");
    // The page now holds the saved version, so the next save goes through.
    await ed.saveBlocks("a", text("Mine again"));
    expect(t.rows[0].content_text).toBe("Mine again");
  });

  it("does not undo a newer text edit by another author", async () => {
    const t = versionedTable([para("a", 0, "Before")]);
    const ed = useChapterEditor("s");
    await ed.load();
    await ed.saveBlocks("a", text("Saved here"));
    const other = useChapterEditor("s");
    await other.load();
    await other.saveBlocks("a", text("Saved elsewhere"));
    await expect(ed.undo()).rejects.toThrow(/newer text/);
    expect(t.writes).toHaveLength(2);
    expect(t.rows[0].content_text).toBe("Saved elsewhere");
    expect(ed.undoStack.value).toHaveLength(1);
  });

  it("checks the version again between reading and undoing", async () => {
    const t = versionedTable([para("a", 0, "Before")]);
    const ed = useChapterEditor("s");
    await ed.load();
    await ed.saveBlocks("a", text("Saved"));
    t.failWrites(() => {
      t.rows[0].updated_at = "changed";
      t.rows[0].content = { blocks: text("Another save") };
      return false;
    });
    await expect(ed.undo()).rejects.toThrow(/changed/);
    expect(t.writes).toHaveLength(1);
    expect(t.rows[0].content.blocks).toEqual(text("Another save"));
  });

  it("writes nothing and reports the stored text when it changed elsewhere", async () => {
    const t = versionedTable([para("a", 0, "Old")]);
    const ed = useChapterEditor("s");
    await ed.load();
    const other = useChapterEditor("s");
    await other.load();
    await other.saveBlocks("a", text("Theirs"));

    const failed = await ed.saveBlocks("a", text("Mine")).catch((e) => e);
    expect(failed).toBeInstanceOf(SaveConflict);
    expect(failed.theirs.content.blocks).toEqual(text("Theirs"));
    expect(t.rows[0].content_text).toBe("Theirs");
    expect(ed.undoStack.value).toHaveLength(0);
  });

  it("'save mine anyway' saves over the current version, and Undo brings theirs back", async () => {
    const t = versionedTable([para("a", 0, "Old")]);
    const ed = useChapterEditor("s");
    await ed.load();
    const other = useChapterEditor("s");
    await other.load();
    await other.saveBlocks("a", text("Theirs"));

    const conflict = await ed.saveBlocks("a", text("Mine")).catch((e) => e);
    expect(conflict).toBeInstanceOf(SaveConflict);
    await ed.saveBlocks("a", text("Mine"), "Edit", {
      reviewed: conflict.theirs,
    });
    expect(t.rows[0].content_text).toBe("Mine");
    await ed.undo();
    expect(t.rows[0].content_text).toBe("Theirs");
  });

  it("'use their version' shows the stored row and lets the next save through", async () => {
    const t = versionedTable([para("a", 0, "Old")]);
    const ed = useChapterEditor("s");
    await ed.load();
    const other = useChapterEditor("s");
    await other.load();
    await other.saveBlocks("a", text("Theirs"));

    const failed = await ed.saveBlocks("a", text("Mine")).catch((e) => e);
    ed.adoptStored(failed.theirs);
    expect(ed.paragraphs.value[0].content_text).toBe("Theirs");
    await ed.saveBlocks("a", text("Theirs, corrected"));
    expect(t.rows[0].content_text).toBe("Theirs, corrected");
  });

  it("checks for another writer again after a conflict has been reviewed", async () => {
    const t = versionedTable([para("a", 0, "Before")]);
    const ed = useChapterEditor("s");
    const other = useChapterEditor("s");
    await ed.load();
    await other.load();
    await other.saveBlocks("a", text("First update"));
    const first = await ed.saveBlocks("a", text("Mine")).catch((e) => e);
    await other.saveBlocks("a", text("Later update"));
    const next = await ed
      .saveBlocks("a", text("Mine"), "Edit", { reviewed: first.theirs })
      .catch((e) => e);
    expect(next).toBeInstanceOf(SaveConflict);
    expect(next.theirs.content.blocks).toEqual(text("Later update"));
    expect(t.writes).toHaveLength(2);
    expect(ed.undoStack.value).toHaveLength(0);
    await ed.saveBlocks("a", text("Mine"), "Edit", { reviewed: next.theirs });
    await ed.undo();
    expect(t.rows[0].content_text).toBe("Later update");
  });

  it("accepts an identical change from elsewhere without a redundant save or undo", async () => {
    const t = versionedTable([para("a", 0, "Before")]);
    const ed = useChapterEditor("s");
    const other = useChapterEditor("s");
    await ed.load();
    await other.load();
    await other.saveBlocks("a", text("Same"));
    await ed.saveBlocks("a", text("Same"));
    expect(t.writes).toHaveLength(1);
    expect(ed.paragraphs.value[0].content_text).toBe("Same");
    expect(ed.undoStack.value).toHaveLength(0);
  });

  it("is not a conflict when only the block's place or figure changed", async () => {
    const t = versionedTable([para("a", 0, "Old"), para("b", 1, "Next")]);
    const ed = useChapterEditor("s");
    await ed.load();
    const other = useChapterEditor("s");
    await other.load();
    await other.moveParagraph("a", 1);
    await other.setFigureHold("a", "next");

    await ed.saveBlocks("a", text("Mine"));
    const a = t.rows.find((r) => r.id === "a");
    expect(a.content.blocks).toEqual(text("Mine"));
    // Their changes are kept: the edit went onto the newer row.
    expect(a.content.animationFlags.hold).toBe("next");
    expect(t.order()).toEqual(["b", "a"]);
  });

  it("still tells a refused save from a conflict", async () => {
    const t = versionedTable([para("a", 0, "Old")]);
    const ed = useChapterEditor("s");
    await ed.load();
    // Not a creator: the database matches no row and the row is unchanged.
    const serve = authedRequest.getMockImplementation();
    authedRequest.mockImplementation((path, init = {}) =>
      init.method === "PATCH" ? Promise.resolve([]) : serve(path, init)
    );
    await expect(ed.saveBlocks("a", text("Mine"))).rejects.toThrow(
      /didn't allow/
    );
    expect(t.rows[0].content_text).toBe("Old");
  });
});

describe("a move that fails part-way (OPENBRAIN-67)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("puts the order back and says so", async () => {
    const t = versionedTable([
      para("a", 0, "A"),
      para("b", 1, "B"),
      para("c", 2, "C"),
    ]);
    const ed = useChapterEditor("s");
    await ed.load();
    // Parking works; the first real position fails once.
    let failed = false;
    t.failWrites((id, body) => {
      if (failed || body.order_index >= 100000) return false;
      failed = true;
      return true;
    });
    await expect(ed.moveParagraph("a", 1)).rejects.toThrow(
      /order is as it was/
    );
    expect(t.order()).toEqual(["a", "b", "c"]);
    expect(t.rows.every((r) => r.order_index < 3)).toBe(true);
    expect(ed.undoStack.value).toHaveLength(0);
  });

  it("says readers may see the wrong order when it can't put it back", async () => {
    const t = versionedTable([para("a", 0, "A"), para("b", 1, "B")]);
    const ed = useChapterEditor("s");
    await ed.load();
    let writes = 0;
    t.failWrites(() => ++writes > 2); // parked, then the connection is gone
    await expect(ed.moveParagraph("a", 1)).rejects.toThrow(
      /Reload the page and check/
    );
  });
});

// OPENBRAIN-71. The two move functions as the database runs them
// (20261204200000_atomic_chapter_moves.sql; executed for real in
// src/__tests__/atomicChapterMoves.sql.test.js): one call swaps two
// neighbours or changes nothing, and refuses rows that are not the version
// the caller holds. `key` is the column that groups neighbours.
function moveFunction(rows, key, { fail = () => null } = {}) {
  let clock = 0;
  return (body) => {
    const failure = fail(body);
    if (failure) throw failure;
    const a = rows.find((r) => r.id === body.p_id);
    const b = rows.find((r) => r.id === body.p_other_id);
    const between =
      a &&
      b &&
      rows.some(
        (r) =>
          r[key] === a[key] &&
          r.order_index > Math.min(a.order_index, b.order_index) &&
          r.order_index < Math.max(a.order_index, b.order_index)
      );
    if (
      !a ||
      !b ||
      a === b ||
      a[key] !== b[key] ||
      a.updated_at !== body.p_updated_at ||
      b.updated_at !== body.p_other_updated_at ||
      between
    ) {
      const err = new Error('API Error 400: {"code":"P0001"}');
      err.status = 400;
      err.response = '{"code":"P0001","message":"move_stale"}';
      throw err;
    }
    const stamp = `moved-${++clock}`;
    [a.order_index, b.order_index] = [b.order_index, a.order_index];
    a.updated_at = b.updated_at = stamp;
    return [a, b]
      .sort((x, y) => x.order_index - y.order_index)
      .map((r) => structuredClone(r));
  };
}

// versionedTable with move_paragraph in the database.
function withMoveFunctions(t, options) {
  const move = moveFunction(t.rows, "section_id", options);
  const serve = authedRequest.getMockImplementation();
  const calls = [];
  authedRequest.mockImplementation(async (path, init = {}) => {
    if (path !== "rpc/move_paragraph") return serve(path, init);
    calls.push(JSON.parse(init.body));
    return move(calls.at(-1));
  });
  return { ...t, calls };
}

describe("a block move is one request (OPENBRAIN-71)", () => {
  beforeEach(() => vi.clearAllMocks());

  const three = () => [para("a", 0, "A"), para("b", 1, "B"), para("c", 2, "C")];

  it("asks the database to swap the two neighbours, with the versions it holds", async () => {
    const t = withMoveFunctions(versionedTable(three()));
    const ed = useChapterEditor("s");
    await ed.load();
    await ed.moveParagraph("a", 1);

    expect(t.calls).toEqual([
      {
        p_id: "a",
        p_other_id: "b",
        p_updated_at: "t0-0",
        p_other_updated_at: "t0-1",
      },
    ]);
    // Nothing was parked: the move is that one call.
    expect(t.writes).toHaveLength(0);
    expect(t.order()).toEqual(["b", "a", "c"]);
    expect(ed.paragraphsBySection.value.get("s1").map((p) => p.id)).toEqual([
      "b",
      "a",
      "c",
    ]);
    // The page holds the moved rows' new version, so the next save is not
    // taken for a conflict.
    await ed.saveBlocks("a", text("A, edited"));
    expect(t.rows.find((r) => r.id === "a").content_text).toBe("A, edited");
  });

  it("undoes with one more request", async () => {
    const t = withMoveFunctions(versionedTable(three()));
    const ed = useChapterEditor("s");
    await ed.load();
    await ed.moveParagraph("c", -1);
    expect(t.order()).toEqual(["a", "c", "b"]);
    expect(await ed.undo()).toBe("Move up");
    expect(t.order()).toEqual(["a", "b", "c"]);
    expect(t.calls).toHaveLength(2);
    expect(t.writes).toHaveLength(0);
  });

  it("falls back to the step-by-step move while the function isn't there, and asks only once", async () => {
    const t = versionedTable(three());
    const ed = useChapterEditor("s");
    await ed.load();
    await ed.moveParagraph("a", 1);
    await ed.moveParagraph("a", 1);
    expect(t.order()).toEqual(["b", "c", "a"]);
    const asked = authedRequest.mock.calls.filter(([path]) =>
      path.startsWith("rpc/")
    );
    expect(asked).toHaveLength(1);
    await ed.undo();
    expect(t.order()).toEqual(["b", "a", "c"]);
  });

  it("moves nothing when a neighbour was changed somewhere else, shows the stored order, and the next try works", async () => {
    const t = withMoveFunctions(versionedTable(three()));
    const ed = useChapterEditor("s");
    await ed.load();
    const other = useChapterEditor("s");
    await other.load();
    await other.saveBlocks("b", text("B, theirs"));
    await other.moveParagraph("c", -1); // a c b

    const failed = await ed.moveParagraph("a", 1).catch((e) => e);
    expect(failed).toBeInstanceOf(MoveStale);
    expect(failed.message).toMatch(/nothing was moved/);
    expect(t.order()).toEqual(["a", "c", "b"]);
    expect(ed.undoStack.value).toHaveLength(0);
    // The page caught up: their order and their text.
    const shown = ed.paragraphsBySection.value.get("s1");
    expect(shown.map((p) => p.id)).toEqual(["a", "c", "b"]);
    expect(shown[2].content_text).toBe("B, theirs");

    await ed.moveParagraph("a", 1);
    expect(t.order()).toEqual(["c", "a", "b"]);
  });

  it("keeps the open block's loaded text when it catches up, so its save still asks", async () => {
    const t = withMoveFunctions(versionedTable(three()));
    const ed = useChapterEditor("s");
    await ed.load();
    const other = useChapterEditor("s");
    await other.load();
    await other.saveBlocks("b", text("B, theirs"));

    // "b" is open in the editor while its neighbour is moved.
    ed.holdText("b");
    await expect(ed.moveParagraph("a", 1)).rejects.toBeInstanceOf(MoveStale);
    expect(
      ed.paragraphs.value.find((p) => p.id === "b").content.blocks
    ).toEqual(text("B"));
    const saved = await ed.saveBlocks("b", text("B, mine")).catch((e) => e);
    expect(saved).toBeInstanceOf(SaveConflict);
    expect(t.rows.find((r) => r.id === "b").content_text).toBe("B, theirs");
  });

  it("reports any other failure as it is and writes nothing more", async () => {
    const t = withMoveFunctions(versionedTable(three()), {
      fail: () => new Error("API Error 500: offline"),
    });
    const ed = useChapterEditor("s");
    await ed.load();
    await expect(ed.moveParagraph("a", 1)).rejects.toThrow(/offline/);
    expect(t.writes).toHaveLength(0);
    expect(t.order()).toEqual(["a", "b", "c"]);
    expect(ed.undoStack.value).toHaveLength(0);
  });
});

describe("a section move is one request (OPENBRAIN-71)", () => {
  beforeEach(() => vi.clearAllMocks());

  function sectionsWithMove() {
    const t = fakeSections(
      secSeed().map((sec, i) => ({ ...sec, updated_at: `t0-${i}` }))
    );
    const move = moveFunction(t.rows, "module_id");
    const serve = authedRequest.getMockImplementation();
    const calls = [];
    const patches = [];
    authedRequest.mockImplementation(async (path, init = {}) => {
      if (init.method === "PATCH") patches.push(path);
      if (path !== "rpc/move_section") return serve(path, init);
      calls.push(JSON.parse(init.body));
      return move(calls.at(-1));
    });
    return { ...t, calls, patches };
  }

  it("swaps two sections in one call, and undoes with one more", async () => {
    const t = sectionsWithMove();
    const ed = useChapterEditor("c");
    await ed.load();
    await ed.moveSection("measured", -1);
    expect(t.calls).toEqual([
      {
        p_id: "measured",
        p_other_id: "story",
        p_updated_at: "t0-2",
        p_other_updated_at: "t0-1",
      },
    ]);
    expect(t.patches).toHaveLength(0);
    expect(t.order()).toEqual(["introduction", "measured", "story"]);
    expect(ed.sections.value.map((sec) => sec.id)).toEqual([
      "introduction",
      "measured",
      "story",
    ]);
    await ed.undo();
    expect(t.order()).toEqual(["introduction", "story", "measured"]);
    expect(t.calls).toHaveLength(2);
  });

  it("moves nothing when the list changed somewhere else, and shows the stored list", async () => {
    const t = sectionsWithMove();
    const ed = useChapterEditor("c");
    await ed.load();
    // Renamed in another tab: the row is a newer version than this page's.
    Object.assign(
      t.rows.find((r) => r.id === "story"),
      { title: "A history of attention", updated_at: "elsewhere" }
    );
    await expect(ed.moveSection("measured", -1)).rejects.toBeInstanceOf(
      MoveStale
    );
    expect(t.order()).toEqual(["introduction", "story", "measured"]);
    expect(ed.sections.value.find((sec) => sec.id === "story").title).toBe(
      "A history of attention"
    );
    await ed.moveSection("measured", -1);
    expect(t.order()).toEqual(["introduction", "measured", "story"]);
  });
});

describe("useChapterEditor: drag and position moves", () => {
  function positionTable() {
    const table = versionedTable(
      ["a", "b", "c", "d"].map((id, i) => para(id, i, id))
    );
    const rest = authedRequest.getMockImplementation();
    const moves = [];
    authedRequest.mockImplementation(async (path, init) => {
      if (path !== "rpc/move_paragraph_to") return rest(path, init);
      const body = JSON.parse(init.body);
      moves.push(body);
      const rows = body.p_ids.map((id) =>
        table.rows.find((row) => row.id === id)
      );
      if (rows.some((row, i) => row.updated_at !== body.p_versions[i]))
        throw new Error("move_stale");
      const order = rows.map((r) => r.order_index);
      if (body.p_id === rows[0].id) rows.push(rows.shift());
      else rows.unshift(rows.pop());
      return rows.map((row, i) => {
        const updated_at = "version-" + moves.length;
        Object.assign(row, { order_index: order[i], updated_at });
        return { id: row.id, order_index: row.order_index, updated_at };
      });
    });
    return { table, moves };
  }
  const ids = (ed) => ed.paragraphsBySection.value.get("s1").map((r) => r.id);
  it("sends one contiguous slice and makes one inverse with fresh versions", async () => {
    const { table, moves } = positionTable();
    const ed = useChapterEditor("s");
    await ed.load();
    await ed.moveParagraphTo("b", 3);
    expect(ids(ed)).toEqual(["a", "c", "d", "b"]);
    expect(ed.undoStack.value).toHaveLength(1);
    expect(moves).toEqual([
      {
        p_id: "b",
        p_ids: ["b", "c", "d"],
        p_versions: ["t0-1", "t0-2", "t0-3"],
      },
    ]);
    await ed.undo();
    expect(ids(ed)).toEqual(["a", "b", "c", "d"]);
    expect(moves[1]).toEqual({
      p_id: "b",
      p_ids: ["c", "d", "b"],
      p_versions: Array(3).fill("version-1"),
    });
    expect(table.writes).toEqual([]);
  });
  it("refreshes a stale middle row and never replays the move", async () => {
    const { table, moves } = positionTable();
    const ed = useChapterEditor("s");
    await ed.load();
    table.rows[1].updated_at = "newer";
    await expect(ed.moveParagraphTo("a", 3)).rejects.toBeInstanceOf(MoveStale);
    expect(ids(ed)).toEqual(["a", "b", "c", "d"]);
    expect(ed.paragraphs.value[1].updated_at).toBe("newer");
    expect(moves).toHaveLength(1);
    expect(ed.undoStack.value).toHaveLength(0);
    expect(ed.saving.value).toBe(false);
  });
  it("never falls back to a series of writes if the migration is absent", async () => {
    const t = versionedTable([
      para("a", 0, "A"),
      para("b", 1, "B"),
      para("c", 2, "C"),
    ]);
    const ed = useChapterEditor("s");
    await ed.load();
    await expect(ed.moveParagraphTo("c", 0)).rejects.toThrow(/arrows/);
    expect(ed.positionAvailable.value).toBe(false);
    expect(t.writes).toHaveLength(0);
    expect(ed.undoStack.value).toHaveLength(0);
  });
});
