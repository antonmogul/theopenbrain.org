/**
 * v-roving-toolbar: the keyboard pattern for `role="toolbar"` (WAI-ARIA
 * Authoring Practices), for the chapter editor's block and section toolbars
 * (OPENBRAIN-71).
 *
 * A toolbar is one Tab stop: Tab reaches the control used last (the first to
 * begin with), and Left / Right, Home and End move between its controls. A
 * chapter has a toolbar per block, so without this a keyboard walks through
 * every button of every block.
 *
 * Only Left / Right move, so a `<select>` in the toolbar keeps Up / Down for
 * its own choices. Disabled controls are skipped. The directive only sets
 * `tabindex`; it never moves the focus unless a key asked it to.
 */
const ITEMS = "button, select, input, a[href]";

const itemsOf = (el) =>
  [...el.querySelectorAll(ITEMS)].filter(
    (item) => !item.disabled && item.closest("[role=toolbar]") === el
  );

/** One control is in the Tab order: the current one, else the first. */
function sync(el, current) {
  const items = itemsOf(el);
  if (!items.length) return;
  const keep =
    (current && items.includes(current) && current) ||
    items.find((item) => item.getAttribute("tabindex") === "0") ||
    items[0];
  for (const item of el.querySelectorAll(ITEMS))
    item.setAttribute("tabindex", item === keep ? "0" : "-1");
}

function onKeydown(event) {
  const el = event.currentTarget;
  const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
  const edge = { Home: 0, End: -1 }[event.key];
  if (step === undefined && edge === undefined) return;
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  // Home and End belong to a text field while it has the focus.
  if (edge !== undefined && event.target.matches("input")) return;
  const items = itemsOf(el);
  const at = items.indexOf(event.target);
  if (at < 0) return;
  const next =
    edge !== undefined
      ? items.at(edge)
      : items[(at + step + items.length) % items.length];
  event.preventDefault();
  sync(el, next);
  next.focus();
}

function onFocusin(event) {
  const el = event.currentTarget;
  if (itemsOf(el).includes(event.target)) sync(el, event.target);
}

export const vRovingToolbar = {
  mounted(el) {
    el.addEventListener("keydown", onKeydown);
    el.addEventListener("focusin", onFocusin);
    sync(el);
  },
  // Buttons come and go with the block's state (a figure, a save in flight).
  updated(el) {
    sync(el);
  },
  unmounted(el) {
    el.removeEventListener("keydown", onKeydown);
    el.removeEventListener("focusin", onFocusin);
  },
};
