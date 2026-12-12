import { describe, it, expect, vi, beforeEach } from "vitest";
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";

// Mock the auth boundary so the form's submit handlers don't hit the network.
const apiRequest = vi.fn(async () => [
  { policy_version: "v1", min_signup_age: null },
]);
vi.mock("@/services/api/client", () => ({
  apiRequest: (...args) => apiRequest(...args),
}));
vi.mock("vue-router", () => ({ useRouter: () => ({ push: vi.fn() }) }));
const signIn = vi.fn(() => Promise.resolve({ error: null }));
const signUp = vi.fn(() => Promise.resolve({ error: null }));
const resetPassword = vi.fn(() => Promise.resolve({ error: null }));

vi.mock("@/composables/useAuth", () => ({
  useAuth: () => ({ signIn, signUp, resetPassword }),
}));

import AuthForm from "@/components/Navigation/AuthForm.vue";

function mountForm(props = {}) {
  return mount(AuthForm, { props });
}

describe("AuthForm (render smoke)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    signIn.mockClear();
    signUp.mockClear();
    resetPassword.mockClear();
  });

  it("renders the login view (drawer variant)", () => {
    const w = mountForm({ view: "login", variant: "drawer" });
    expect(w.find('input[type="email"]').exists()).toBe(true);
    expect(w.find('input[type="password"]').exists()).toBe(true);
    // login has one password field, no confirm
    expect(w.findAll('input[type="password"]')).toHaveLength(1);
    expect(w.text()).toContain("Sign in");
  });

  it("renders the register view with a confirm field (panel variant)", () => {
    const w = mountForm({ view: "register", variant: "panel" });
    expect(w.findAll('input[type="password"]')).toHaveLength(2);
    expect(w.text()).toContain("Create account");
  });

  it("renders the forgot view", () => {
    const w = mountForm({ view: "forgot", variant: "drawer" });
    expect(w.find('input[type="email"]').exists()).toBe(true);
    expect(w.findAll('input[type="password"]')).toHaveLength(0);
  });

  it("calls signIn and emits login-success on a valid login submit", async () => {
    const w = mountForm({ view: "login", variant: "drawer" });
    await w.find('input[type="email"]').setValue("a@b.com");
    await w.find('input[type="password"]').setValue("secret123");
    await w.find("form").trigger("submit.prevent");
    await Promise.resolve();
    await Promise.resolve();
    expect(signIn).toHaveBeenCalledWith("a@b.com", "secret123");
    expect(w.emitted("login-success")).toBeTruthy();
  });

  it("blocks register and shows mismatch error when passwords differ", async () => {
    const w = mountForm({ view: "register", variant: "drawer" });
    const pw = w.findAll('input[type="password"]');
    await w.find('input[type="email"]').setValue("a@b.com");
    await pw[0].setValue("secret123");
    await pw[1].setValue("different");
    await w.find("form").trigger("submit.prevent");
    await Promise.resolve();
    expect(signUp).not.toHaveBeenCalled();
    expect(w.text()).toContain("The two passwords don't match.");
  });

  // A5 (OPENBRAIN-72): one rule for a new password. Sign-up took 6
  // characters while Settings and the reset page asked for 8.
  it.each(["drawer", "panel"])(
    "refuses a 7-character password at sign-up and takes 8 (%s variant)",
    async (variant) => {
      const w = mountForm({ view: "register", variant });
      const pw = w.findAll('input[type="password"]');
      await w.find('input[type="email"]').setValue("a@b.com");
      await pw[0].setValue("1234567");
      await pw[1].setValue("1234567");
      await w.find("form").trigger("submit.prevent");
      await Promise.resolve();
      expect(signUp).not.toHaveBeenCalled();
      expect(w.find("[role=alert]").text()).toBe("Use at least 8 characters.");
      expect(pw[0].attributes("placeholder")).toContain("8 characters");

      expect(w.findAll("[type=checkbox]")).toHaveLength(1);
      await w.get("[autocomplete=name]").setValue(" Alex ");
      await w.get("[type=checkbox]").setValue(true);
      await pw[0].setValue("12345678");
      await pw[1].setValue("12345678");
      await w.find("form").trigger("submit.prevent");
      await Promise.resolve();
      expect(signUp).toHaveBeenCalledWith("a@b.com", "12345678", {
        full_name: "Alex",
        terms: true,
        privacy: true,
        age: null,
        policy_version: "v1",
      });
    }
  );

  it("requires the configured age before signup", async () => {
    apiRequest.mockResolvedValueOnce([
      { policy_version: "v2", min_signup_age: 16 },
    ]);
    const w = mountForm({ view: "register" });
    await w.get("[autocomplete=name]").setValue("Alex");
    await w.get("[type=email]").setValue("a@b.com");
    for (const field of w.findAll("[type=password]"))
      await field.setValue("12345678");
    const [terms, age] = w.findAll("[type=checkbox]");
    await terms.setValue(true);
    await w.get("form").trigger("submit");
    expect(signUp).not.toHaveBeenCalled();
    expect(w.text()).toContain("under 16");
    await age.setValue(true);
    await w.get("form").trigger("submit");
    expect(signUp).toHaveBeenCalledWith(
      "a@b.com",
      "12345678",
      expect.objectContaining({ age: 16 })
    );
  });
  // A4 (OPENBRAIN-72): "Sign in", "Sign out" and "Create account" are the
  // only words for those actions.
  it.each([
    ["login", "drawer"],
    ["register", "drawer"],
    ["forgot", "drawer"],
    ["login", "panel"],
    ["register", "panel"],
    ["forgot", "panel"],
  ])(
    "says Sign in and Create account, never Login or Register (%s, %s)",
    (view, variant) => {
      const text = mountForm({ view, variant }).text();
      expect(text).not.toMatch(/\b(log ?in|log ?out|register|sign ?up)\b/i);
    }
  );

  it("emits set-view when a switch link is clicked (drawer login -> forgot)", async () => {
    const w = mountForm({ view: "login", variant: "drawer" });
    const link = w
      .findAll("button")
      .find((b) => b.text().includes("Forgot password"));
    await link.trigger("click");
    expect(w.emitted("set-view")?.[0]).toEqual(["forgot"]);
  });

  // OPENBRAIN-67: every field has a name a screen reader can read, and the
  // form's messages are announced.
  it.each([
    ["login", "drawer"],
    ["register", "drawer"],
    ["forgot", "drawer"],
    ["login", "panel"],
    ["register", "panel"],
    ["forgot", "panel"],
  ])("names every field of the %s view (%s variant)", (view, variant) => {
    const w = mountForm({ view, variant });
    const inputs = w.findAll("input");
    expect(inputs.length).toBeGreaterThan(0);
    for (const input of inputs) {
      const id = input.attributes("id");
      const named =
        !!input.attributes("aria-label") ||
        (!!id && w.find(`label[for="${id}"]`).exists());
      expect(named).toBe(true);
    }
  });

  it("announces an error", async () => {
    const w = mountForm({ view: "register", variant: "panel" });
    const pw = w.findAll('input[type="password"]');
    await w.find('input[type="email"]').setValue("a@b.com");
    await pw[0].setValue("secret123");
    await pw[1].setValue("different");
    await w.find("form").trigger("submit.prevent");
    await Promise.resolve();
    expect(w.get('[role="alert"]').text()).toContain(
      "The two passwords don't match."
    );
  });
});
