import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import ReaderSidebar from "@/components/chapter/ReaderSidebar.vue";
import { PANEL_THEME_KEY, useStudyPanel } from "@/composables/useStudyPanel";

const close = vi.fn();
vi.mock("@/composables/useReaderSidebar", async () => {
  const { ref } = await import("vue");
  const isOpen = ref(true);
  const activeTab = ref("notebook");
  return {
    useReaderSidebar: () => ({
      isOpen,
      activeTab,
      close,
      setTab: (t) => (activeTab.value = t),
    }),
  };
});
vi.mock("@/composables/useAuth", async () => {
  const { ref } = await import("vue");
  return { useAuth: () => ({ session: ref(null) }) };
});

const mountIt = () =>
  mount(ReaderSidebar, {
    props: { moduleId: null, isAuthenticated: false },
    global: {
      stubs: {
        Teleport: true,
        Transition: false,
        NotebookTab: true,
        StudyTab: true,
        DemoModal: true,
        StudyPanelPill: {
          template: '<button class="pill" @click="$emit(\'restore\')" />',
        },
      },
    },
  });

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  useStudyPanel().reloadSaved();
  close.mockClear();
});

describe("ReaderSidebar, Study panel v3 chrome", () => {
  it("offers Notebook, Study and a quiet Trending in one tablist", async () => {
    const w = mountIt();
    await flushPromises();
    const tabs = w.findAll('[role="tab"]');
    expect(tabs.map((t) => t.text())).toEqual([
      "Notebook",
      "Study",
      "Trending",
    ]);
    expect(tabs[0].attributes("aria-selected")).toBe("true");
    await tabs[2].trigger("click");
    expect(w.get("#reader-tab-trending").attributes("aria-selected")).toBe(
      "true"
    );
  });

  it("switches the panel to night without touching the site theme", async () => {
    const w = mountIt();
    const panel = w.get('[data-testid="reader-sidebar"]');
    expect(panel.attributes("data-panel-theme")).toBe("light");
    await w.get('[aria-label="Switch the panel to night"]').trigger("click");
    expect(panel.attributes("data-panel-theme")).toBe("night");
    expect(localStorage.getItem(PANEL_THEME_KEY)).toBe("night");
    expect(document.documentElement.getAttribute("data-theme")).not.toBe(
      "night"
    );
  });

  it("folds to the pill and restores from it", async () => {
    const w = mountIt();
    await w.get('[aria-label="Minimise the panel"]').trigger("click");
    expect(w.find('[data-testid="reader-sidebar"]').exists()).toBe(false);
    await w.get(".pill").trigger("click");
    expect(w.find('[data-testid="reader-sidebar"]').exists()).toBe(true);
  });

  it("still closes, from the More menu and with Escape", async () => {
    const w = mountIt();
    await w.get('[aria-label="More"]').trigger("click");
    await w.get('[role="menuitem"]').trigger("click");
    expect(close).toHaveBeenCalledTimes(1);
    await w
      .get('[data-testid="reader-sidebar"]')
      .trigger("keydown", { key: "Escape" });
    expect(close).toHaveBeenCalledTimes(2);
  });
});
