<script setup>
// Unified 2-column dashboard frame: sticky light rail + scrollable content.
// Owns per-role accent via [data-accent] on its root, and the responsive grid
// (settings uses it too). Forwards rail props + re-emits its events.
import { computed, ref, watch } from "vue";
import DashboardRail from "./DashboardRail.vue";
const content = ref(null);
const props = defineProps({
  navItems: { type: Array, required: true },
  activeSection: { type: String, required: true },
  displayName: { type: String, default: "Reader" },
  email: { type: String, default: "" },
  role: { type: String, default: "" },
  accent: { type: String, default: "magenta" }, // magenta | teal | amber | mono
  backLabel: { type: String, default: "Back to book" },
  backTo: { type: [String, Object], default: "/" },
  showBack: { type: Boolean, default: true },
  /** The rail's Sign out (OPENBRAIN-90); a real dashboard always has one. */
  showLogout: { type: Boolean, default: true },
});
defineEmits(["update:activeSection", "back"]);
// magenta is the :root default — emit no attribute for it. Computed so an
// accent that arrives later (settings reads it from the loaded profile) applies.
const accentAttr = computed(() =>
  props.accent === "magenta" ? null : props.accent
);
const currentItem = computed(() =>
  props.navItems.find(
    (item) =>
      item.id === props.activeSection ||
      item.sections?.includes(props.activeSection)
  )
);
// Settings uses scroll-spy, so only move focus for page changes.
watch(
  () => props.activeSection,
  () => {
    if (props.role) content.value?.focus({ preventScroll: true });
  },
  { flush: "post" }
);
</script>

<template>
  <div class="shell" :data-accent="accentAttr">
    <div class="shell-layout">
      <DashboardRail
        :nav-items="navItems"
        :active-section="currentItem?.id || activeSection"
        :display-name="displayName"
        :email="email"
        :role="role"
        :back-label="backLabel"
        :back-to="backTo"
        :show-back="showBack"
        :show-logout="showLogout"
        @update:active-section="$emit('update:activeSection', $event)"
        @back="$emit('back')"
      >
        <template v-if="$slots.user" #user><slot name="user" /></template>
        <template v-if="$slots.footer" #footer><slot name="footer" /></template>
      </DashboardRail>
      <main
        ref="content"
        class="shell-content"
        tabindex="-1"
        :aria-label="currentItem?.label || role || 'Settings'"
      >
        <h1 class="shell-title">
          {{ role ? role + " dashboard" : "Settings" }}
        </h1>
        <slot />
      </main>
    </div>
  </div>
</template>

<style scoped>
.shell {
  background: rgb(var(--color-bg));
  color: rgb(var(--color-ink));
  font: var(--ui-size-16)/1.5 var(--font-body);
  letter-spacing: normal;
  /* Automatic hyphenation belongs to the book, not short navigation labels. */
  hyphens: manual;
  overflow-wrap: anywhere;
  min-height: 100vh;
}
/* Reader headings carry book-specific padding in index.css. */
.shell :deep(:where(h1, h2, h3)) {
  padding-block: 0;
}
.shell-layout {
  display: grid;
  grid-template-columns: clamp(15rem, 19vw, 17.5rem) minmax(0, 1fr);
  max-width: 108rem;
  margin: auto;
  min-height: 100vh;
}
.shell-content {
  min-width: 0;
  padding: clamp(2rem, 3.5vw, 4rem) clamp(1.5rem, 4vw, 5rem) 6rem;
  outline: none;
}
.shell-title {
  position: absolute;
  margin: 0;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
.shell :deep(:is(a, button, [role="button"]):focus-visible) {
  outline: 2px solid rgb(var(--color-ink));
  outline-offset: 3px;
}
@media (max-width: 899px) {
  .shell-layout {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto 1fr;
  }
  .shell-content {
    padding: 1.5rem clamp(1rem, 4vw, 2rem) 4rem;
  }
  .shell-content :deep(*) {
    scroll-margin-top: 5rem;
  }
}
</style>
