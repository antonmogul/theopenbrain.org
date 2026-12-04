/*
 * askToConfirm() and notify() (OPENBRAIN-72, D3): the promise a question
 * returns, the queue, the safe answer with no host, and the notice's clock,
 * action and live regions.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";
import { flushPromises, mount } from "@vue/test-utils";
import ConfirmHost from "../ConfirmHost.vue";
import NoticeHost from "../NoticeHost.vue";
import { askToConfirm, confirmRequest } from "@/composables/useConfirm";
import { dismissNotice, notice, notify } from "@/composables/useNotice";

let wrapper;
afterEach(() => {
  wrapper?.unmount();
  wrapper = null;
  dismissNotice();
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

const settle = async () => {
  await nextTick();
  await flushPromises();
};
const button = (label) =>
  [...document.querySelectorAll(".modal-panel button")].find(
    (b) => b.textContent.trim() === label
  );

describe("askToConfirm", () => {
  it("answers no, with a warning, when no host is mounted", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(askToConfirm({ title: "Delete?" })).resolves.toBe(false);
    expect(warn).toHaveBeenCalled();
    expect(confirmRequest.value).toBe(null);
  });

  it("shows the question in the dashboard's dialog and resolves true on confirm", async () => {
    wrapper = mount(ConfirmHost, { attachTo: document.body });
    const answer = askToConfirm({
      title: "Delete version 2.0?",
      message: "This can't be undone.",
      confirmLabel: "Delete version",
    });
    await settle();
    const panel = document.querySelector(".modal-panel");
    expect(panel.getAttribute("role")).toBe("dialog");
    expect(panel.textContent).toContain("Delete version 2.0?");
    expect(panel.textContent).toContain("This can't be undone.");
    // Focus is on Cancel, the safe answer.
    expect(document.activeElement.textContent.trim()).toBe("Cancel");
    button("Delete version").click();
    await expect(answer).resolves.toBe(true);
    await settle();
    expect(document.querySelector(".modal-panel")).toBe(null);
  });

  it.each([
    ["Cancel", () => button("Cancel").click()],
    ["the close button", () => button("✕").click()],
    [
      "Escape",
      () =>
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })),
    ],
    ["the backdrop", () => document.querySelector(".modal-backdrop").click()],
  ])("resolves false on %s", async (_name, act) => {
    wrapper = mount(ConfirmHost, { attachTo: document.body });
    const answer = askToConfirm("Delete this?");
    await settle();
    act();
    await expect(answer).resolves.toBe(false);
  });

  it("asks a second question after the first is answered", async () => {
    wrapper = mount(ConfirmHost, { attachTo: document.body });
    const first = askToConfirm({ title: "First?" });
    const second = askToConfirm({ title: "Second?" });
    await settle();
    expect(document.querySelector(".modal-panel").textContent).toContain(
      "First?"
    );
    button("Cancel").click();
    await expect(first).resolves.toBe(false);
    await settle();
    await settle();
    expect(document.querySelector(".modal-panel").textContent).toContain(
      "Second?"
    );
    button("Confirm").click();
    await expect(second).resolves.toBe(true);
  });

  it("answers no to an open question when the host goes away", async () => {
    wrapper = mount(ConfirmHost, { attachTo: document.body });
    const answer = askToConfirm({ title: "Delete?" });
    await settle();
    wrapper.unmount();
    wrapper = null;
    await expect(answer).resolves.toBe(false);
  });
});

describe("notify", () => {
  const visible = () => document.querySelector("[data-notice]");
  const status = () =>
    document.querySelector("[data-notice-status]").textContent.trim();
  const alertText = () =>
    document.querySelector("[data-notice-alert]").textContent.trim();

  it("shows a notice, reads it out politely and removes it after 6 s", async () => {
    vi.useFakeTimers();
    wrapper = mount(NoticeHost, { attachTo: document.body });
    notify("Link copied.");
    await nextTick();
    expect(visible().textContent).toContain("Link copied.");
    expect(status()).toBe("Link copied.");
    expect(alertText()).toBe("");
    vi.advanceTimersByTime(5999);
    await nextTick();
    expect(visible()).not.toBe(null);
    vi.advanceTimersByTime(2);
    await nextTick();
    expect(visible()).toBe(null);
    expect(status()).toBe("");
  });

  it("keeps an error until it is dismissed, and announces it as an alert", async () => {
    vi.useFakeTimers();
    wrapper = mount(NoticeHost, { attachTo: document.body });
    notify("The version wasn't deleted. Try again.", { error: true });
    await nextTick();
    expect(alertText()).toBe("The version wasn't deleted. Try again.");
    expect(status()).toBe("");
    expect(visible().classList.contains("is-error")).toBe(true);
    vi.advanceTimersByTime(60000);
    await nextTick();
    expect(visible()).not.toBe(null);
    visible().querySelector('[aria-label="Dismiss"]').click();
    await nextTick();
    expect(visible()).toBe(null);
  });

  it("stops the clock while the pointer or the keyboard is on the notice", async () => {
    vi.useFakeTimers();
    wrapper = mount(NoticeHost, { attachTo: document.body });
    notify("Saved.");
    await nextTick();
    visible().dispatchEvent(new Event("mouseenter"));
    vi.advanceTimersByTime(20000);
    await nextTick();
    expect(visible()).not.toBe(null);
    visible().dispatchEvent(new Event("mouseleave"));
    vi.advanceTimersByTime(6001);
    await nextTick();
    expect(visible()).toBe(null);
  });

  it("runs the action once and closes; a newer notice replaces an older one", async () => {
    vi.useFakeTimers();
    wrapper = mount(NoticeHost, { attachTo: document.body });
    const run = vi.fn();
    notify("First.");
    notify("Slide deleted.", { action: { label: "Undo", run } });
    await nextTick();
    expect(visible().textContent).not.toContain("First.");
    vi.advanceTimersByTime(9000); // an action gets 10 s
    await nextTick();
    const undo = visible().querySelector(".notice-action");
    expect(undo.textContent.trim()).toBe("Undo");
    undo.click();
    await nextTick();
    expect(run).toHaveBeenCalledTimes(1);
    expect(visible()).toBe(null);
  });

  it("says so when the action fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    wrapper = mount(NoticeHost, { attachTo: document.body });
    notify("Slide deleted.", {
      action: { label: "Undo", run: () => Promise.reject(new Error("500")) },
    });
    await nextTick();
    visible().querySelector(".notice-action").click();
    await settle();
    expect(notice.value.error).toBe(true);
    expect(visible().textContent).not.toContain("500");
  });

  it("a dismiss handle only closes its own notice", async () => {
    const closeFirst = notify("First.");
    notify("Second.");
    closeFirst();
    expect(notice.value.message).toBe("Second.");
  });
});
