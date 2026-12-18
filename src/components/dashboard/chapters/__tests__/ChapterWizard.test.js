import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { createMemoryHistory, createRouter, RouterView } from "vue-router";
import {
  answerConfirm,
  confirmRequest,
  registerConfirmHost,
} from "@/composables/useConfirm";
import { dismissNotice } from "@/composables/useNotice";
import { authedRequest } from "@/services/api/client";
import { importChapter } from "@/services/api/chapterImport";
import ChapterWizard from "../ChapterWizard.vue";

vi.mock("@/composables/useAuth", () => ({ useAuth: () => ({}) }));
vi.mock("@/services/api/client", () => ({ authedRequest: vi.fn() }));
vi.mock("@/services/api/chapterImport", () => ({ importChapter: vi.fn() }));

let router, wrapper, unregister;

beforeEach(async () => {
  vi.resetAllMocks();
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  authedRequest.mockResolvedValue([{ order_index: 5 }]);
  unregister = registerConfirmHost();
  router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: "/dashboard",
        component: ChapterWizard,
        props: { userId: "creator-1" },
      },
      { path: "/:pathMatch(.*)*", component: { template: "<div />" } },
    ],
  });
  await router.push("/dashboard?section=chapter-wizard");
  wrapper = mount(RouterView, { global: { plugins: [router] } });
  await flushPromises();
});
afterEach(() => {
  wrapper.unmount();
  unregister();
  dismissNotice();
  vi.restoreAllMocks();
});

const shouldWarn = () =>
  !window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
const proceed = () =>
  wrapper.findAll(".wizard-footer button").at(-1).trigger("click");

describe("Chapter wizard with the dashboard router", () => {
  it("an automatically suggested order is not a draft", async () => {
    expect(wrapper.get("#chapter-order").element.value).toBe("6");
    expect(shouldWarn()).toBe(false);
    await router.push("/chapters");
    expect(confirmRequest.value).toBeNull();
  });

  it("keeps details on cancelled section changes and checks links outside the dashboard", async () => {
    await wrapper.get("#chapter-title").setValue("The visual system");
    expect(shouldWarn()).toBe(true);
    const change = router.push("/dashboard?section=chapters");
    await flushPromises();
    expect(confirmRequest.value.cancelLabel).toBe("Keep editing");
    answerConfirm(false);
    await change;
    expect(router.currentRoute.value.query.section).toBe("chapter-wizard");
    expect(wrapper.get("#chapter-title").element.value).toBe(
      "The visual system"
    );
    const leave = router.push("/chapters");
    await flushPromises();
    expect(confirmRequest.value.confirmLabel).toBe("Discard chapter");
    answerConfirm(true);
    await leave;
    expect(router.currentRoute.value.path).toBe("/chapters");
    expect(shouldWarn()).toBe(false);
  });

  it("holds navigation during a save and allows it after the import succeeds", async () => {
    let finish;
    importChapter.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    await wrapper.get("#chapter-title").setValue("Vision");
    await proceed();
    await wrapper.get("#chapter-content").setValue("The visual system.");
    await wrapper.get(".parse-btn").trigger("click");
    await flushPromises();
    await proceed();
    await proceed();
    await wrapper.get(".create-btn").trigger("click");
    expect(importChapter).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "creator-1",
        meta: expect.objectContaining({
          title: "Vision",
          slug: "vision",
          order_index: 6,
        }),
        sections: expect.arrayContaining([
          expect.objectContaining({ paragraphs: expect.any(Array) }),
        ]),
      })
    );
    expect(wrapper.get(".wizard-footer button").element.disabled).toBe(true);
    await router.push("/chapters");
    expect(router.currentRoute.value.query.section).toBe("chapter-wizard");
    finish({ title: "Vision", slug: "vision", order_index: 6 });
    await flushPromises();
    expect(wrapper.get(".success-title").text()).toBe("Chapter created");
    expect(wrapper.getComponent(ChapterWizard).emitted("created")).toHaveLength(
      1
    );
    expect(shouldWarn()).toBe(false);
    await router.push("/chapters");
    expect(router.currentRoute.value.path).toBe("/chapters");
  });
});
