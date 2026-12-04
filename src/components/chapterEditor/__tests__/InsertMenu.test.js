// OPENBRAIN-71: the "+" menu between blocks, from the keyboard.
import { afterEach, describe, expect, it, vi } from "vitest";
import { mount } from "@vue/test-utils";
import InsertMenu from "../InsertMenu.vue";

let wrapper;
afterEach(() => wrapper?.unmount());

async function open() {
  wrapper = mount(InsertMenu, {
    attachTo: document.body,
    props: { label: "Add a block before: Rods" },
  });
  await wrapper.find(".im-plus").trigger("click");
  await wrapper.vm.$nextTick();
  return wrapper;
}
const items = () => wrapper.findAll('[role="menuitem"]');
const focused = () => document.activeElement?.textContent.trim();

describe("InsertMenu", () => {
  it("says it opens a menu, and puts the focus on the first item", async () => {
    await open();
    const plus = wrapper.find(".im-plus");
    expect(plus.attributes("aria-haspopup")).toBe("menu");
    expect(plus.attributes("aria-expanded")).toBe("true");
    expect(wrapper.find('[role="menu"]').attributes("aria-label")).toBe(
      "Add a block before: Rods"
    );
    expect(document.activeElement).toBe(items()[0].element);
  });

  it("arrow keys go round the items; Home and End to the ends", async () => {
    await open();
    const menu = wrapper.find('[role="menu"]');
    await menu.trigger("keydown", { key: "ArrowDown" });
    expect(document.activeElement).toBe(items()[1].element);
    await menu.trigger("keydown", { key: "ArrowUp" });
    await menu.trigger("keydown", { key: "ArrowUp" });
    expect(document.activeElement).toBe(items().at(-1).element);
    await menu.trigger("keydown", { key: "Home" });
    expect(document.activeElement).toBe(items()[0].element);
    await menu.trigger("keydown", { key: "End" });
    expect(focused()).toMatch(/^List/);
  });

  it("Escape closes it, gives the focus back to +, and stays in the menu", async () => {
    await open();
    const onPage = vi.fn();
    document.addEventListener("keydown", onPage);
    try {
      await items()[0].trigger("keydown", { key: "Escape" });
    } finally {
      document.removeEventListener("keydown", onPage);
    }
    expect(wrapper.find('[role="menu"]').exists()).toBe(false);
    expect(document.activeElement).toBe(wrapper.find(".im-plus").element);
    expect(onPage).not.toHaveBeenCalled();
  });

  it("closes when the focus moves on to something else, not when it goes nowhere", async () => {
    await open();
    // A press on an item in Safari: the focus leaves for nothing.
    await items()[0].trigger("focusout", { relatedTarget: null });
    expect(wrapper.find('[role="menu"]').exists()).toBe(true);
    const next = document.createElement("button");
    document.body.append(next);
    await items()[0].trigger("focusout", { relatedTarget: next });
    expect(wrapper.find('[role="menu"]').exists()).toBe(false);
    next.remove();
  });

  it("choosing an item says which, and closes", async () => {
    await open();
    await items()[0].trigger("click");
    expect(wrapper.emitted("choose")).toEqual([["text"]]);
    expect(wrapper.find('[role="menu"]').exists()).toBe(false);
  });
});
