<script setup>
// The one toast behind notify() (OPENBRAIN-72): mounted once, in App.vue. It
// is the ink toast the dashboard, the deck list and the editors each drew for
// themselves. See src/composables/useNotice.js.
import { inject, onBeforeUnmount, watch } from "vue";
import { routeLocationKey } from "vue-router";
import { dismissNotice, notice, notify } from "@/composables/useNotice.js";

let timer;
function startClock() {
  clearTimeout(timer);
  const showing = notice.value;
  if (!showing?.duration) return;
  timer = setTimeout(() => {
    if (notice.value?.id === showing.id) dismissNotice();
  }, showing.duration);
}
const stopClock = () => clearTimeout(timer);
watch(notice, startClock, { immediate: true });
onBeforeUnmount(stopClock);

// An error waits to be dismissed, but not on a page it is not about. (No
// router in a story or a bare mount: then there is no page to change.)
const route = inject(routeLocationKey, null);
if (route)
  watch(
    () => route.path,
    () => notice.value?.error && dismissNotice()
  );

async function runAction() {
  const action = notice.value?.action;
  dismissNotice();
  if (!action) return;
  try {
    await action.run();
  } catch (err) {
    console.error("Notice action failed:", err);
    notify("That didn't work. Try again.", { error: true });
  }
}
</script>

<template>
  <!-- Read out through live regions that are always there (one polite, one
       for errors); the buttons stay reachable in the visible toast. -->
  <p class="sr-only" role="status" aria-live="polite" data-notice-status>
    {{ notice && !notice.error ? notice.message : "" }}
  </p>
  <p class="sr-only" role="alert" data-notice-alert>
    {{ notice?.error ? notice.message : "" }}
  </p>
  <div
    v-if="notice"
    class="notice"
    :class="{ 'is-error': notice.error }"
    data-notice
    @mouseenter="stopClock"
    @mouseleave="startClock"
    @focusin="stopClock"
    @focusout="startClock"
  >
    <svg
      v-if="notice.error"
      class="notice-icon"
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="12" cy="12" r="10" />
      <line x1="12" y1="7" x2="12" y2="13" />
      <line x1="12" y1="17" x2="12.01" y2="17" />
    </svg>
    <span class="notice-text" aria-hidden="true">{{ notice.message }}</span>
    <button
      v-if="notice.action"
      type="button"
      class="notice-action"
      @click="runAction"
    >
      {{ notice.action.label }}
    </button>
    <button
      type="button"
      class="notice-close"
      aria-label="Dismiss"
      @click="dismissNotice"
    >
      &times;
    </button>
  </div>
</template>

<style scoped>
/* Above the dialogs (z 50): a notice raised from inside one must show. It
   keeps clear of the reader's timeline dock and a phone's home bar. */
.notice {
  position: fixed;
  left: 50%;
  bottom: calc(
    24px + var(--reader-timeline-h, 0px) + env(safe-area-inset-bottom, 0px)
  );
  z-index: 60;
  display: flex;
  align-items: center;
  gap: 8px;
  width: max-content;
  max-width: min(560px, calc(100vw - 32px));
  padding: 6px 6px 6px 16px;
  transform: translateX(-50%);
  border-radius: var(--radius-control);
  background: rgb(var(--color-ink));
  color: rgb(var(--color-paper));
  font-family: var(--font-ui);
  font-size: var(--ui-size-14);
  line-height: 1.4;
  box-shadow: 0 8px 24px rgb(var(--color-ink) / 0.2);
}
/* An error keeps the ink ground (paper on ink reads at any accent) and is
   marked by an accent edge and an icon, not by colour alone. */
.notice.is-error {
  border-left: 4px solid rgb(var(--color-accent));
}
.notice-icon {
  flex: none;
  color: rgb(var(--color-accent));
}
.notice-text {
  min-width: 0;
  padding: 4px 4px 4px 0;
  overflow-wrap: anywhere;
}
.notice button {
  flex: none;
  min-width: 32px;
  min-height: 32px;
  border: 0;
  border-radius: var(--radius-control);
  background: none;
  color: inherit;
  cursor: pointer;
}
.notice button:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: -2px;
}
.notice-action {
  padding: 0 8px;
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  text-decoration: underline;
  text-underline-offset: 3px;
}
.notice-close {
  font-size: var(--ui-size-18);
  line-height: 1;
}
</style>
