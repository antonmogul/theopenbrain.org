<script setup>
import { computed, ref, useId } from "vue";
import { publicAsset } from "@/helper/publicAsset.mjs";
import { useRouter } from "vue-router";
import DashboardNavIcon from "./DashboardNavIcon.vue";
import { useAuth } from "@/composables/useAuth";
const props = defineProps({
  navItems: { type: Array, required: true }, // [{ id, label, icon?, count?, soon? }]
  activeSection: { type: String, required: true },
  displayName: { type: String, default: "Reader" },
  email: { type: String, default: "" },
  role: { type: String, default: "" },
  backLabel: { type: String, default: "Back to book" },
  backTo: { type: [String, Object], default: "/" },
  showBack: { type: Boolean, default: true },
  /** A "Sign out" link under the back-link (OPENBRAIN-90: Stuart couldn't
   *  find one on the student or creator dashboard). Off by default so a
   *  sample rail (a Storybook story) can't sign its viewer out; DashboardShell
   *  turns it on. */
  showLogout: { type: Boolean, default: false },
});
const emit = defineEmits(["update:activeSection", "back"]);
const expanded = ref(false);
const toggle = ref(null);
const menuId = useId();

function collapse() {
  if (!expanded.value) return;
  expanded.value = false;
  toggle.value?.focus({ preventScroll: true });
}
function select(id) {
  collapse();
  emit("update:activeSection", id);
}
function leaveMenu(event) {
  if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget))
    expanded.value = false;
}

const router = useRouter();
const { signOut } = useAuth();
async function logOut() {
  // signOut clears the local session even if the server call fails, so
  // leave either way; only log the failure.
  const { error } = (await signOut()) || {};
  if (error) console.warn("[dashboard] server sign-out failed", error);
  router?.push("/");
}
const initials = computed(() => {
  const n = props.displayName || props.email || "?";
  return n
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
});
const metaLine = computed(() =>
  props.role ? props.role.toUpperCase() : props.email
);
</script>

<template>
  <aside class="rail" @keydown.esc="collapse" @focusout="leaveMenu">
    <div class="rail-head">
      <img
        class="rail-wordmark"
        :src="publicAsset('/publicAssets/images/logo.svg')"
        width="139"
        height="47"
        alt="The Open Brain"
      />
      <button
        ref="toggle"
        type="button"
        class="menu-toggle"
        :aria-controls="menuId"
        :aria-expanded="expanded"
        @click="expanded = !expanded"
      >
        {{ expanded ? "Close" : "Menu" }}
        <svg
          width="20"
          height="20"
          viewBox="0 0 20 20"
          stroke="currentColor"
          stroke-width="1.6"
          aria-hidden="true"
        >
          <path
            :d="expanded ? 'M4 4L16 16M4 16L16 4' : 'M1 5H19M1 10H19M1 15H19'"
          />
        </svg>
      </button>
    </div>
    <div :id="menuId" class="rail-menu" :class="{ expanded }">
      <nav
        class="rail-nav"
        :aria-label="role ? role + ' dashboard' : 'Settings'"
      >
        <template v-for="item in navItems" :key="item.id">
          <span v-if="item.group" class="rail-group">{{ item.group }}</span>
          <button
            type="button"
            class="rail-link"
            :class="{ active: activeSection === item.id }"
            :aria-current="activeSection === item.id ? 'page' : undefined"
            @click="select(item.id)"
          >
            <DashboardNavIcon
              v-if="item.icon"
              :name="item.icon"
              class="rail-icon"
            />
            <span class="rail-label">{{ item.label }}</span>
            <span v-if="item.soon" class="rail-soon">· soon</span>
            <span v-else-if="item.count != null" class="rail-count">{{
              item.count
            }}</span>
          </button>
        </template>
      </nav>

      <div class="rail-bottom">
        <slot name="footer">
          <template v-if="showBack">
            <router-link v-if="backTo" :to="backTo" class="rail-back"
              >← {{ backLabel }}</router-link
            >
            <button
              v-else
              type="button"
              class="rail-back"
              @click="$emit('back')"
            >
              ← {{ backLabel }}
            </button>
          </template>
        </slot>
        <slot name="user">
          <div class="rail-user">
            <div class="rail-avatar" aria-hidden="true">{{ initials }}</div>
            <div class="rail-name">{{ displayName }}</div>
            <div
              v-if="metaLine"
              class="rail-meta"
              :class="{ 'rail-meta--email': !role }"
            >
              {{ metaLine }}
            </div>
          </div>
        </slot>

        <button
          v-if="showLogout && !$slots.footer"
          type="button"
          class="rail-back rail-logout"
          @click="logOut"
        >
          <svg
            width="17"
            height="17"
            viewBox="0 0 24 24"
            stroke="currentColor"
            fill="none"
            stroke-width="1.8"
            aria-hidden="true"
          >
            <path d="M10 4H3V20H10M8 12H21M16 7L21 12L16 17" />
          </svg>
          Sign out
        </button>
      </div>
    </div>
  </aside>
