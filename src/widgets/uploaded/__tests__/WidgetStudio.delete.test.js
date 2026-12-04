/*
 * Deleting an uploaded widget (OPENBRAIN-72, D3 / D11): the dashboard's own
 * dialog asks, naming the chapters that use it; a failure is said in plain
 * words. No browser confirm, and no unhandled rejection.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";

vi.mock("@/services/api/client", async (original) => ({
  ...(await original()),
  authedRequest: vi.fn(),
}));
vi.mock("@/composables/useConfirm", () => ({ askToConfirm: vi.fn() }));

import { authedRequest } from "@/services/api/client";
import { askToConfirm } from "@/composables/useConfirm";
import { dismissNotice, notice } from "@/composables/useNotice";
import WidgetStudio from "../WidgetStudio.vue";
import { deleteWarning } from "../useUploadedWidgets";

const ROW = {
  id: "u1",
  slug: "loewi",
  title: "Loewi's two hearts",
  status: "published",
  checks: [],
  updated_at: "2026-11-01T10:00:00Z",
};
const usage = new Map([
  [
    "upload:loewi",
    [
      { chapter: "Foundations of Neuroscience", where: "text" },
      { chapter: "Foundations of Neuroscience", where: "panel" },
      { chapter: "The Retina", where: "text" },
    ],
  ],
]);

let wrapper;
const deletes = () =>
  authedRequest.mock.calls.filter((c) => c[1]?.method === "DELETE");
async function mountStudio(props = {}) {
  wrapper = mount(WidgetStudio, {
    props,
    global: { stubs: { ScaledFrame: true } },
  });
  await flushPromises();
  return wrapper.findAll("button").find((b) => b.text() === "Delete");
}

beforeEach(() => {
  vi.clearAllMocks();
  dismissNotice();
  authedRequest.mockImplementation((endpoint, options) =>
    Promise.resolve(options?.method ? [] : [ROW])
  );
});
afterEach(() => wrapper?.unmount());

describe("deleteWarning", () => {
  it("names the chapters once each", () => {
    expect(deleteWarning(usage, "loewi")).toBe(
      "Foundations of Neuroscience and The Retina use it and will show it as unavailable. This can't be undone."
    );
    expect(
      deleteWarning(new Map([["upload:x", [{ chapter: "The Retina" }]]]), "x")
    ).toBe(
      "The Retina uses it and will show it as unavailable. This can't be undone."
    );
  });
  it("says when no chapter uses it, and stays general when it can't tell", () => {
    expect(deleteWarning(new Map(), "loewi")).toBe(
      "No chapter uses it. This can't be undone."
    );
    expect(deleteWarning(null, "loewi")).toBe(
      "Chapters that use it will show it as unavailable."
    );
  });
});

describe("WidgetStudio delete", () => {
  it("asks in the dashboard's dialog and deletes on yes", async () => {
    const confirm = vi.spyOn(window, "confirm");
    askToConfirm.mockResolvedValue(true);
    const del = await mountStudio({ usage });

    await del.trigger("click");
    await flushPromises();

    expect(confirm).not.toHaveBeenCalled();
    expect(askToConfirm).toHaveBeenCalledWith({
      title: "Delete “Loewi's two hearts”?",
      message: deleteWarning(usage, "loewi"),
      confirmLabel: "Delete widget",
    });
    expect(deletes().map((c) => c[0])).toEqual([
      "widget_uploads?slug=eq.loewi",
    ]);
  });

  it("deletes nothing when the answer is no", async () => {
    askToConfirm.mockResolvedValue(false);
    const del = await mountStudio();
    await del.trigger("click");
    await flushPromises();
    expect(deletes()).toEqual([]);
  });

  it("says so when the delete fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    askToConfirm.mockResolvedValue(true);
    const del = await mountStudio();
    authedRequest.mockRejectedValueOnce(new Error("API Error 500: {}"));

    await del.trigger("click");
    await flushPromises();

    expect(notice.value).toMatchObject({
      error: true,
      message: "“Loewi's two hearts” wasn't deleted. Try again.",
    });
  });

  it("says so when publishing or unpublishing fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await mountStudio();
    authedRequest.mockRejectedValueOnce(new Error("API Error 403: {}"));
    await wrapper
      .findAll("button")
      .find((b) => b.text() === "Unpublish")
      .trigger("click");
    await flushPromises();
    expect(notice.value).toMatchObject({
      error: true,
      message: "“Loewi's two hearts” wasn't unpublished. Try again.",
    });
  });
});
