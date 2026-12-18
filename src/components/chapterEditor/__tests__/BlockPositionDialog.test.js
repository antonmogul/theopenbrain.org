import { afterEach, describe, it, expect } from "vitest";
import { mount } from "@vue/test-utils";
import BlockPositionDialog from "../BlockPositionDialog.vue";
let wrapper;
afterEach(() => wrapper?.unmount());
describe("a block position on touch or keyboard", () => {
  it("describes the final location and only commits a changed position on confirmation", async () => {
    wrapper = mount(BlockPositionDialog, {
      props: {
        position: {
          index: 4,
          section: "Introduction",
          options: [
            { index: 3, label: "A" },
            { index: 4, label: "B" },
            { index: 5, label: "C" },
          ],
        },
      },
      global: { stubs: { teleport: true } },
    });
    const submit = wrapper.get(".modal-footer button:last-child");
    expect(submit.element.disabled).toBe(true);
    await wrapper.get("select").setValue("3");
    expect(wrapper.get('[role="status"]').text()).toBe("Place before A");
    await wrapper.get(".move-ends button:last-child").trigger("click");
    expect(wrapper.get('[role="status"]').text()).toBe("Place after C");
    expect(wrapper.emitted("move")).toBeUndefined();
    await submit.trigger("click");
    expect(wrapper.emitted("move")).toEqual([[5]]);
    await wrapper.setProps({ busy: true });
    expect(submit.element.disabled).toBe(true);
  });
});
