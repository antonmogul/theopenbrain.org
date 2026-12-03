// A box that opens something on a click is a control: a keyboard has to
// reach it and press it, and a screen reader has to hear "button"
// (OPENBRAIN-67). Shared by BaseCard, ListRow and StatCard.

/** The attributes that make a non-button element behave as one. */
export const pressableAttrs = (on) =>
  on ? { role: "button", tabindex: 0 } : {};

/**
 * Enter or Space on the element itself presses it. A key press inside a
 * control it contains (a button, a link, a field) is that control's.
 */
export function pressOnKey(event, press) {
  if (event.target !== event.currentTarget) return;
  if (event.key !== "Enter" && event.key !== " ") return;
  event.preventDefault();
  press(event);
}
