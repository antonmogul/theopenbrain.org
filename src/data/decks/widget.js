// Same slug contract as widget_uploads; older Vue widgets are never live slides.
export const isSlideWidget = (id) =>
  typeof id === "string" && /^upload:[a-z0-9][a-z0-9-]{0,79}$/.test(id);

// Only DeckStage provides this. Previews and gallery cards stay still.
export const DECK_WIDGET = Symbol("deckWidget");
