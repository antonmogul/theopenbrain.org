// OPENBRAIN-71: a toolbar is one Tab stop, worked with Left / Right.
import { afterEach, describe, expect, it } from "vitest";
import { mount } from "@vue/test-utils";
import { nextTick, ref } from "vue";
import { vRovingToolbar } from "@/helper/rovingToolbar";

let wrapper;
afterEach(() => wrapper?.unmount());

function toolbar({ saving = ref(false), extra = ref(false) } = {}) {
  wrapper = mount(
    {
      directives: { rovingToolbar: vRovingToolbar },
      setup: () => ({ saving, extra }),
      template: `
        <div v-roving-toolbar role="toolbar" aria-label="Block tools">
          <button id="edit">Edit</button>
          <button id="up" :disabled="saving">Up</button>
          <button id="down" disabled>Down</button>
          <span><label for="stays">Stays</label>
            <select id="stays"><option>Automatic</option><option>One screen</option></select>
          </span>
          <button v-if="extra" id="figure">Figure settings</button>
          <button id="delete">Delete</button>
        </div>`,
    },
    { attachTo: document.body }
  );
  return wrapper;
}
const el = (id) => wrapper.find(`#${id}`).element;
const tabStops = () =>
  wrapper
    .findAll("button, select")
    .filter((c) => c.attributes("tabindex") === "0")
    .map((c) => c.attributes("id"));
const press = (id, key, init = {}) => {
  const event = new KeyboardEvent("keydown", {
    key,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  el(id).dispatchEvent(event);
  return event;
};

describe("v-roving-toolbar", () => {
  it("leaves one control in the Tab order: the first", () => {
    toolbar();
    expect(tabStops()).toEqual(["edit"]);
    expect(el("up").getAttribute("tabindex")).toBe("-1");
  });

  it("Right and Left move between controls, skip a disabled one and wrap", () => {
    toolbar();
    el("edit").focus();
    expect(press("edit", "ArrowRight").defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(el("up"));
    press("up", "ArrowRight"); // "down" is disabled
    expect(document.activeElement).toBe(el("stays"));
    press("stays", "ArrowRight");
    expect(document.activeElement).toBe(el("delete"));
    press("delete", "ArrowRight");
    expect(document.activeElement).toBe(el("edit"));
    press("edit", "ArrowLeft");
    expect(document.activeElement).toBe(el("delete"));
    // Tab comes back to where the keyboard was.
    expect(tabStops()).toEqual(["delete"]);
  });

  it("Home and End go to the ends", () => {
    toolbar();
    el("up").focus();
    press("up", "End");
    expect(document.activeElement).toBe(el("delete"));
    press("delete", "Home");
    expect(document.activeElement).toBe(el("edit"));
  });

  it("leaves Up and Down to a select, and shortcuts to the page", () => {
    toolbar();
    el("stays").focus();
    expect(press("stays", "ArrowDown").defaultPrevented).toBe(false);
    expect(press("stays", "ArrowUp").defaultPrevented).toBe(false);
    expect(
      press("stays", "ArrowRight", { metaKey: true }).defaultPrevented
    ).toBe(false);
    expect(document.activeElement).toBe(el("stays"));
  });

  it("remembers a control focused by a click", () => {
    toolbar();
    el("delete").focus();
    expect(tabStops()).toEqual(["delete"]);
  });

  it("keeps one Tab stop as controls are disabled, enabled and added", async () => {
    const saving = ref(false);
    const extra = ref(false);
    toolbar({ saving, extra });
    el("up").focus();
    expect(tabStops()).toEqual(["up"]);
    saving.value = true; // a save in flight turns the arrow off
    await nextTick();
    expect(tabStops()).toEqual(["edit"]);
    saving.value = false;
    extra.value = true;
    await nextTick();
    expect(tabStops()).toEqual(["edit"]);
    expect(el("figure").getAttribute("tabindex")).toBe("-1");
  });
});
