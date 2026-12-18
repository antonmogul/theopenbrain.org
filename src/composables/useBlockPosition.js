import { nextTick, shallowRef } from "vue";
import { blockPositions, dropPosition } from "@/editor/blockOrder";

// Drag and the keyboard/touch position dialog use the same set of allowed
// destinations, published-chapter check, write and single history entry.
export function useBlockPosition(
  ed,
  { writing, whenLive, attempt, showToast, excerpt }
) {
  const position = shallowRef(null);
  const rowsOf = (id) => ed.paragraphsBySection.value.get(id) || [];
  function describe(row, section, index) {
    if (writing.value || ed.saving.value) return;
    const options = blockPositions(rowsOf(section.id), row.id).map(
      ({ row, index }) => ({
        id: row.id,
        index,
        label: excerpt(row),
      })
    );
    if (!options.length) return;
    return {
      id: row.id,
      index,
      sectionId: section.id,
      section: section.title,
      options,
    };
  }
  function choose(row, section, index) {
    position.value = describe(row, section, index) ?? null;
  }
  function place(source, index) {
    if (
      !source ||
      source.index === index ||
      !source.options.some((o) => o.index === index)
    )
      return;
    whenLive(async () => {
      const rows = rowsOf(source.sectionId);
      if (source.options.some((o) => rows[o.index]?.id !== o.id)) {
        showToast("The order changed. Choose the position again.", {
          error: true,
        });
        return;
      }
      const moved = await attempt(
        () => ed.moveParagraphTo(source.id, index),
        `Moved to position ${index + 1}.`
      );
      if (!moved) return;
      await nextTick();
      const block = document.getElementById(`block-${source.id}`);
      block
        ?.querySelector('[data-tool="position"]')
        ?.focus({ preventScroll: true });
      block?.scrollIntoView?.({ block: "nearest", behavior: "instant" });
    });
  }
  async function confirmPosition(index) {
    const source = position.value;
    position.value = null;
    await nextTick();
    place(source, index);
  }

  // Only touch the drag marker on pointer movement. A reactive dragover
  // would re-render hundreds of paragraph toolbars every few milliseconds.
  let moving;
  let marker;
  function clearMarker() {
    if (marker) delete marker.dataset.dropEdge;
    marker = null;
  }
  function endDrag() {
    clearMarker();
    if (moving) delete moving.handle.dataset.dragging;
    moving = null;
  }
  function startDrag(event, row, section, index) {
    const source = describe(row, section, index);
    if (!source || !event.dataTransfer) return event.preventDefault();
    const handle = event.currentTarget;
    moving = { source, handle };
    handle.dataset.dragging = "true";
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("application/x-openbrain-block", "move");
  }
  function over(event) {
    if (!moving) return;
    const { source } = moving;
    const target = event.target.closest?.("[data-block-id]");
    const option = source.options.find((o) => o.id === target?.dataset.blockId);
    if (
      !option ||
      target.closest("[data-section-id]")?.dataset.sectionId !==
        source.sectionId
    )
      return clearMarker();
    const bounds = target.getBoundingClientRect();
    const below = event.clientY > bounds.top + bounds.height / 2;
    const index = dropPosition(source.index, option.index, below);
    if (index === source.index) return clearMarker();
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
    if (marker !== target) clearMarker();
    marker = target;
    target.dataset.dropEdge = below ? "after" : "before";
    return index;
  }
  function drop(event) {
    if (!moving) return;
    const { source } = moving;
    const index = over(event);
    endDrag();
    if (index !== undefined) place(source, index);
  }
  return { position, choose, confirmPosition, startDrag, over, drop, endDrag };
}
