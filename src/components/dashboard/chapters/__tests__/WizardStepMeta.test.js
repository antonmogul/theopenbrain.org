// The Chapter Wizard's first step (OPENBRAIN-72). Typing a title used to send
// two updates, the second built from stale props, which put the old (empty)
// title back: the field emptied on every key and Continue never came on.
import { describe, it, expect } from "vitest";
import { mount } from "@vue/test-utils";
import { defineComponent, h, nextTick, ref } from "vue";
import WizardStepMeta from "../WizardStepMeta.vue";

// A parent that holds the form the way DashboardView does: v-model on a ref.
function mountWithParent(initial = {}) {
  const meta = ref({
    title: "",
    description: "",
    slug: "",
    ramp: null,
    order_index: 4,
    ...initial,
  });
  const Parent = defineComponent({
    setup: () => () =>
      h(WizardStepMeta, {
        modelValue: meta.value,
        "onUpdate:modelValue": (v) => (meta.value = v),
      }),
  });
  const wrapper = mount(Parent, { attachTo: document.body });
  return { wrapper, meta };
}

// Type as a person does: one input event per character.
async function type(input, text) {
  for (let i = 1; i <= text.length; i++) {
    input.element.value = text.slice(0, i);
    await input.trigger("input");
    await nextTick();
  }
}

describe("WizardStepMeta", () => {
  it("keeps the title that was typed and makes the slug from it", async () => {
    const { wrapper, meta } = mountWithParent();
    const title = wrapper.find("#chapter-title");
    await type(title, "The Cerebellum");
    expect(meta.value.title).toBe("The Cerebellum");
    expect(meta.value.slug).toBe("the-cerebellum");
    expect(title.element.value).toBe("The Cerebellum");
    wrapper.unmount();
  });

  it("sends one update per key, with the title and the slug together", async () => {
    const wrapper = mount(WizardStepMeta, {
      props: { modelValue: { title: "", slug: "", order_index: 4 } },
    });
    await wrapper.find("#chapter-title").setValue("Stress");
    const updates = wrapper.emitted("update:modelValue");
    expect(updates).toHaveLength(1);
    expect(updates[0][0]).toMatchObject({ title: "Stress", slug: "stress" });
  });

  it("leaves a slug the creator edited alone when the title changes", async () => {
    const { wrapper, meta } = mountWithParent();
    await type(wrapper.find("#chapter-title"), "Stress");
    await wrapper.find("#chapter-slug").setValue("stress-and-the-brain");
    await nextTick();
    await type(wrapper.find("#chapter-title"), "Stress, revisited");
    expect(meta.value.title).toBe("Stress, revisited");
    expect(meta.value.slug).toBe("stress-and-the-brain");
    wrapper.unmount();
  });

  it("keeps the other fields when the title changes", async () => {
    const { wrapper, meta } = mountWithParent({
      description: "About stress.",
      ramp: "lear",
    });
    await type(wrapper.find("#chapter-title"), "Stress");
    expect(meta.value).toMatchObject({
      description: "About stress.",
      ramp: "lear",
      order_index: 4,
    });
    wrapper.unmount();
  });
});
