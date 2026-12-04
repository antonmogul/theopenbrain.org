// OPENBRAIN-74: a trending passage on the student dashboard is a link to its
// place in the book. It was a box with a click handler (no keyboard, and on
// the dashboard nothing to scroll to).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount, RouterLinkStub } from "@vue/test-utils";

vi.mock("@/services/api/client", () => ({ apiRequest: vi.fn() }));
import { apiRequest } from "@/services/api/client";
import TrendingHighlights from "../TrendingHighlights.vue";
import {
  trendingPassageChapter,
  trendingPassageRoute,
} from "@/composables/useTrendingHighlights";

const inChapter = (slug, order_index, title) => ({
  section: { module: { slug, order_index, title } },
});
const ROWS = [
  {
    id: "t1",
    paragraph_id: "05b3702a-6272-4c38-bddc-6bdaa7ed2bcd",
    selected_text: "Why were such holes made?",
    highlight_count: 3,
    last_highlighted_at: "2026-10-13T15:29:01Z",
    paragraph: inChapter(
      "foundations-of-neuroscience",
      1,
      "Foundations of Neuroscience"
    ),
  },
  {
    id: "t2",
    paragraph_id: "p-2",
    selected_text: "Rods saturate in daylight.",
    highlight_count: 1,
    last_highlighted_at: "2026-11-25T22:20:32Z",
    // The embed came back empty (a row the reader may not follow).
    paragraph: null,
  },
];

let wrapper;
beforeEach(() => {
  vi.clearAllMocks();
  apiRequest.mockResolvedValue(ROWS);
});
afterEach(() => wrapper?.unmount());

async function open() {
  wrapper = mount(TrendingHighlights, {
    props: { limit: 5 },
    global: { stubs: { RouterLink: RouterLinkStub } },
  });
  await flushPromises();
  return wrapper;
}

describe("trendingPassageRoute", () => {
  it("is the passage's chapter at its paragraph, from the module row", () => {
    expect(trendingPassageRoute(ROWS[0])).toEqual({
      path: "/chapter/1/foundations-of-neuroscience",
      hash: "#05b3702a-6272-4c38-bddc-6bdaa7ed2bcd",
    });
    expect(trendingPassageChapter(ROWS[0])).toBe("Foundations of Neuroscience");
  });

  it("is null when the row has no chapter, no slug, no number or no paragraph", () => {
    expect(trendingPassageRoute(ROWS[1])).toBe(null);
    expect(trendingPassageChapter(ROWS[1])).toBe("");
    expect(trendingPassageRoute(null)).toBe(null);
    expect(
      trendingPassageRoute({ ...ROWS[0], paragraph: inChapter("", 1, "x") })
    ).toBe(null);
    expect(
      trendingPassageRoute({
        ...ROWS[0],
        paragraph: inChapter("the-retina", null, "x"),
      })
    ).toBe(null);
    expect(trendingPassageRoute({ ...ROWS[0], paragraph_id: null })).toBe(null);
    // Chapter 0 is a chapter.
    expect(
      trendingPassageRoute({
        ...ROWS[0],
        paragraph: inChapter("preface", 0, "Preface"),
      })?.path
    ).toBe("/chapter/0/preface");
  });
});

describe("TrendingHighlights", () => {
  it("asks for each passage's chapter, with the limit", async () => {
    await open();
    expect(apiRequest).toHaveBeenCalledTimes(1);
    const [endpoint] = apiRequest.mock.calls[0];
    expect(endpoint).toBe(
      "trending_highlights?select=*,paragraph:paragraphs(section:sections!section_id(module:modules(slug,order_index,title)))&order=highlight_count.desc&limit=5"
    );
  });

  it("makes a passage a link to its paragraph in its chapter, named by its words", async () => {
    await open();
    const links = wrapper.findAllComponents(RouterLinkStub);
    expect(links).toHaveLength(1);
    expect(links[0].props("to")).toEqual({
      path: "/chapter/1/foundations-of-neuroscience",
      hash: "#05b3702a-6272-4c38-bddc-6bdaa7ed2bcd",
    });
    const text = links[0].text();
    expect(text).toContain("Why were such holes made?");
    expect(text).toContain("3 people");
    expect(text).toContain("Foundations of Neuroscience");
  });

  it("is a list, and a passage with no chapter is text, not a control", async () => {
    await open();
    expect(wrapper.find("ul.trending-list").exists()).toBe(true);
    const items = wrapper.findAll('[data-testid="trending-item"]');
    expect(items).toHaveLength(2);
    const plain = items[1];
    expect(plain.element.tagName).toBe("DIV");
    expect(plain.classes()).not.toContain("is-link");
    expect(plain.attributes("tabindex")).toBeUndefined();
    expect(plain.text()).toContain("1 person");
  });

  it("has no click handler left to be mouse-only", () => {
    const source = readFileSync(
      resolve(__dirname, "../TrendingHighlights.vue"),
      "utf8"
    );
    expect(source).not.toMatch(/@click|v-on:click/);
    expect(source).not.toMatch(/cursor:\s*pointer/);
  });
});
