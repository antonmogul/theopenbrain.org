// OPENBRAIN-67: a profile save that failed showed nothing (the button just
// stopped spinning), and "Change photo" was a button that never worked.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import { flushPromises, mount } from "@vue/test-utils";

const state = vi.hoisted(() => ({ profile: null, updateProfile: null }));
vi.mock("@/composables/useAuth", () => ({
  useAuth: () => ({ user: ref({ id: "u1", email: "maya@example.org" }) }),
}));
vi.mock("@/composables/useProfile", () => ({
  useProfile: () => ({
    profile: state.profile,
    fetchProfile: vi.fn(),
    updateProfile: state.updateProfile,
    loading: ref(false),
  }),
}));
import SettingsProfileSection from "../SettingsProfileSection.vue";

const saveButton = (w) =>
  w.findAll("button").find((b) => b.text() === "Save changes");

beforeEach(() => {
  state.profile = ref({ id: "u1", full_name: "Maya Chen" });
  state.updateProfile = vi.fn();
});

describe("SettingsProfileSection", () => {
  it("says the profile didn't save and keeps what was typed", async () => {
    state.updateProfile.mockResolvedValue({
      data: null,
      error: new Error("permission denied for table profiles"),
    });
    const w = mount(SettingsProfileSection);
    const name = w.get('input[type="text"]');
    await name.setValue("Maya C. Chen");
    await saveButton(w).trigger("click");
    await flushPromises();

    const alert = w.get('[role="alert"]');
    expect(alert.text()).toContain("didn't save");
    expect(alert.text()).not.toContain("permission denied");
    expect(name.element.value).toBe("Maya C. Chen");
    expect(w.text()).not.toContain("✓ Saved");
  });

  it("clears the message when the next save works", async () => {
    state.updateProfile
      .mockResolvedValueOnce({ data: null, error: new Error("offline") })
      .mockResolvedValueOnce({ data: {}, error: null });
    const w = mount(SettingsProfileSection);
    await w.get('input[type="text"]').setValue("Maya C. Chen");
    await saveButton(w).trigger("click");
    await flushPromises();
    expect(w.find('[role="alert"]').exists()).toBe(true);

    await saveButton(w).trigger("click");
    await flushPromises();
    expect(w.find('[role="alert"]').exists()).toBe(false);
    expect(w.get('[role="status"]').text()).toContain("Saved");
  });

  it("offers no photo button until photos can be uploaded", () => {
    const w = mount(SettingsProfileSection);
    expect(w.text()).not.toContain("Change photo");
    expect(w.text()).toContain("Field of study");
  });
});
