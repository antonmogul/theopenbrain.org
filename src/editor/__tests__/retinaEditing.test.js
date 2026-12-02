import { describe, expect, it, vi } from "vitest";
import { Editor } from "@tiptap/core";
import { chapterExtensions } from "@/editor/schema";
import { blocksToDoc, docToBlocks } from "@/editor/blocks";
import { withBlocks } from "@/editor/editability.mjs";
import fixture from "./fixtures/retina.editor.json";
import { chapterLockReason } from "@/editor/safety";
import { saveInlineEdit, undoInlineEdit } from "@/editor/inlineSave";
vi.mock("@/services/api/client", () => ({ authedRequest: vi.fn() }));
import { authedRequest } from "@/services/api/client";
import { useChapterEditor } from "@/composables/useChapterEditor";

function table() {
  const rows = structuredClone(fixture.paragraphs);
  const writes = [];
  // No network fallback: unexpected calls fail, including drafts/versions.
  const rest = vi.fn(async (path, init = {}) => {
    if (path.startsWith("modules?")) return [fixture.module];
    if (path.startsWith("sections?")) return fixture.sections;
    if (path.startsWith("animations?")) return fixture.animations;
    if (path.startsWith("paragraphs?section_id")) return structuredClone(rows);
    const id = path.match(/^paragraphs\?id=eq\.([^&]+)/)?.[1];
    const row = rows.find((p) => p.id === id);
    if (!row) throw new Error(`Unexpected REST call: ${path}`);
    if (init.method === "PATCH") {
      const body = JSON.parse(init.body);
      writes.push({ id, body });
      Object.assign(row, body);
    } else if (init.method && init.method !== "GET")
      throw new Error("Unexpected write");
    return [structuredClone(row)];
  });
  return { rows, writes, rest };
}

// Independent of the parser/serializer under test: compare the characters
// and semantic markup in the source, plus all structured block metadata.
function htmlMeaning(html) {
  const root = document.createElement("div");
  root.innerHTML = html || "";
  const out = [];
  function walk(node, marks = []) {
    if (node.nodeType === 3) {
      for (const ch of node.textContent) out.push([ch, marks.slice().sort()]);
    } else if (node.nodeType === 1) {
      let tag = node.tagName.toLowerCase();
      tag = { b: "strong", i: "em" }[tag] || tag;
      const attrs = [...node.attributes].map((a) => [a.name, a.value]).sort();
      const key = JSON.stringify([tag, attrs]);
      if (!node.childNodes.length) out.push(["", [...marks, key].sort()]);
      node.childNodes.forEach((n) => walk(n, [...marks, key]));
    }
  }
  root.childNodes.forEach((n) => walk(n));
  return out;
}
function meaning(blocks) {
  return blocks.map((b) => ({
    ...b,
    ...(typeof b.content === "string"
      ? { content: htmlMeaning(b.content) }
      : {}),
  }));
}

describe("published Retina editing (OPENBRAIN-110)", () => {
  it("covers every row, including boxes, headers, figures and references", () => {
    expect(fixture.module.status).toBe("published");
    expect(fixture.paragraphs).toHaveLength(206);
    expect(
      fixture.sections.filter((s) => s.slug.startsWith("box-"))
    ).toHaveLength(7);
    expect(fixture.paragraphs.some((p) => p.is_subsection_header)).toBe(true);
  });
  it.each(fixture.paragraphs.map((p) => [p.id, p]))(
    "opens and round-trips %s",
    (_id, p) => {
      expect(chapterLockReason(p.content.blocks)).toBeNull();
      const editor = new Editor({
        extensions: chapterExtensions(),
        content: blocksToDoc(p.content.blocks),
      });
      try {
        const back = docToBlocks(editor.getJSON());
        expect(back).toEqual(p.content.blocks);
        expect(meaning(back)).toEqual(meaning(p.content.blocks));
        expect(withBlocks(p.content, back)).toEqual({
          ...p.content,
          blocks: back,
        });
      } finally {
        editor.destroy();
      }
    }
  );
  it.each(
    fixture.paragraphs
      .filter((p) =>
        p.content.blocks.some((b) =>
          ["text", "heading", "reference"].includes(b.type)
        )
      )
      .map((p) => [p.id, p])
  )("changes one word without losing markup in %s", (_id, p) => {
    const editor = new Editor({
      extensions: chapterExtensions(),
      content: blocksToDoc(p.content.blocks),
    });
    try {
      let target;
      editor.state.doc.descendants((node, pos) => {
        if (!target && node.isText && /[A-Za-z]{3,}/.test(node.text)) {
          const m = node.text.match(/[A-Za-z]{3,}/);
          target = { from: pos + m.index, word: m[0] };
        }
      });
      expect(target).toBeDefined();
      editor.view.dispatch(
        editor.state.tr.insertText(
          "Editedword",
          target.from,
          target.from + target.word.length
        )
      );
      const back = docToBlocks(editor.getJSON());
      const expected = structuredClone(p.content.blocks);
      // The selected word is the first plain word in the first prose block.
      const b = expected.find((b) =>
        ["text", "heading", "reference"].includes(b.type)
      );
      const root = document.createElement("div");
      root.innerHTML = b.content;
      let changed = false;
      const replace = (node) => {
        if (
          !changed &&
          node.nodeType === 3 &&
          node.data.includes(target.word)
        ) {
          node.data = node.data.replace(target.word, "Editedword");
          changed = true;
        } else node.childNodes.forEach(replace);
      };
      replace(root);
      expect(changed).toBe(true);
      b.content = root.innerHTML;
      expect(meaning(back)).toEqual(meaning(expected));
    } finally {
      editor.destroy();
    }
  });
});

