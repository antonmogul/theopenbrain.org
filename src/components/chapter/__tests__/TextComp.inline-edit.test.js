/* Exercise the handoff across TextComp, the nested sections and the real
 * block editor. Testing the API helper in isolation missed a destructive
 * regression where a wrapper destructured away the blocks before saving. */
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { ref } from "vue";
import { createPinia, setActivePinia } from "pinia";

vi.mock("vue-router", () => ({
  useRoute: () => ({ params: { slug: "vision" }, query: { edit: "1" } }),
}));
vi.mock("gsap", () => ({ gsap: { registerPlugin: vi.fn() } }));
vi.mock("gsap/ScrollTrigger", () => ({
  default: { create: vi.fn(() => ({ kill: vi.fn() })) },
}));
vi.mock("@/composables/useAuth", () => ({
  useAuth: () => ({
    isCreator: ref(true),
    session: ref({ access_token: "test-token" }),
  }),
}));
import { useText } from "@/stores";
import TextComp from "../TextComp.vue";
import MediaPicker from "@/components/chapterEditor/MediaPicker.vue";
import ParagraphEditor from "@/components/chapterEditor/ParagraphEditor.vue";
import { useReaderEdits } from "@/composables/useReaderEdits";
import {
  answerConfirm,
  confirmRequest,
  registerConfirmHost,
} from "@/composables/useConfirm";

