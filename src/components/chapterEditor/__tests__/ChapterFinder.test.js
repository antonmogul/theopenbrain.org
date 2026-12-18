import { afterEach, describe, expect, it } from "vitest";
import { mount, flushPromises } from "@vue/test-utils";
import ChapterFinder from "../ChapterFinder.vue";
import { paragraphText } from "@/editor/plainText";

let wrapper;
afterEach(() => {
  wrapper?.unmount();
  document.body.innerHTML = "";
});
const long = "Intro ".repeat(40);
const a = {
  id: "a",
  content_text: long.slice(0, 200),
  content: {
    blocks: [
      {
        type: "text",
        content:
          long + "A <strong>retinal</strong> signal<sup data-sup='1'>1</sup>.",
      },
    ],
  },
};
const b = {
  id: "b",
  animation_id: "m",
  content: { blocks: [{ type: "image", caption: "<em>Rods</em> and cones" }] },
};
function setup() {
  wrapper = mount(ChapterFinder, {
    attachTo: document.body,
    global: { stubs: { teleport: true } },
    props: {
      sections: [
        { id: "s1", title: "Introduction" },
        { id: "s2", title: "Retinal anatomy" },
      ],
      rows: new Map([
        ["s1", [a]],
        ["s2", [b]],
      ]),
      media: new Map([["m", { title: "Photopigment" }]]),
    },
  });
}
async function open() {
  setup();
  await wrapper.get(".cf-trigger").trigger("click");
  await flushPromises();
  return wrapper.get("input");
}
describe("finding a passage", () => {
  it("returns focus to Find when dismissed with Escape", async () => {
    setup();
    const trigger = wrapper.get(".cf-trigger");
    trigger.element.focus();
    await trigger.trigger("click");
    await flushPromises();
    await wrapper.get("input").trigger("keydown", { key: "Escape" });
    await flushPromises();
    expect(wrapper.find("input").exists()).toBe(false);
    expect(document.activeElement).toBe(trigger.element);
  });
  it("looks past a truncated excerpt and ignores formatting and citation numbers", async () => {
    expect(paragraphText(a)).toBe(long + "A retinal signal.");
    const input = await open();
    expect(document.activeElement).toBe(input.element);
    expect(wrapper.findAll('[role="option"]')).toHaveLength(2);
    await input.setValue("  RETINAL    signal.");
    expect(wrapper.get("mark").text()).toBe("retinal signal.");
    await input.trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect(wrapper.emitted("jump")).toEqual([["s1", "a"]]);
  });
  it("searches captions and media titles without interpreting markup", async () => {
    const input = await open();
    await input.setValue("rods");
    expect(wrapper.get("mark").text()).toBe("Rods");
    await input.setValue("Photo");
    expect(wrapper.get("mark").text()).toBe("Photo");
    await input.setValue("missing");
    expect(wrapper.get('[role="status"]').text()).toContain("No matches");
    await input.trigger("keydown", { key: "Enter" });
    expect(wrapper.emitted("jump")).toBeUndefined();
  });
  it("moves through mixed section and block results with the keyboard", async () => {
    const input = await open();
    await input.setValue("retinal");
    await input.trigger("keydown", { key: "ArrowUp" });
    expect(wrapper.get('[aria-selected="true"]').text()).toContain(
      "Retinal anatomy"
    );
    await input.trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect(wrapper.emitted("jump")).toEqual([["s2", undefined]]);
  });
  it("leaves the link shortcut to text fields and editors", async () => {
    setup();
    const el = document.createElement("div");
    el.setAttribute("contenteditable", "true");
    document.body.append(el);
    const key = () =>
      new KeyboardEvent("keydown", {
        key: "k",
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      });
    expect(el.dispatchEvent(key())).toBe(true);
    expect(document.body.dispatchEvent(key())).toBe(false);
    await flushPromises();
    expect(wrapper.find("input").exists()).toBe(true);
  });
});
