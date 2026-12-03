// OPENBRAIN-67: the page a password reset link ends on.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";

const state = vi.hoisted(() => ({ hash: "", complete: null }));
vi.mock("vue-router", () => ({ useRoute: () => ({ hash: state.hash }) }));
vi.mock("@/utils/authHelpers", async (importOriginal) => ({
  ...(await importOriginal()),
  completeRecoveryREST: (...args) => state.complete(...args),
}));
import ResetPasswordView from "../ResetPasswordView.vue";

const GOOD =
  "#access_token=tok-a&expires_in=3600&refresh_token=tok-r&type=recovery";

async function fill(w, first, second = first) {
  const [a, b] = w.findAll('input[type="password"]');
  await a.setValue(first);
  await b.setValue(second);
  await w.get("form").trigger("submit");
  await flushPromises();
}

beforeEach(() => {
  state.hash = GOOD;
  state.complete = vi.fn().mockResolvedValue({ data: {}, error: null });
});

describe("ResetPasswordView", () => {
  it("saves the new password with the link's token and says so", async () => {
    const w = mount(ResetPasswordView);
    expect(w.get("h1").text()).toBe("Choose a new password");
    // Enter in either field submits: the button is the form's submit button.
    expect(w.get("form button").attributes("type")).toBe("submit");

    await fill(w, "a new password");
    expect(state.complete).toHaveBeenCalledWith(
      expect.objectContaining({ accessToken: "tok-a", refreshToken: "tok-r" }),
      "a new password"
    );
    expect(w.get("h1").text()).toBe("Your password is changed");
    expect(w.get("a").attributes("href")).toBe("/chapters");
  });

  it("checks the two entries before sending anything", async () => {
    const w = mount(ResetPasswordView);
    await fill(w, "short");
    expect(w.get('[role="alert"]').text()).toContain("at least 8");
    await fill(w, "long enough", "long enoguh");
    expect(w.get('[role="alert"]').text()).toContain("don't match");
    expect(state.complete).not.toHaveBeenCalled();
  });

  it("keeps the form when the save fails, so it can be tried again", async () => {
    state.complete.mockResolvedValue({
      data: null,
      error: { message: "Failed to fetch" },
    });
    const w = mount(ResetPasswordView);
    await fill(w, "a new password");
    expect(w.get('[role="alert"]').text()).toContain("didn't save");
    expect(w.get('[role="alert"]').text()).not.toContain("Failed to fetch");
    expect(w.find("form").exists()).toBe(true);
  });

  it("says the link no longer works when the token is refused", async () => {
    state.complete.mockResolvedValue({
      data: null,
      error: { status: 401, message: "invalid JWT" },
    });
    const w = mount(ResetPasswordView);
    await fill(w, "a new password");
    expect(w.get("h1").text()).toBe("This link no longer works");
    expect(w.find("form").exists()).toBe(false);
  });

  it("explains a stale link and the page opened with no link", () => {
    state.hash = "#error=access_denied&error_code=otp_expired";
    let w = mount(ResetPasswordView);
    expect(w.get("h1").text()).toBe("This link no longer works");
    expect(w.text()).toContain("Forgot password?");

    state.hash = "";
    w = mount(ResetPasswordView);
    expect(w.get("h1").text()).toBe("Reset your password");
    expect(w.find("form").exists()).toBe(false);
  });

  it("takes the token out of the address bar", () => {
    window.location.hash = GOOD;
    const replace = vi.spyOn(window.history, "replaceState");
    mount(ResetPasswordView);
    expect(replace).toHaveBeenCalledTimes(1);
    const url = replace.mock.calls[0][2];
    expect(url).toBe(window.location.pathname + window.location.search);
    expect(url).not.toContain("access_token");
    replace.mockRestore();
    window.location.hash = "";
  });

  it("leaves the address alone when it carries no token", () => {
    const replace = vi.spyOn(window.history, "replaceState");
    mount(ResetPasswordView);
    expect(replace).not.toHaveBeenCalled();
    replace.mockRestore();
  });
});