describe.each(["reader", "dashboard"])(
  "%s real Retina save boundary",
  (surface) => {
    it("no-edit save writes nothing, a one-word save changes one row, Undo restores it", async () => {
      const t = table();
      authedRequest.mockImplementation(t.rest);
      const ed = useChapterEditor("the-retina");
      await ed.load();
      for (const p of fixture.paragraphs) {
        const blocks = docToBlocks(blocksToDoc(p.content.blocks));
        if (surface === "dashboard") await ed.saveBlocks(p.id, blocks);
        else
          await saveInlineEdit(t.rest, {
            paragraphId: p.id,
            blocks,
            type: p.is_subsection_header ? "subsection-title" : "paragraph",
          });
      }
      expect(t.writes).toEqual([]);
      for (const p of fixture.paragraphs) {
        const blocks = structuredClone(p.content.blocks);
        const b = blocks.find((b) => typeof b.content === "string");
        // Media-only rows have their copy fields tested in the node-view tests.
        if (!b) continue;
        b.content += " Editedword";
        const before = structuredClone(t.rows);
        let previous;
        if (surface === "dashboard") await ed.saveBlocks(p.id, blocks);
        else
          ({ previous } = await saveInlineEdit(t.rest, {
            paragraphId: p.id,
            blocks,
            type: p.is_subsection_header ? "subsection-title" : "paragraph",
          }));
        const write = t.writes.at(-1);
        expect(write.id).toBe(p.id);
        expect(Object.keys(write.body).sort()).toEqual(
          surface === "dashboard"
            ? ["content", "content_text", "updated_at"]
            : ["content", "content_text"]
        );
        expect(write.body.content).toEqual({ ...p.content, blocks });
        expect(t.rows.filter((r) => r.id !== p.id)).toEqual(
          before.filter((r) => r.id !== p.id)
        );
        const saved = t.rows.find((r) => r.id === p.id);
        expect(saved.animation_id).toBe(p.animation_id);
        expect(saved.animation_trigger).toBe(p.animation_trigger);
        expect(saved.is_subsection_header).toBe(p.is_subsection_header);
        if (surface === "dashboard") await ed.undo();
        else await undoInlineEdit(t.rest, p.id, previous);
        expect(t.rows.find((r) => r.id === p.id).content).toEqual(p.content);
        expect(t.rows.find((r) => r.id === p.id).content_text).toEqual(
          p.content_text
        );
      }
      expect(
        t.rest.mock.calls.some(([path]) => path.startsWith("content_versions"))
      ).toBe(false);
    });
  }
);

it("keeps explore metadata, widget options and a quote through a small edit", () => {
  const content = {
    explore: {
      title: "Eye",
      prompt: "Explore the eye",
      legend: "Legend",
      image: { src: "eye", alt: "Eye" },
    },
    animationFlags: { hold: "next", room: 1 },
    blocks: [
      { type: "blockquote", content: "Rods <em>and</em> cones<sup>2</sup>" },
      {
        type: "widget",
        widgetId: "x",
        railPart: true,
        kicker: "Explore",
        future: { a: 1 },
      },
    ],
  };
  const editor = new Editor({
    extensions: chapterExtensions(),
    content: blocksToDoc(content.blocks),
  });
  try {
    editor.view.dispatch(editor.state.tr.insertText("Cells", 2, 6));
    const back = withBlocks(content, docToBlocks(editor.getJSON()));
    expect(back.explore).toEqual(content.explore);
    expect(back.animationFlags).toEqual(content.animationFlags);
    expect(back.blocks[1]).toEqual(content.blocks[1]);
    expect(back.blocks[0].content).toBe("Cells <em>and</em> cones<sup>2</sup>");
  } finally {
    editor.destroy();
  }
});

it("refuses unsupported markup and empty animation anchors instead of dropping it", () => {
  for (const content of [
    "Rods <sub>2</sub>",
    'Rods<span id="accommodation" class="animationMarker"></span>',
    '<span data-unknown="x">Rods</span>',
  ]) {
    expect(chapterLockReason([{ type: "text", content }])).toMatch(
      /Editing is disabled/
    );
  }
  expect(
    chapterLockReason([
      {
        type: "text",
        content:
          'Rods <a href="https://example.org" title="Source">source</a><sup data-sup="2">2</sup>',
      },
    ])
  ).toBeNull();
});
