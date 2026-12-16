import { it, expect, vi } from "vitest";
import { ref, nextTick } from "vue";
import { mount, flushPromises } from "@vue/test-utils";
import { createPinia } from "pinia";
import ProfessorJoin from "../ProfessorJoin.vue";

const user = ref(null);
const replace = vi.fn(),
  push = vi.fn(),
  redeem = vi.fn();
vi.mock("vue-router", () => ({
  useRouter: () => ({ replace, push }),
  useRoute: () => ({ params: { token: "fixture" } }),
}));
vi.mock("@/services/api/client", () => ({
  apiRequest: async () => [{ policy_version: "fixture" }],
  authedRequest: (...args) => redeem(...args),
}));
vi.mock("@/composables/useAuth", () => ({
  useAuth: () => ({
    user,
    loading: ref(false),
    signUp: async () => {
      user.value = { email: "a@example.test" };
      await nextTick(); // Real auth waits for the profile after setting the session.
      return { data: { session: {} } };
    },
  }),
}));
const render = () =>
  mount(ProfessorJoin, {
    global: { plugins: [createPinia()], stubs: { RouterLink: true } },
  });
it("redeems once after sign-up before opening reader setup", async () => {
  user.value = null;
  const page = render();
  await flushPromises();
  await page.get("[autocomplete=name]").setValue("Reader");
  await page.get("[type=email]").setValue("a@example.test");
  for (const field of page.findAll("[type=password]"))
    await field.setValue("12345678");
  await page.get("[type=checkbox]").setValue(true);
  await page.get("form").trigger("submit");
  await flushPromises();
  expect(redeem).toHaveBeenCalledTimes(1);
  expect(redeem).toHaveBeenCalledWith("rpc/redeem_professor_invite", {
    method: "POST",
    body: JSON.stringify({ token: "fixture" }),
  });
  expect(push).not.toHaveBeenCalled();
  expect(replace).toHaveBeenCalledWith("/student?setup=1");
  page.unmount();
});
it("requires an explicit request from an existing session and reports failure", async () => {
  vi.clearAllMocks();
  user.value = { email: "a@example.test" };
  redeem.mockRejectedValueOnce(new Error());
  const page = render();
  await flushPromises();
  expect(redeem).not.toHaveBeenCalled();
  await page
    .findAll("button")
    .find((b) => b.text() === "Request approval")
    .trigger("click");
  await flushPromises();
  expect(page.text()).toContain("Couldn’t submit");
  expect(replace).not.toHaveBeenCalled();
  page.unmount();
});
