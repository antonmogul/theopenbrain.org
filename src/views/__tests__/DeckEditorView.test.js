/*
 * The deck editor page (OPENBRAIN-129): it loads a deck into the rail,
 * preview and form; Publish is off while the deck has errors and asks
 * before publishing; a lost save race opens the conflict dialog; undo is
 * bound on the editor root and leaves text fields alone; below 1024px there
 * is only Present draft and Share. Requests go to the in-memory decks API
 * the stories use (src/stories/deckFixtures.js).
 */
import {
  describe,
  it,
  expect,
  vi,
  beforeAll,
  beforeEach,
  afterEach,
} from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { RouterView, createMemoryHistory, createRouter } from "vue-router";

vi.mock("@/services/api/client", () => ({
  apiRequest: vi.fn(),
  authedRequest: vi.fn(),
  isApiConfigured: () => true,
}));
// Who is signed in: null leaves the role unknown (the editor then behaves as
// it does for a creator); "professor" is OPENBRAIN-65's second editor.
const authRole = vi.hoisted(() => ({ value: null }));
vi.mock("@/composables/useAuth", () => ({
  useAuth: () => ({ userRole: authRole }),
}));
vi.mock("@/services/api/storage", async (original) => ({
  ...(await original()),
  uploadDeckImage: vi.fn(),
}));

const pptx = vi.hoisted(() => ({
  load: vi.fn(),
  slideCount: 2,
  slideSize: { cx: 1600, cy: 900 },
  renderSlide(i, canvas) {
    canvas.toBlob = (cb) => cb(new Blob(["page"], { type: "image/webp" }));
  },
  getSlideNotes: (i) => `Speaker ${i + 1}`,
  destroy: vi.fn(),
}));
vi.mock("pptx-browser", () => ({
  default: class {
    constructor() {
      return pptx;
    }
  },
}));

import { apiRequest, authedRequest } from "@/services/api/client";
import { h, nextTick } from "vue";
import DeckEditorView from "../DeckEditorView.vue";
import AddSlideDialog from "@/components/deck/editor/AddSlideDialog.vue";
import DeckProblems from "@/components/deck/editor/DeckProblems.vue";
import DeckShareDialog from "@/components/deck/editor/DeckShareDialog.vue";
import AddFromChapterDialog from "@/components/deck/editor/AddFromChapterDialog.vue";
import DeckLecturesDialog from "@/components/deck/editor/DeckLecturesDialog.vue";
import { uploadDeckImage } from "@/services/api/storage";
import { GALLERY } from "@/data/decks/index.js";
import { BROKEN_DECK, DECK_ROWS, decksApi } from "@/stories/deckFixtures.js";
import { notice, dismissNotice } from "@/composables/useNotice.js";

// The editor reports through the app's notice (NoticeHost draws it, in
// App.vue). Pressing its action is what the host does: close, then run.
async function pressNoticeAction() {
  const action = notice.value?.action;
  dismissNotice();
  await action?.run();
}

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    disconnect() {}
  };
});

// The Storybook mock's lookup: the first fixture key the endpoint contains.
function serve(api) {
  const handle = async (endpoint, options = {}) => {
    const key = Object.keys(api).find(
      (k) => endpoint === k || endpoint.includes(k)
    );
    if (!key)
      return options.method && options.method !== "GET"
        ? { success: true }
        : [];
    const value = api[key];
    return structuredClone(
      await (typeof value === "function" ? value(endpoint, options) : value)
    );
  };
  authedRequest.mockImplementation(handle);
  apiRequest.mockImplementation(handle);
}

let wide = true;
let wrapper;
async function mountEditor(slug = "funding") {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:pathMatch(.*)*", component: { template: "<div />" } }],
  });
  await router.push(`/dashboard/decks/${slug}`);
  wrapper = mount(DeckEditorView, {
    props: { slug },
    global: { plugins: [router], stubs: { teleport: true } },
    attachTo: document.body,
  });
  await flushPromises();
  return wrapper;
}
const button = (text) =>
  wrapper.findAll("button").find((b) => b.text().trim() === text);
const calls = (method) =>
  authedRequest.mock.calls.filter(([, o]) => (o?.method || "GET") === method);

