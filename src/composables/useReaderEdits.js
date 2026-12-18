import { computed, onBeforeUnmount, ref, shallowReactive, watch } from "vue";
import { askToConfirm } from "@/composables/useConfirm";

// A creator can leave several independent inline editors open as they
// scroll. One guard covers the whole reader, including "Done" and switching
// chapters. Ordinary readers never get a beforeunload listener.
export function useReaderEdits() {
  const changed = shallowReactive(new Set());
  const count = computed(() => changed.size);
  const saving = ref(false);
  function report(id, dirty) {
    if (dirty) changed.add(id);
    else changed.delete(id);
  }
  function warn(event) {
    event.preventDefault();
    event.returnValue = "";
  }
  const remove = () => window.removeEventListener("beforeunload", warn);
  watch(
    () => !!count.value || saving.value,
    (needed) => {
      if (needed) window.addEventListener("beforeunload", warn);
      else remove();
    },
    { flush: "sync" }
  );
  onBeforeUnmount(remove);
  function canLeave() {
    if (saving.value) return false;
    if (!count.value) return true;
    return confirmDiscard(count.value);
  }
  return { report, count, saving, canLeave };
}

export function confirmDiscard(count = 1) {
  return askToConfirm({
    title: "Discard unsaved changes?",
    message:
      count === 1
        ? "One edit has not been saved to this chapter."
        : `${count} edits have not been saved to this chapter.`,
    confirmLabel: "Discard changes",
    cancelLabel: "Keep editing",
    variant: "warn",
  });
}
