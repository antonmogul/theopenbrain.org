import { afterEach, expect, it, vi } from "vitest";
import { mount } from "@vue/test-utils";
import FigureSettings from "../FigureSettings.vue";
import fixture from "@/editor/__tests__/fixtures/retina.editor.json";
vi.mock("@/services/api/client", async (importOriginal) => ({
  ...(await importOriginal()),
  authedRequest: vi.fn(),
  apiRequest: vi.fn(async () => []),
}));
import { authedRequest } from "@/services/api/client";
import { useChapterEditor } from "@/composables/useChapterEditor";

let wrapper;
afterEach(() => wrapper?.unmount());
it.each(
  fixture.animations
    .filter((a) => a.media_type === "image")
    .map((a) => [a.title, a])
)(
  "keeps every frame option when editing the %s legend",
  async (_title, figure) => {
    let current = structuredClone(figure);
    const writes = [];
    authedRequest.mockImplementation(async (path, init = {}) => {
      if (path.startsWith("modules?")) return [fixture.module];
      if (path.startsWith("sections?")) return fixture.sections;
      if (path.startsWith("paragraphs?")) return fixture.paragraphs;
      if (init.method === "PATCH") {
        const body = JSON.parse(init.body);
        writes.push(body);
        current = { ...current, ...body };
        return [structuredClone(current)];
      }
      if (path.startsWith("animations?")) return [structuredClone(current)];
      throw new Error(`Unexpected request ${path}`);
    });
    const ed = useChapterEditor("the-retina");
    await ed.load();
    wrapper = mount(FigureSettings, {
      props: { open: true, figure },
      global: {
        stubs: {
          BaseModal: { template: "<div><slot /></div>" },
          MediaPicker: true,
        },
      },
    });
    const caption = wrapper.get("#fs-caption");
    await caption.setValue(`${figure.config.caption || ""} Editedword`);
    await wrapper.get("form").trigger("submit");
    const value = wrapper.emitted("save")[0][0];
    const expectedFrames = figure.config.images || [
      { src: figure.image_file_url },
    ];
    expect(value.images[0]).toMatchObject(expectedFrames[0]);
    await ed.setFigureFrames(figure.id, value);
    expect(current.config).toEqual({
      ...figure.config,
      caption: value.caption,
      images: expectedFrames,
    });
    expect(writes).toHaveLength(1);
    await ed.undo();
    expect(current.config).toEqual(figure.config);
  }
);