let wrapper, writes, rows;
const figure = {
  id: "next",
  media_type: "image",
  animation_key: "animationEye",
  title: "Eye",
};
const para = (id) => ({
  id,
  text: "Rods<sup>1</sup>",
  blocks: [
    { type: "text", content: "Rods" },
    { type: "citation_ref", number: 1 },
  ],
});
const head = {
  id: "heading",
  title: "Vision",
  blocks: [{ type: "heading", level: 3, content: "Vision" }],
};
beforeEach(async () => {
  setActivePinia(createPinia());
  vi.stubGlobal("matchMedia", (media) => ({
    media,
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  writes = [];
  const [intro, body, sub, deep] = [
    "intro-row",
    "body-row",
    "sub-row",
    "deep-row",
  ].map(para);
  rows = new Map(
    [intro, body, sub, deep, head].map((p) => [
      p.id,
      {
        content_text: p.title || "Rods1",
        content: {
          blocks: structuredClone(p.blocks),
          animationFlags: { hold: "next" },
        },
        updated_at: "v0",
      },
    ])
  );
  rows.set("intro", { title: "Intro", updated_at: "v0" });
  rows.set("main", { title: "Main", updated_at: "v0" });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path, opts) => {
      if (String(path).includes("/animations?"))
        return { ok: true, json: async () => [figure] };
      const qs = new URLSearchParams(String(path).split("?")[1]);
      const id = qs.get("id")?.slice(3);
      const row = rows.get(id);
      if (opts.method === "PATCH") {
        for (const field of [
          "animation_id",
          "animation_trigger",
          "updated_at",
        ]) {
          if (!qs.has(field)) continue;
          const expected = row[field] == null ? "is.null" : "eq." + row[field];
          if (qs.get(field) !== expected)
            return { ok: true, json: async () => [] };
        }
        writes.push({
          id,
          version: qs.get("updated_at"),
          patch: JSON.parse(opts.body),
        });
        Object.assign(row, writes.at(-1).patch, {
          updated_at: "v" + writes.length,
        });
      }
      return {
        ok: true,
        json: async () => (row ? [structuredClone(row)] : []),
      };
    })
  );
  useText().updateText("*", {
    intro: [
      {
        id: "intro",
        title: "Intro",
        sectionTitle: "Intro",
        paragraphs: [intro],
      },
    ],
    sections: [
      {
        id: "main",
        title: "Main",
        paragraphs: [
          body,
          {
            subSection: [
              { ...head, paragraphs: [sub, { subSubSection: [deep] }] },
            ],
          },
        ],
      },
    ],
  });
  wrapper = mount(
    {
      components: { TextComp },
      setup() {
        return { edits: useReaderEdits() };
      },
      provide() {
        return { readerEdits: this.edits };
      },
      template: "<TextComp />",
    },
    {
      attachTo: document.body,
      global: {
        provide: { references: { references: ref([]) } },
        stubs: {
          Points: true,
          HoverImg: true,
          ReadingRail: true,
          IllustrationInline: true,
          MediaPicker: true,
          FurtherReading: true,
          FootNotes: true,
          InlineImages: true,
          StartEndIcon: true,
        },
      },
    }
  );
  await vi.dynamicImportSettled();
  await flushPromises();
});
afterEach(() => {
  wrapper?.unmount();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function edit(id) {
  const locator = id === "heading" ? "subsection-title-" + id : id;
  await wrapper.get("#" + locator).trigger("click");
  await flushPromises();
  const component = wrapper.getComponent(ParagraphEditor);
  const tiptap = component
    .getComponent({ name: "EditorContent" })
    .props("editor");
  tiptap.commands.setTextSelection(1);
  tiptap.view.dispatch(tiptap.state.tr.insertText("New "));
  await flushPromises();
  return component;
}

describe("reader edit mode through to the stored paragraph", () => {
  it.each(["intro-row", "body-row", "sub-row", "deep-row", "heading"])(
    "forwards exactly one guarded blocks save for %s and undoes it",
    async (id) => {
      const before = structuredClone(rows.get(id));
      expect(wrapper.findComponent(ParagraphEditor).exists()).toBe(false);
      const comp = await edit(id);
      expect(wrapper.vm.edits.count.value).toBe(1);
      await comp.get(".pe-btn--solid").trigger("click");
      await flushPromises();
      expect(writes).toHaveLength(1);
      expect(writes[0]).toMatchObject({ id, version: "eq.v0" });
      expect(rows.get(id).content.animationFlags).toEqual(
        before.content.animationFlags
      );
      expect(rows.get(id).content.blocks[0].content).toBe(
        "New " + before.content.blocks[0].content
      );
      expect(rows.get(id).content.blocks.slice(1)).toEqual(
        before.content.blocks.slice(1)
      );
      expect(wrapper.vm.edits.count.value).toBe(0);
      const undo = wrapper
        .findAll(".edit-bar button")
        .find((btn) => btn.text() === "Undo");
      await undo.trigger("click");
      await flushPromises();
      expect(writes).toHaveLength(2);
      expect(writes[1].version).toBe("eq.v1");
      expect(rows.get(id).content).toEqual(before.content);
      expect(rows.get(id).content_text).toBe(before.content_text);
    }
  );

  it.each([
    ["intro-title-intro", "intro"],
    ["section-title-main", "main"],
  ])(
    "edits %s as plain words and guards both save and undo",
    async (locator, id) => {
      const before = rows.get(id).title;
      await wrapper.get("#" + locator).trigger("click");
      const form = wrapper.get(".section-title-form");
      const input = form.get("input");
      expect(document.activeElement).toBe(input.element);
      expect(input.element.value).toBe(before);
      await input.setValue("  ");
      expect(form.get(".save-btn").element.disabled).toBe(true);
      await input.setValue(" Cones & rods ");
      expect(wrapper.vm.edits.count.value).toBe(1);
      await form.trigger("submit");
      await flushPromises();
      expect(writes).toEqual([
        { id, version: "eq.v0", patch: { title: "Cones & rods" } },
      ]);
      expect(wrapper.get("#" + locator).text()).toBe("Cones & rods");
      expect(wrapper.vm.edits.count.value).toBe(0);
      await wrapper
        .findAll(".edit-bar button")
        .find((b) => b.text() === "Undo")
        .trigger("click");
      await flushPromises();
      expect(writes[1]).toEqual({
        id,
        version: "eq.v1",
        patch: { title: before },
      });
      expect(wrapper.get("#" + locator).text()).toBe(before);
    }
  );

  it("allows a figure change with unsaved words, confirms, and refuses a stale undo", async () => {
    const unregister = registerConfirmHost();
    try {
      const comp = await edit("body-row");
      await comp.get(".inline-figure").trigger("click");
      await flushPromises();
      const picker = wrapper.getComponent(MediaPicker);
      expect(picker.props("open")).toBe(true);
      picker.vm.$emit("pick", figure);
      await flushPromises();
      expect(confirmRequest.value.message).toContain(
        "unsaved text will stay open"
      );
      expect(writes).toEqual([]);
      answerConfirm(false);
      await flushPromises();
      expect(picker.props("open")).toBe(true);
      picker.vm.$emit("pick", figure);
      await flushPromises();
      answerConfirm(true);
      await flushPromises();
      expect(writes).toHaveLength(1);
      expect(writes[0].patch).toEqual({
        animation_id: "next",
        animation_trigger: "auto",
      });
      expect(comp.get(".tiptap").text()).toContain("New Rods");
      expect(rows.get("body-row").content.blocks[0].content).toBe("Rods");
      await comp.get(".pe-cancel").trigger("click");
      answerConfirm(true);
      await flushPromises();
      rows.get("body-row").animation_id = "changed";
      const undo = wrapper
        .findAll(".edit-bar button")
        .find((b) => b.text() === "Undo");
      await undo.trigger("click");
      await flushPromises();
      expect(writes).toHaveLength(1);
      expect(rows.get("body-row").animation_id).toBe("changed");
      expect(wrapper.get(".edit-bar-note").text()).toContain(
        "figure or your access changed"
      );
    } finally {
      unregister();
    }
  });

  it("preserves a title that someone else renamed while this edit was open", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await wrapper.get("#section-title-main").trigger("click");
    const form = wrapper.get(".section-title-form");
    await form.get("input").setValue("Mine");
    rows.get("main").title = "Changed elsewhere";
    await form.trigger("submit");
    await flushPromises();
    expect(writes).toHaveLength(0);
    expect(form.get("input").element.value).toBe("Mine");
    expect(wrapper.get(".edit-note").text()).toContain("changed elsewhere");
    expect(wrapper.vm.edits.count.value).toBe(1);
  });

  it("keeps the edit open when the stored text changes and guards Done and Cancel", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const unregister = registerConfirmHost();
    try {
      const comp = await edit("body-row");
      rows.get("body-row").content.blocks = [
        { type: "text", content: "Changed elsewhere" },
      ];
      await comp.get(".pe-btn--solid").trigger("click");
      await flushPromises();
      expect(writes).toHaveLength(0);
      expect(comp.get('[role="alert"]').text()).toContain("changed elsewhere");
      const ev = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(ev);
      expect(ev.defaultPrevented).toBe(true);
      await wrapper.get(".edit-bar-done").trigger("click");
      expect(confirmRequest.value).not.toBeNull();
      answerConfirm(false);
      await flushPromises();
      expect(comp.get(".tiptap").text()).toContain("New Rods");
      await comp.get(".pe-cancel").trigger("click");
      answerConfirm(true);
      await flushPromises();
      expect(wrapper.findComponent(ParagraphEditor).exists()).toBe(false);
      expect(wrapper.vm.edits.count.value).toBe(0);
    } finally {
      unregister();
    }
  });
});
