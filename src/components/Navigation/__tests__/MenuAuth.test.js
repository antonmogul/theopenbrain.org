// The sign-in panel is a dialog that can be left (OPENBRAIN-72): it had no
// Close button and did not hear Escape, and on a phone it covers the page
// whose click was the only way out.
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { nextTick } from "vue";

vi.mock("@/composables/useAuth", async () => {
  const { ref } = await import("vue");
  const state = {
    isAuthenticated: ref(false),
    user: ref(null),
    userRole: ref(null),
    signOut: vi.fn(async () => ({ error: null })),
    signIn: vi.fn(),
    signUp: vi.fn(),
    resetPassword: vi.fn(),
  };
  return { useAuth: () => state };
});
vi.mock("vue-router", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import MenuAuth from "../MenuAuth.vue";
import { useAuthStore } from "@/stores/auth";

let wrapper;
let store;
let opener;
beforeEach(() => {
  setActivePinia(createPinia());
  store = useAuthStore();
  opener = document.createElement("button");
  opener.textContent = "Sign in";
  document.body.appendChild(opener);
  wrapper = mount(MenuAuth, { attachTo: document.body });
});
afterEach(() => {
  wrapper.unmount();
  opener.remove();
});

async function open() {
  opener.focus();
  store.openAuth("login");
  await nextTick();
  await flushPromises();
}
const panel = () => wrapper.find('[role="dialog"]');

describe("MenuAuth", () => {
  it("is a dialog named by its heading", async () => {
    await open();
    expect(panel().attributes("aria-modal")).toBe("true");
    const title = wrapper.find(`#${panel().attributes("aria-labelledby")}`);
    expect(title.text()).toBe("Sign in");
  });

  it("is out of the way while closed", () => {
    expect(panel().attributes("aria-hidden")).toBe("true");
    expect(panel().attributes("inert")).toBeDefined();
  });

  it("puts focus on the first field when it opens", async () => {
    await open();
    expect(document.activeElement.tagName).toBe("INPUT");
    expect(panel().element.contains(document.activeElement)).toBe(true);
  });

  it("has a Close button that closes it and gives focus back", async () => {
    await open();
    await wrapper.find('button[aria-label="Close"]').trigger("click");
    await nextTick();
    expect(store.activeAuth).toBe(false);
    expect(document.activeElement).toBe(opener);
  });

  it("closes on Escape, wherever focus is, and only while open", async () => {
    await open();
    document.body.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
    );
    await nextTick();
    expect(store.activeAuth).toBe(false);
    expect(document.activeElement).toBe(opener);

    // Closed: Escape is nobody's business here.
    const closeAuth = vi.spyOn(store, "closeAuth");
    document.body.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
    );
    expect(closeAuth).not.toHaveBeenCalled();
  });

  it("still closes on a click on the page behind it", async () => {
    await open();
    await wrapper.find(".fixed.inset-0").trigger("click");
    expect(store.activeAuth).toBe(false);
  });
});
