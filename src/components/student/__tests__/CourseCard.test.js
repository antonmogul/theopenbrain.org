import { describe, expect, it } from "vitest";
import { mount, RouterLinkStub } from "@vue/test-utils";
import CourseCard from "../CourseCard.vue";

describe("CourseCard", () => {
  it("labels each chapter by course progress and preserves the course and chapter number", () => {
    const modules = [
      {},
      { progress: { scroll_position: 20 } },
      { is_completed: true },
    ].map((state, index) => ({
      ...state,
      id: String(index),
      title: "Chapter " + index,
      slug: "chapter-" + index,
      order_index: index,
    }));
    const card = mount(CourseCard, {
      props: {
        enrollment: {
          course: { id: "course", title: "Vision", modules },
          enrolled_at: "2026-09-29T10:00:00Z",
        },
      },
      global: { stubs: { RouterLink: RouterLinkStub } },
    });
    expect(
      card.findAll(".module-action").map((action) => action.text())
    ).toEqual(["Start", "Continue", "Review"]);
    expect(card.getComponent(RouterLinkStub).props("to")).toEqual({
      name: "chapter",
      params: { number: 0, slug: "chapter-0" },
      query: { courseId: "course", resume: "1" },
    });
  });
});