</template>

<style scoped>
.rail {
  position: sticky;
  top: 0;
  align-self: start;
  display: flex;
  flex-direction: column;
  height: 100vh;
  height: 100dvh;
  overflow-y: auto;
  padding: 1.75rem 1.125rem 1rem;
  background: rgb(var(--color-paper));
  border-right: 1px solid rgb(var(--color-line));
}
.rail-head,
.menu-toggle,
.rail-link,
.rail-back {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}
.rail-head {
  justify-content: space-between;
  padding: 0 0.75rem 2rem;
}
.rail-wordmark {
  width: 8.7rem;
  height: auto;
}
:global([data-theme="dark"] .rail-wordmark) {
  filter: invert(1);
}
.menu-toggle {
  display: none;
}
.rail-menu {
  display: flex;
  flex-direction: column;
  flex: 1;
  gap: 1.25rem;
}
.rail-nav {
  display: grid;
  gap: 0.125rem;
}
.rail-group,
.rail-meta,
.rail-count,
.rail-soon {
  font: 500 var(--ui-size-11)/1.4 var(--font-mono);
  letter-spacing: 0.09em;
  text-transform: uppercase;
  color: rgb(var(--color-mute));
}
.rail-group {
  padding: 1.125rem 0.875rem 0.375rem;
}
.rail-link,
.rail-back,
.menu-toggle {
  min-height: 2.75rem;
  text-align: left;
  padding: 0.5rem 0.875rem;
  background: transparent;
  border: none;
  cursor: pointer;
  font: 500 var(--ui-size-15)/1.3 var(--font-body);
  color: color-mix(in srgb, rgb(var(--color-ink)) 70%, rgb(var(--color-mute)));
  text-decoration: none;
  transition: background-color 0.15s;
}
.rail-label {
  flex: 1;
}
.rail-icon {
  stroke-width: 1.7;
}
.rail-back:hover,
.menu-toggle:hover,
.rail-link:hover {
  background: rgb(var(--color-ink) / 0.05);
}
.rail-link.active {
  color: rgb(var(--color-ink));
  background: rgb(var(--color-accent) / 0.14);
  box-shadow: inset 3px 0 rgb(var(--color-accent));
  font-weight: 600;
}
.rail-link.active .rail-icon {
  color: color-mix(
    in srgb,
    rgb(var(--color-accent)) 55%,
    rgb(var(--color-ink))
  );
}
.rail-bottom {
  margin-top: auto;
}
.rail-user {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  column-gap: 0.75rem;
  border-top: 1px solid rgb(var(--color-line));
  margin-top: 0.65rem;
  padding: 1.25rem 0.75rem 0.75rem;
}
.rail-avatar {
  grid-row: 1 / 3;
  width: 2.625rem;
  height: 2.625rem;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: rgb(var(--color-accent) / 0.2);
  color: rgb(var(--color-ink));
  font: 600 var(--ui-size-16)/1 var(--font-mono);
}
.rail-name {
  font-weight: 600;
  font-size: var(--ui-size-15);
}
.rail-meta--email {
  text-transform: none;
  letter-spacing: 0;
}
.rail-logout {
  font-size: var(--ui-size-14);
  width: 100%;
}
@media (max-width: 899px) {
  .rail {
    z-index: 10;
    height: auto;
    max-height: 90dvh;
    border: 0;
    border-bottom: 1px solid rgb(var(--color-line));
    padding: 0 1rem;
  }
  .rail-head {
    padding: 0.625rem 0;
    position: sticky;
    top: 0;
    background: rgb(var(--color-paper));
  }
  .rail-wordmark {
    width: 6.75rem;
  }
  .menu-toggle {
    display: flex;
    padding-inline: 0.5rem;
  }
  .rail-menu:not(.expanded) {
    display: none;
  }
  .rail-menu {
    padding-bottom: 0.75rem;
    gap: 0.5rem;
  }
  .rail-nav {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .rail-group {
    grid-column: 1/-1;
    padding: 0.7rem 0.5rem 0.25rem;
  }
  .rail-link {
    padding: 0.5rem;
    gap: 0.5rem;
    font-size: var(--ui-size-14);
  }
  .rail-icon {
    flex: none;
  }
  .rail-user {
    padding: 0.75rem 0.5rem;
  }
  .rail :is(button, a) {
    scroll-margin-top: 4.5rem;
  }
}
</style>
