import { beforeEach, describe, expect, it } from "vitest";
import {
  PANEL_MIN_KEY,
  PANEL_THEME_KEY,
  useStudyPanel,
} from "@/composables/useStudyPanel";

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  useStudyPanel().reloadSaved();
});

describe("useStudyPanel", () => {
  it("remembers the night theme per browser, under an ob. key", () => {
    const p = useStudyPanel();
    expect(p.panelTheme.value).toBe("light");
    p.togglePanelTheme();
    expect(p.panelTheme.value).toBe("night");
    expect(PANEL_THEME_KEY.startsWith("ob.")).toBe(true);
    expect(localStorage.getItem(PANEL_THEME_KEY)).toBe("night");
    p.reloadSaved();
    expect(p.panelTheme.value).toBe("night");
  });

  it("does not touch the site's theme", () => {
    useStudyPanel().setPanelTheme("night");
    expect(document.documentElement.getAttribute("data-theme")).not.toBe(
      "night"
    );
  });

  it("remembers the minimised pill for the session only", () => {
    const p = useStudyPanel();
    p.setMinimised(true);
    expect(sessionStorage.getItem(PANEL_MIN_KEY)).toBe("1");
    expect(localStorage.getItem(PANEL_MIN_KEY)).toBeNull();
    p.reloadSaved();
    expect(p.minimised.value).toBe(true);
    p.setMinimised(false);
    expect(useStudyPanel().minimised.value).toBe(false);
  });

  it("falls back to light for a value it does not know", () => {
    useStudyPanel().setPanelTheme("sepia");
    expect(useStudyPanel().panelTheme.value).toBe("light");
  });
});
