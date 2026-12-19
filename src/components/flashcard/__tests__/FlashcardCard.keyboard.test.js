// OPENBRAIN-67: the card was a click-only box. It is a toggle button the
// keyboard can reach, and a screen reader hears only the face that shows.
import { describe, expect, it } from "vitest";
import { mount } from "@vue/test-utils";
import FlashcardCard from "../FlashcardCard.vue";

const card = { id: "c1", front: "Fovea", back: "The centre of the retina." };
const open = (isFlipped = false) =>
  mount(FlashcardCard, {
    props: { card, isFlipped, cardNumber: 1, totalCards: 3 },
  });

describe("FlashcardCard", () => {
  it("flips on Enter or Space once per press", async () => {
    const w = open();
    const button = w.get('[data-testid="flashcard-card"]');
    expect(button.attributes("role")).toBe("button");
    expect(button.attributes("tabindex")).toBe("0");
    expect(button.attributes("aria-pressed")).toBe("false");
    await button.trigger("keydown", { key: "Enter" });
    await button.trigger("keydown", { key: " " });
    await button.trigger("keydown", { key: " ", repeat: true });
    await button.trigger("click");
    expect(w.emitted("flip")).toHaveLength(3);
  });

  it("hides the face that is turned away from screen readers", async () => {
    const w = open(false);
    expect(w.get(".card-face.front").attributes("aria-hidden")).toBe("false");
    expect(w.get(".card-face.back").attributes("aria-hidden")).toBe("true");
    await w.setProps({ isFlipped: true });
    expect(w.get(".card-face.front").attributes("aria-hidden")).toBe("true");
    expect(w.get(".card-face.back").attributes("aria-hidden")).toBe("false");
    expect(
      w.get('[data-testid="flashcard-card"]').attributes("aria-pressed")
    ).toBe("true");
  });

  it.each([
    { change: "card id", first: "c1", next: "c2", number: 1 },
    { change: "position without ids", number: 2 },
  ])(
    "starts on the term when changing $change",
    async ({ first, next, number }) => {
      const w = mount(FlashcardCard, {
        attachTo: document.body,
        props: { card: { ...card, id: first }, cardNumber: 1, totalCards: 3 },
      });
      try {
        const control = w.get('[data-testid="flashcard-card"]').element;
        control.focus();
        const surface = w.get(".flashcard").element;
        await w.setProps({ isFlipped: true });
        expect(w.get(".flashcard.flipped").element).toBe(surface);

        // Reusing the rotated surface would show the next answer while it turns.
        await w.setProps({
          card: { id: next, front: "Iris", back: "The ring around the pupil" },
          cardNumber: number,
          isFlipped: false,
        });
        expect(w.get(".flashcard").element).not.toBe(surface);
        expect(w.find(".flipped").exists()).toBe(false);
        expect(w.get(".front").text()).toContain("Iris");
        expect(w.get(".back").attributes("aria-hidden")).toBe("true");
        expect(document.activeElement).toBe(control);
      } finally {
        w.unmount();
      }
    }
  );
});
