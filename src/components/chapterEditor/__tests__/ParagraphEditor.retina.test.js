import { afterEach, describe, expect, it } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { EditorContent } from "@tiptap/vue-3";
import ParagraphEditor from "../ParagraphEditor.vue";
import fixture from "@/editor/__tests__/fixtures/retina.editor.json";

let wrapper;
afterEach(() => wrapper?.unmount());

describe("the actual Retina paragraph editor", () => {
  it.each(fixture.paragraphs.map((p) => [p.id, p]))(
    "opens %s and emits an exact no-edit round trip",
    async (_id, p) => {
      wrapper = mount(ParagraphEditor, { props: { blocks: p.content.blocks } });
      await flushPromises();
      expect(wrapper.find('[role="alert"]').exists()).toBe(false);
      expect(wrapper.find(".tiptap").attributes("contenteditable")).toBe(
        "true"
      );
      wrapper.vm.save();
      expect(wrapper.emitted("save")[0][0]).toEqual(p.content.blocks);
    }
  );

  const cardRows = fixture.paragraphs.filter((p) =>
    p.content.blocks.some((b) =>
      [
        "image",
        "widget",
        "break_section",
        "break_video",
        "further_reading",
      ].includes(b.type)
    )
  );
  it.each(cardRows.map((p) => [p.id, p]))(
    "can edit card copy without changing media or other blocks in %s",
    async (_id, p) => {
      wrapper = mount(ParagraphEditor, { props: { blocks: p.content.blocks } });
      await flushPromises();
      const fields = wrapper.findAll("textarea");
      expect(fields.length).toBeGreaterThan(0);
      for (const field of fields) {
        const old = field.element.value;
        await field.setValue(`${old} Editedword`);
        wrapper.vm.save();
        const back = wrapper.emitted("save").at(-1)[0];
        const changes = [];
        const compare = (a, b) => {
          if (a && b && typeof a === "object" && typeof b === "object") {
            expect(Object.keys(b).sort()).toEqual(Object.keys(a).sort());
            for (const key of Object.keys(a)) compare(a[key], b[key]);
          } else if (a !== b) changes.push([a, b]);
        };
        compare(p.content.blocks, back);
        expect(changes).toEqual([[old, `${old} Editedword`]]);
        await field.setValue(old);
      }
    }
  );

  it("makes reference text editable and keeps its number", async () => {
    const p = fixture.paragraphs.find(
      (p) => p.content.blocks[0]?.type === "reference"
    );
    wrapper = mount(ParagraphEditor, { props: { blocks: p.content.blocks } });
    await flushPromises();
    const ed = wrapper.findComponent(EditorContent).props("editor");
    ed.view.dispatch(ed.state.tr.insertText("Editedword ", 1));
    wrapper.vm.save();
    const [back] = wrapper.emitted("save")[0][0];
    expect(back.number).toBe(p.content.blocks[0].number);
    expect(back.content).toContain("Editedword ");
  });

  it("shows a clear refusal and emits no save for unsupported formatting", async () => {
    wrapper = mount(ParagraphEditor, {
      props: { blocks: [{ type: "text", content: "Rods <sub>2</sub>" }] },
    });
    await flushPromises();
    expect(wrapper.get('[role="alert"]').text()).toContain(
      "Editing is disabled"
    );
    expect(wrapper.find(".tiptap").exists()).toBe(false);
    wrapper.vm.save();
    expect(wrapper.emitted("save")).toBeUndefined();
  });

  it("refuses to flatten a numbered reference into a heading", async () => {
    wrapper = mount(ParagraphEditor, {
      props: {
        blocks: [{ type: "reference", number: 4, content: "Source text" }],
      },
    });
    await flushPromises();
    const ed = wrapper.findComponent(EditorContent).props("editor");
    ed.commands.setTextSelection(1);
    ed.commands.toggleHeading({ level: 3 });
    wrapper.vm.save();
    await flushPromises();
    expect(wrapper.emitted("save")).toBeUndefined();
    expect(wrapper.get('[role="alert"]').text()).toContain(
      "Reference numbers and entry structure"
    );
  });
});
