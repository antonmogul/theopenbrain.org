import { ref } from "vue";

/*
 * Study panel v3 (OPENBRAIN-214): the panel's own look and size, kept apart
 * from the book's theme (the site-wide dark theme is pinned off).
 *
 *  - `panelTheme` "light" | "night": drawn by `data-panel-theme` on the panel,
 *    remembered per browser in localStorage (`ob.studyPanelTheme`).
 *  - `minimised`: the panel folded to its pill, remembered for the session
 *    (sessionStorage `ob.studyPanelMinimised`).
 *  - `studyView` "chat" | "cards": the sub-tab under Study.
 *
 * Module-scope refs, like usePreferences: every consumer shares one state.
 */
export const PANEL_THEME_KEY = "ob.studyPanelTheme";
export const PANEL_MIN_KEY = "ob.studyPanelMinimised";

function read(store, key) {
  try {
    return globalThis[store]?.getItem(key) ?? null;
  } catch {
    return null;
  }
}
function write(store, key, value) {
  try {
    globalThis[store]?.setItem(key, value);
  } catch {
    /* private mode: the choice lasts until reload */
  }
}

const panelTheme = ref(
  read("localStorage", PANEL_THEME_KEY) === "night" ? "night" : "light"
);
const minimised = ref(read("sessionStorage", PANEL_MIN_KEY) === "1");
const studyView = ref("chat");

export function useStudyPanel() {
  function setPanelTheme(theme) {
    panelTheme.value = theme === "night" ? "night" : "light";
    write("localStorage", PANEL_THEME_KEY, panelTheme.value);
  }
  function togglePanelTheme() {
    setPanelTheme(panelTheme.value === "night" ? "light" : "night");
  }
  function setMinimised(value) {
    minimised.value = !!value;
    write("sessionStorage", PANEL_MIN_KEY, minimised.value ? "1" : "0");
  }
  function setStudyView(view) {
    studyView.value = view === "cards" ? "cards" : "chat";
  }
  /** Re-read what the browser kept (tests and stories reset it). */
  function reloadSaved() {
    panelTheme.value =
      read("localStorage", PANEL_THEME_KEY) === "night" ? "night" : "light";
    minimised.value = read("sessionStorage", PANEL_MIN_KEY) === "1";
    studyView.value = "chat";
  }
  return {
    panelTheme,
    minimised,
    studyView,
    setPanelTheme,
    togglePanelTheme,
    setMinimised,
    setStudyView,
    reloadSaved,
  };
}