beforeEach(() => {
  vi.clearAllMocks();
  dismissNotice();
  authRole.value = null;
  wide = true;
  window.matchMedia = vi.fn(() => ({
    matches: wide,
    addEventListener() {},
    removeEventListener() {},
  }));
});
afterEach(() => {
  wrapper?.unmount();
  wrapper = null;
});

describe("DeckEditorView", () => {
  it("loads the deck into the rail, the preview and the form", async () => {
    serve(decksApi());
    await mountEditor();
    expect(authedRequest).toHaveBeenCalledWith(
      "decks?slug=eq.funding&select=*"
    );
    expect(wrapper.find('input[aria-label="Deck title"]').element.value).toBe(
      "The Open Brain — Funding deck"
    );
    expect(wrapper.findAll(".deck-rail__slide")).toHaveLength(9);
    expect(
      wrapper.find('[role="img"][aria-label^="Preview of slide 1"]').exists()
    ).toBe(true);
    expect(wrapper.text()).toContain("Slide 1 of 9");
    expect(wrapper.find(".de-save-state").text()).toMatch(/^Saved/);
    // Published with changes since: Publish changes is on.
    const publish = button("Publish changes");
    expect(publish.attributes("disabled")).toBeUndefined();
  });

  it("keeps Publish off while the deck has errors, and says why", async () => {
    serve(
      decksApi({
        decks: [{ ...DECK_ROWS[0], slides: BROKEN_DECK }],
      })
    );
    await mountEditor();
    const publish = button("Publish changes");
    expect(publish.attributes("disabled")).toBeDefined();
    // The reason is on a wrapper: a disabled button takes no hover, so a
    // title on it never shows.
    const wrap = wrapper.find(".de-publish");
    expect(wrap.element.contains(publish.element)).toBe(true);
    expect(wrap.attributes("title")).toMatch(
      /^Fix \d+ problems? to publish\.$/
    );
    expect(wrapper.find("#de-publish-why").text()).toBe(
      wrap.attributes("title")
    );
    expect(wrapper.find(".de-problems").text()).toMatch(
      /Problems: \d+ errors?/
    );
  });

  it("asks, then publishes the saved version", async () => {
    serve(decksApi());
    await mountEditor();
    await button("Publish changes").trigger("click");
    await flushPromises();
    expect(wrapper.text()).toContain("Publish 9 slides?");
    // /deck as an address of the site the editor is on.
    expect(wrapper.text()).toContain(`and ${location.host}/deck`);
    await wrapper
      .findAll(".modal-footer button")
      .find((b) => b.text() === "Publish changes")
      .trigger("click");
    await flushPromises();
    const [, options] = calls("POST").find(([e]) => e === "rpc/publish_deck");
    expect(JSON.parse(options.body)).toEqual({
      p_id: DECK_ROWS[0].id,
      p_version: 5,
    });
    expect(notice.value.message).toContain("Published.");
    // Nothing new since: the button goes off.
    expect(button("Publish changes").attributes("disabled")).toBeDefined();
  });

  it("undoes on the editor root, but leaves a text field's own undo alone", async () => {
    serve(decksApi());
    await mountEditor();
    const input = wrapper.find('input[aria-label="Deck title"]');
    await input.setValue("Pitch for the Foundation");
    expect(wrapper.find(".de-save-state").text()).toBe("Saving…");

    await input.trigger("keydown", { key: "z", ctrlKey: true });
    expect(input.element.value).toBe("Pitch for the Foundation");

    await wrapper.find(".de").trigger("keydown", { key: "z", ctrlKey: true });
    expect(input.element.value).toBe("The Open Brain — Funding deck");
    await wrapper
      .find(".de")
      .trigger("keydown", { key: "z", ctrlKey: true, shiftKey: true });
    expect(input.element.value).toBe("Pitch for the Foundation");
  });

  it("saves with Ctrl+S and opens the conflict dialog when another tab won", async () => {
    serve(decksApi({ conflict: true }));
    await mountEditor();
    await wrapper
      .find('input[aria-label="Deck title"]')
      .setValue("Edited here");
    await wrapper.find(".de").trigger("keydown", { key: "s", ctrlKey: true });
    await flushPromises();

    const [patchUrl] = calls("PATCH")[0];
    expect(patchUrl).toContain("version=eq.5");
    expect(wrapper.text()).toContain(
      "This deck changed in another tab or by another creator at"
    );

    await button("Keep mine").trigger("click");
    await flushPromises();
    expect(calls("PATCH").at(-1)[0]).toContain("version=eq.6");
    expect(wrapper.find(".de-save-state").text()).toMatch(/^Saved/);
  });

  it("saves, then opens the draft presenter on the selected slide", async () => {
    serve(decksApi());
    await mountEditor();
    const tab = { opener: {}, location: { href: "" } };
    const open = vi.spyOn(window, "open").mockReturnValue(tab);
    await wrapper.findAll(".deck-rail__slide")[2].trigger("click");
    await button("Present draft").trigger("click");
    await flushPromises();
    expect(open).toHaveBeenCalledWith("about:blank", "_blank");
    expect(tab.opener).toBeNull();
    expect(tab.location.href).toBe("/dashboard/decks/funding/present#3");
    open.mockRestore();
  });

  it("adds a picked slide after the selected one and focuses its title", async () => {
    serve(decksApi());
    await mountEditor();
    await wrapper.findAll(".deck-rail__slide")[1].trigger("click");
    await wrapper.find(".deck-rail__add").trigger("click");
    const dialog = wrapper.findComponent(AddSlideDialog);
    expect(dialog.props("open")).toBe(true);
    const blankText = GALLERY[0].entries.find((e) => e.layout === "text");
    dialog.vm.$emit("pick", blankText);
    await flushPromises();
    const rail = wrapper.findAll(".deck-rail__slide");
    expect(rail).toHaveLength(10);
    const added = rail[2];
    expect(added.attributes("aria-current")).toBe("true");
    const id = added.attributes("data-slide-id");
    expect(id).toMatch(/^s-[0-9a-f]{8}$/);
    expect(document.activeElement?.id).toBe(`deck-field-${id}-props-title`);
  });

  it("saves before the route is left", async () => {
    serve(decksApi());
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        {
          path: "/dashboard/decks/:slug",
          component: DeckEditorView,
          props: true,
        },
        { path: "/:pathMatch(.*)*", component: { template: "<p>away</p>" } },
      ],
    });
    await router.push("/dashboard/decks/funding");
    wrapper = mount(
      { render: () => h(RouterView) },
      {
        global: { plugins: [router], stubs: { teleport: true } },
        attachTo: document.body,
      }
    );
    await flushPromises();
    await wrapper
      .find('input[aria-label="Deck title"]')
      .setValue("Saved on the way out");
    expect(calls("PATCH")).toHaveLength(0);
    await router.push("/dashboard?section=decks");
    await flushPromises();
    expect(router.currentRoute.value.fullPath).toBe("/dashboard?section=decks");
    const [url, options] = calls("PATCH")[0];
    expect(url).toContain("version=eq.5");
    expect(JSON.parse(options.body).title).toBe("Saved on the way out");
  });

  it("focuses the conflict's text, not an answer, so typing can't pick one", async () => {
    serve(decksApi({ conflict: true }));
    await mountEditor();
    const input = wrapper.find('input[aria-label="Deck title"]');
    input.element.focus();
    await input.setValue("Edited here");
    await wrapper.find(".de").trigger("keydown", { key: "s", ctrlKey: true });
    await flushPromises();
    await nextTick();
    const text = wrapper.find(".de-dialog-text");
    expect(document.activeElement).toBe(text.element);
    expect(document.activeElement.tagName).not.toBe("BUTTON");

    // Load theirs drops the edit, with Undo to bring it back.
    await button("Load theirs").trigger("click");
    await flushPromises();
    expect(input.element.value).toBe("The Open Brain — Funding deck");
    expect(notice.value.message).toContain("Loaded the latest version.");
    await pressNoticeAction();
    await flushPromises();
    expect(input.element.value).toBe("Edited here");
  });

  it("offers Undo only for the change its message is about", async () => {
    serve(decksApi());
    await mountEditor();
    // Every eyebrow already matches: nothing renumbered, nothing to undo.
    await wrapper.find(".de-morebtn").trigger("click");
    await button("Renumber eyebrows").trigger("click");
    await flushPromises();
    expect(notice.value.message).toContain(
      "Eyebrows already match their slides."
    );
    expect(notice.value.action).toBe(null);

    // A deletion's Undo goes once the deck changes again.
    await wrapper
      .findAll(".deck-rail__slide")[1]
      .trigger("keydown", { key: "Delete" });
    await flushPromises();
    expect(notice.value.action.label).toBe("Undo");
    await wrapper
      .find('input[aria-label="Deck title"]')
      .setValue("Typed after the delete");
    await flushPromises();
    expect(notice.value).toBe(null);
    expect(wrapper.findAll(".deck-rail__slide")).toHaveLength(8);
  });

  it("opens a closed list card or Advanced to reach a problem's field", async () => {
    serve(decksApi());
    await mountEditor();
    await wrapper.findAll(".deck-rail__slide")[1].trigger("click");
    await flushPromises();
    const toggles = () => wrapper.findAll(".deck-list__toggle");
    await toggles()[2].trigger("click");
    expect(toggles()[2].attributes("aria-expanded")).toBe("false");

    const problems = wrapper.findComponent(DeckProblems);
    problems.vm.$emit("jump", {
      slideId: "team",
      path: "props.people.2.name",
    });
    await flushPromises();
    expect(toggles()[2].attributes("aria-expanded")).toBe("true");
    expect(document.activeElement?.id).toBe(
      "deck-field-team-props-people-2-name"
    );

    const advanced = wrapper.find("details.deck-slide-form__advanced");
    expect(advanced.element.hasAttribute("open")).toBe(false);
    problems.vm.$emit("jump", { slideId: "team", path: "id" });
    await flushPromises();
    expect(advanced.element.hasAttribute("open")).toBe(true);
    expect(document.activeElement?.id).toBe("deck-field-team-id");
  });

  it("merges only what a share action changes, never the version", async () => {
    const api = decksApi();
    const table = api["decks?"];
    // The rotate's row comes back with a version from whenever it ran.
    api["decks?"] = async (endpoint, options = {}) => {
      const out = await table(endpoint, options);
      const body = options.body ? JSON.parse(options.body) : {};
      return "share_token" in body
        ? out.map((r) => ({ ...r, version: 99 }))
        : out;
    };
    serve(api);
    await mountEditor();
    wrapper.findComponent(DeckShareDialog).vm.$emit("rotate");
    await flushPromises();
    await wrapper
      .find('input[aria-label="Deck title"]')
      .setValue("After the new link");
    await wrapper.find(".de").trigger("keydown", { key: "s", ctrlKey: true });
    await flushPromises();
    expect(calls("PATCH").at(-1)[0]).toContain("version=eq.5");
    expect(wrapper.find(".de-save-state").text()).toMatch(/^Saved/);
  });

  it("switches /deck off for this deck only", async () => {
    serve(decksApi());
    await mountEditor();
    wrapper.findComponent(DeckShareDialog).vm.$emit("pin", false);
    await flushPromises();
    expect(
      authedRequest.mock.calls.some(([e]) => e === "rpc/set_pinned_deck")
    ).toBe(false);
    const [url, options] = calls("PATCH").at(-1);
    expect(url).toMatch(new RegExp(`^decks\\?id=eq\\.${DECK_ROWS[0].id}&`));
    expect(JSON.parse(options.body)).toEqual({ pinned: false });
    expect(wrapper.findComponent(DeckShareDialog).props("deck").pinned).toBe(
      false
    );
  });

  it("takes its notice with it when the editor is left", async () => {
    serve(decksApi());
    await mountEditor();
    await wrapper.find(".de-morebtn").trigger("click");
    await button("Renumber eyebrows").trigger("click");
    await flushPromises();
    expect(notice.value).not.toBe(null);
    wrapper.unmount();
    wrapper = null;
    expect(notice.value).toBe(null);
  });

  it("says when the share dialog couldn't copy the link", async () => {
    serve(decksApi());
    await mountEditor();
    wrapper
      .findComponent(DeckShareDialog)
      .vm.$emit("copy-failed", "https://x/deck/s/1");
    await flushPromises();
    expect(notice.value.error).toBe(true);
    expect(notice.value.message).toContain(
      "The clipboard isn't available here"
    );
  });

  it("draws Problems and More as the shared outline Button", async () => {
    serve(decksApi());
    await mountEditor();
    for (const sel of [".de-problems", ".de-morebtn"])
      expect(wrapper.find(sel).classes()).toEqual(
        expect.arrayContaining(["btn", "v-outline", "s-sm"])
      );
  });

  it("names a deck that doesn't exist", async () => {
    serve(decksApi({ decks: [] }));
    await mountEditor("nope");
    expect(wrapper.text()).toContain("No deck called “nope”");
    expect(wrapper.find(".deck-rail").exists()).toBe(false);
  });

  it("asks for the migration when the table is missing", async () => {
    authedRequest.mockRejectedValue(
      Object.assign(new Error("API Error 404"), {
        status: 404,
        response: '{"code":"PGRST205"}',
      })
    );
    await mountEditor();
    expect(wrapper.text()).toContain("Decks need a database update");
    expect(wrapper.text()).toContain("supabase db push");
  });

  it("adds slides made from a chapter after the selected slide, and says where each came from", async () => {
    serve(decksApi());
    await mountEditor();
    expect(wrapper.find('[data-testid="de-source"]').exists()).toBe(false);
    await wrapper.find('[data-testid="de-from-chapter"]').trigger("click");
    const dialog = wrapper.findComponent(AddFromChapterDialog);
    expect(dialog.props("open")).toBe(true);
    const source = {
      moduleSlug: "the-retina",
      sectionSlug: "photoreceptors",
      paragraphId: "a1000000-0000-4000-8000-000000000002",
      moduleTitle: "The Retina",
      sectionTitle: "Photoreceptors",
    };
    dialog.vm.$emit("add", [
      {
        id: "c-1",
        label: "Rods",
        layout: "section",
        props: { title: "Rods" },
        source,
      },
      {
        id: "c-2",
        label: "Cones",
        layout: "section",
        props: { title: "Cones" },
        source,
      },
    ]);
    await flushPromises();
    expect(wrapper.findAll(".deck-rail__slide")).toHaveLength(11);
    expect(notice.value.message).toContain("2 slides added from the chapter.");
    // The first new slide is selected, and the form names its source.
    expect(wrapper.find('[data-testid="de-source"]').text()).toContain(
      "The Retina · Photoreceptors"
    );
  });

  it("opens a deck's lectures from More, with the latest edits saved first", async () => {
    serve(decksApi());
    await mountEditor();
    expect(wrapper.findComponent(DeckLecturesDialog).props("open")).toBe(false);
    await wrapper
      .find('button[aria-label="More deck actions"]')
      .trigger("click");
    await wrapper.find('[data-testid="de-lectures"]').trigger("click");
    await flushPromises();
    const dialog = wrapper.findComponent(DeckLecturesDialog);
    expect(dialog.props("open")).toBe(true);
    expect(dialog.props("deck")).toMatchObject({ slug: "funding" });
    expect(authedRequest).toHaveBeenCalledWith(
      expect.stringMatching(/^lecture_sessions\?deck_id=eq\./)
    );
  });

  it("turns uploaded pictures into slides that show them whole", async () => {
    uploadDeckImage.mockImplementation(async (file) => {
      if (file.name === "bad.png") throw new Error("That file is too large.");
      return { src: `https://cdn.test/${file.name}`, path: file.name };
    });
    serve(decksApi());
    await mountEditor();
    const rail = wrapper.findComponent({ name: "DeckSlideRail" });
    rail.vm.$emit("upload", [
      new File(["x"], "week-3_recap.png", { type: "image/png" }),
      new File(["x"], "bad.png", { type: "image/png" }),
    ]);
    await flushPromises();
    expect(uploadDeckImage).toHaveBeenCalledTimes(2);
    expect(uploadDeckImage.mock.calls[0][1]).toEqual({
      deckId: DECK_ROWS[0].id,
    });
    expect(wrapper.findAll(".deck-rail__slide")).toHaveLength(10);
    expect(notice.value.error).toBe(true);
    expect(notice.value.message).toContain("1 slide added.");
    expect(notice.value.message).toContain("bad.png: That file is too large.");
    expect(wrapper.text()).toContain("week 3 recap");
  });

  it("inserts a PowerPoint in order with notes as one undo step", async () => {
    serve(decksApi());
    await mountEditor();
    const slides = () => wrapper.findAll(".deck-rail__slide");
    await slides()[1].trigger("click");
    uploadDeckImage.mockImplementation(async (file) => ({
      src: `https://test.supabase.co/${file.name}`,
    }));
    wrapper
      .findComponent({ name: "DeckSlideRail" })
      .vm.$emit("upload", [new File(["x"], "Talk.PPTX")]);
    await vi.waitFor(() => expect(slides()).toHaveLength(11));
    expect(slides()[2].text()).toContain("Talk 1");
    expect(slides()[3].text()).toContain("Talk 2");
    expect(wrapper.get('textarea[id$="-notes"]').element.value).toBe(
      "Speaker 1"
    );
    expect(pptx.destroy).toHaveBeenCalled();
    await pressNoticeAction();
    expect(slides()).toHaveLength(9);
  });

  it("keeps a failed document out of the deck and continues with the next file", async () => {
    serve(decksApi());
    await mountEditor();
    uploadDeckImage.mockImplementation(async (file) => {
      if (file.name === "Talk 2.webp") throw new Error("Upload interrupted");
      return { src: `https://test.supabase.co/${file.name}` };
    });
    wrapper
      .findComponent({ name: "DeckSlideRail" })
      .vm.$emit("upload", [
        new File(["x"], "Talk.pptx"),
        new File(["y"], "Recap.png", { type: "image/png" }),
      ]);
    await vi.waitFor(() =>
      expect(notice.value?.message).toContain("Talk.pptx: Upload interrupted")
    );
    expect(wrapper.findAll(".deck-rail__slide")).toHaveLength(10);
    expect(wrapper.text()).toContain("Recap");
    expect(wrapper.text()).not.toContain("Talk 1");
  });

  it("rejects oversized presentations before the first upload", async () => {
    serve(decksApi());
    await mountEditor();
    pptx.slideCount = 92;
    try {
      wrapper
        .findComponent({ name: "DeckSlideRail" })
        .vm.$emit("upload", [new File(["x"], "Full.pptx")]);
      await vi.waitFor(() =>
        expect(notice.value?.message).toContain("Space left: 91")
      );
      expect(uploadDeckImage).not.toHaveBeenCalled();
    } finally {
      pptx.slideCount = 2;
    }
  });

  // ── OPENBRAIN-65: a deck that has been taught ───────────────────────────
  it("opens a taught deck read-only, with the date and a way to change it", async () => {
    serve(decksApi({ taughtOn: "2026-12-03" }));
    await mountEditor();
    const banner = wrapper.find('[data-testid="de-locked"]');
    expect(banner.exists()).toBe(true);
    expect(banner.text()).toContain(
      "Taught on 3 Dec 2026. Duplicate to make changes."
    );
    // Nothing on the page edits: the title, the form, the rail.
    expect(
      wrapper.find('input[aria-label="Deck title"]').attributes("readonly")
    ).toBeDefined();
    expect(
      wrapper.find("fieldset.de-fieldset").attributes("disabled")
    ).toBeDefined();
    expect(wrapper.find(".de-save-state").text()).toBe("Read-only");
    expect(button("Undo")).toBeUndefined();
    expect(button("Add slide")).toBeUndefined();
    expect(wrapper.find('[data-testid="de-from-chapter"]').exists()).toBe(
      false
    );
    expect(wrapper.find('[data-testid="de-upload-slides"]').exists()).toBe(
      false
    );
    expect(wrapper.find(".deck-rail__more").exists()).toBe(false);
    expect(wrapper.find(".de-publish").exists()).toBe(false);
    // The slides can still be looked through, presented and shared, and the
    // deck still takes lectures.
    expect(wrapper.findAll(".deck-rail__slide")).toHaveLength(9);
    await wrapper.findAll(".deck-rail__slide")[2].trigger("click");
    expect(wrapper.text()).toContain("Slide 3 of 9");
    expect(button("Present draft")).toBeDefined();
    expect(button("Share")).toBeDefined();
    await wrapper
      .find('button[aria-label="More deck actions"]')
      .trigger("click");
    expect(wrapper.find('[data-testid="de-lectures"]').exists()).toBe(true);
    expect(wrapper.text()).not.toContain("Renumber eyebrows");
    expect(wrapper.text()).not.toContain("Discard unpublished changes");
    await wrapper.find('[data-testid="de-lectures"]').trigger("click");
    await flushPromises();
    expect(wrapper.findComponent(DeckLecturesDialog).props("lockedOn")).toBe(
      "2026-12-03"
    );
    expect(calls("PATCH")).toHaveLength(0);
  });

  it("duplicates a taught deck and opens the copy", async () => {
    serve(decksApi({ taughtOn: "2026-12-03" }));
    await mountEditor();
    const push = vi.spyOn(wrapper.vm.$router, "push");
    await wrapper.find('[data-testid="de-duplicate-locked"]').trigger("click");
    await flushPromises();
    const [, options] = calls("POST").find(([e]) => e.startsWith("decks?"));
    expect(JSON.parse(options.body)).toMatchObject({
      slug: "funding-copy",
      title: "Copy of The Open Brain — Funding deck",
      status: "draft",
    });
    expect(push).toHaveBeenCalledWith("/dashboard/decks/funding-copy");
    expect(notice.value.message).toContain("duplicated");
  });

  it("locks when a lecture dated today is made from the Lectures dialog", async () => {
    const api = decksApi();
    let taught = null;
    api["rpc/deck_taught_on"] = () => taught;
    serve(api);
    await mountEditor();
    expect(wrapper.find('[data-testid="de-locked"]').exists()).toBe(false);
    await wrapper
      .find('button[aria-label="More deck actions"]')
      .trigger("click");
    await wrapper.find('[data-testid="de-lectures"]').trigger("click");
    await flushPromises();
    taught = "2026-12-03";
    wrapper.findComponent(DeckLecturesDialog).vm.$emit("close");
    await flushPromises();
    expect(wrapper.find('[data-testid="de-locked"]').text()).toContain(
      "Taught on 3 Dec 2026"
    );
  });

  it("stays open before the lock migration is pushed", async () => {
    const api = decksApi();
    api["rpc/deck_taught_on"] = () =>
      Promise.reject(
        Object.assign(new Error("API Error 404"), {
          status: 404,
          response: '{"code":"PGRST202"}',
        })
      );
    serve(api);
    await mountEditor();
    expect(wrapper.find('[data-testid="de-locked"]').exists()).toBe(false);
    expect(
      wrapper.find("fieldset.de-fieldset").attributes("disabled")
    ).toBeUndefined();
    expect(button("Add slide")).toBeDefined();
  });

  it("gives a professor the editor without image uploads or /deck, and the way back to Lectures", async () => {
    authRole.value = "professor";
    serve(decksApi());
    await mountEditor();
    expect(wrapper.find(".de-back").attributes("href")).toBe(
      "/professor?section=lectures"
    );
    expect(wrapper.find(".de-back").text()).toBe("← Lectures");
    expect(wrapper.find('[data-testid="de-from-chapter"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="de-upload-slides"]').exists()).toBe(
      false
    );
    expect(wrapper.findComponent(DeckShareDialog).props("canPin")).toBe(false);
    expect(
      wrapper.findComponent({ name: "DeckSlideRail" }).props("canUpload")
    ).toBe(false);
  });

  it("offers presenting, adding from a chapter, Share and Lectures below 1024px, and no editor", async () => {
    wide = false;
    serve(decksApi());
    await mountEditor();
    expect(wrapper.text()).toContain("Open this on a laptop to edit decks");
    expect(wrapper.find(".deck-rail").exists()).toBe(false);
    expect(wrapper.find("form.deck-slide-form").exists()).toBe(false);
    expect(wrapper.findAll("button").map((b) => b.text().trim())).toEqual(
      expect.arrayContaining([
        "Present draft",
        "Add from chapter",
        "Share",
        "Lectures",
      ])
    );
    expect(button("Publish changes")).toBeUndefined();
    expect(wrapper.find('a[href="/dashboard?section=decks"]').exists()).toBe(
      true
    );
  });
});
