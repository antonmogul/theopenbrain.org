/*
 * Settings → Change password (OPENBRAIN-72, A5): the same rule and words as
 * sign-up and the reset page, said to the reader. A password that was too
 * short used to get "Couldn't update — try again".
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";

const updatePassword = vi.fn();
const signOut = vi.fn();
vi.mock("@/composables/useAuth", () => ({
  useAuth: () => ({ signOut, updatePassword }),
}));
vi.mock("vue-router", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import SettingsAccountSection from "../SettingsAccountSection.vue";

async function openForm() {
  const w = mount(SettingsAccountSection);
  await w
    .findAll("button")
    .find((b) => b.text() === "Update")
    .trigger("click");
  const [first, second] = w.findAll('input[type="password"]');
  const save = () =>
    w
      .findAll("button")
      .find((b) => b.text().includes("Save password"))
      .trigger("click");
  return { w, first, second, save };
}

describe("SettingsAccountSection: change password", () => {
  beforeEach(() => {
    updatePassword.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("says a short password is too short, and does not send it", async () => {
    const { w, first, second, save } = await openForm();
    await first.setValue("1234567");
    await second.setValue("1234567");
    await save();
    expect(updatePassword).not.toHaveBeenCalled();
    expect(w.find("[role=alert]").text()).toBe("Use at least 8 characters.");
  });

  it("says when the two entries differ", async () => {
    const { w, first, second, save } = await openForm();
    await first.setValue("12345678");
    await second.setValue("12345679");
    await save();
    expect(updatePassword).not.toHaveBeenCalled();
    expect(w.find("[role=alert]").text()).toBe(
      "The two passwords don't match."
    );
  });

  it("saves 8 characters and says so", async () => {
    updatePassword.mockResolvedValue({ error: null });
    const { w, first, second, save } = await openForm();
    await first.setValue("12345678");
    await second.setValue("12345678");
    await save();
    await flushPromises();
    expect(updatePassword).toHaveBeenCalledWith("12345678");
    expect(w.find("[role=status]").text()).toContain("Password updated");
    expect(w.find("[role=alert]").exists()).toBe(false);
  });

  it("says in plain words when the save fails, without the server's reply", async () => {
    updatePassword.mockResolvedValue({
      error: { message: "AuthApiError 422" },
    });
    const { w, first, second, save } = await openForm();
    await first.setValue("12345678");
    await second.setValue("12345678");
    await save();
    await flushPromises();
    expect(w.find("[role=alert]").text()).toBe(
      "Your password wasn't changed. Try again."
    );
  });
});
