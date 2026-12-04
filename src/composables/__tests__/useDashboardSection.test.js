// A dashboard's section lives in the address bar (OPENBRAIN-73, P7).
import { beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick, reactive } from "vue";

const state = vi.hoisted(() => ({ route: null, push: null }));
vi.mock("vue-router", () => ({
  useRoute: () => state.route,
  useRouter: () => ({ push: state.push }),
}));
import { useDashboardSection } from "../useDashboardSection";

const SECTIONS = ["dashboard", "courses", "students"];

beforeEach(() => {
  state.route = reactive({ query: {} });
  // A router that does what it is asked, like the real one.
  state.push = vi.fn(({ query }) => {
    state.route.query = query;
  });
  window.scrollTo = vi.fn();
});

describe("useDashboardSection", () => {
  it("opens on the home section at the bare address", () => {
    expect(useDashboardSection(SECTIONS).value).toBe("dashboard");
    expect(state.push).not.toHaveBeenCalled();
  });

  it("opens on the section the address names, as after a reload", () => {
    state.route.query = { section: "students" };
    expect(useDashboardSection(SECTIONS).value).toBe("students");
    expect(state.push).not.toHaveBeenCalled();
  });

  it("treats a section it doesn't have as home", () => {
    state.route.query = { section: "no-such-thing" };
    expect(useDashboardSection(SECTIONS).value).toBe("dashboard");
  });

  it("puts the section in the address when the page moves, keeping other parameters", async () => {
    state.route.query = { from: "email" };
    const section = useDashboardSection(SECTIONS);
    section.value = "courses";
    await nextTick();
    expect(state.push).toHaveBeenCalledWith({
      query: { from: "email", section: "courses" },
    });
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0 });
  });

  it("goes back to the bare address for the home section", async () => {
    state.route.query = { section: "courses" };
    const section = useDashboardSection(SECTIONS);
    section.value = "dashboard";
    await nextTick();
    expect(state.push).toHaveBeenCalledWith({ query: {} });
  });

  it("follows Back and Forward without pushing again", async () => {
    const section = useDashboardSection(SECTIONS);
    section.value = "courses";
    await nextTick();
    section.value = "students";
    await nextTick();
    expect(state.push).toHaveBeenCalledTimes(2);

    // Back: the router changes the address; the page follows.
    state.route.query = { section: "courses" };
    await nextTick();
    expect(section.value).toBe("courses");
    state.route.query = {};
    await nextTick();
    expect(section.value).toBe("dashboard");
    expect(state.push).toHaveBeenCalledTimes(2);
  });

  it("can call another section home", () => {
    const section = useDashboardSection(["overview", "courses"], {
      home: "overview",
    });
    expect(section.value).toBe("overview");
  });

  it("works with no router (a story, a bare mount)", async () => {
    state.route = undefined;
    const section = useDashboardSection(SECTIONS);
    expect(section.value).toBe("dashboard");
    section.value = "courses";
    await nextTick();
    expect(section.value).toBe("courses");
  });
});
