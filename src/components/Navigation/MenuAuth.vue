<script setup>
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { useAuthStore } from "@/stores/auth";
import { useAuth } from "@/composables/useAuth";
import AuthForm from "@/components/Navigation/AuthForm.vue";
import { useDialogFocus } from "@/composables/useDialogFocus.js";
const router = useRouter();
const authStore = useAuthStore();
const { signOut, isAuthenticated, user, userRole } = useAuth();

// The login/register/forgot forms + validation + auth calls live in the shared
// AuthForm (audit #19). This panel owns the surrounding chrome, the
// authenticated/account view, logout, and the post-login behavior (show a
// success note then auto-close).

const closeAuth = () => {
  authStore.closeAuth();
};

// The panel is a dialog (OPENBRAIN-72). It had no Close button and did not
// hear Escape: the only way out was a click on the page behind it, and on a
// phone the panel covers the whole page, so there was none. Focus goes to
// the first field when it opens and back to what opened it when it closes.
const panel = ref(null);
const closeButton = ref(null);
useDialogFocus(
  () => authStore.activeAuth,
  () => panel.value?.querySelector("input:not([disabled])") || closeButton.value
);
function onKeydown(event) {
  if (event.key === "Escape" && !event.defaultPrevented) closeAuth();
}
watch(
  () => authStore.activeAuth,
  (open) =>
    open
      ? document.addEventListener("keydown", onKeydown)
      : document.removeEventListener("keydown", onKeydown),
  { immediate: true }
);
onBeforeUnmount(() => document.removeEventListener("keydown", onKeydown));

// Preserve MenuAuth's original post-login behavior: success note then close.
const onAuthLogin = () => {
  authStore.setSuccess("You are signed in.");
  setTimeout(() => {
    authStore.closeAuth();
  }, 1500);
};

const goToDashboard = () => {
  authStore.closeAuth();

  // Route to the correct dashboard based on role
  const role = userRole.value;
  let target = "/dashboard";
  if (role === "student") target = "/student";
  else if (role === "professor") target = "/professor";

  router.push(target).catch((err) => {
    console.error("Navigation error:", err);
  });
};

const handleLogout = async () => {
  authStore.setLoading(true);
  const { error } = await signOut();
  authStore.setLoading(false);

  if (error) {
    authStore.setError(error.message);
  } else {
    authStore.setSuccess("You are signed out.");
  }
};

const viewTitle = computed(() => {
  if (isAuthenticated.value) return "Account";
  switch (authStore.authView) {
    case "login":
      return "Sign in";
    case "forgot":
      return "Reset password";
    default:
      return "Create account";
  }
});
</script>

<template>
  <div>
    <!-- Backdrop overlay - click to close -->
    <div
      v-if="authStore.activeAuth"
      class="fixed inset-0 z-[55] cursor-pointer"
      @click="closeAuth()"
    />

    <!-- Auth Panel -->
    <!-- Closed = zero width, so it must also leave the tab order and the
         accessibility tree (its Sign out / Dashboard buttons were reachable
         while invisible), and drop its border (the 1px line down the left
         edge of every page) — OPENBRAIN-56. -->
    <div
      ref="panel"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-panel-title"
      class="fixed h-screen bg-dark text-white overflow-y-scroll overflow-x-hidden overscroll-contain scrollbar top-0 left-0 z-[56] text-medium duration-300"
      :class="[
        authStore.activeAuth
          ? 'w-full md:max-w-[480px] xl:w-[50vw] xl:max-w-none ml-0 border-r border-violet/90'
          : 'w-[0]',
      ]"
      :inert="!authStore.activeAuth"
      :aria-hidden="authStore.activeAuth ? undefined : 'true'"
    >
      <button
        ref="closeButton"
        type="button"
        class="auth-close"
        aria-label="Close"
        @click="closeAuth()"
      >
        <span aria-hidden="true">&times;</span>
      </button>
      <div class="px-8 xl:px-24 pt-12 pb-56 w-full max-w-[800px]">
        <div class="font-sans">
          <h2 id="auth-panel-title" class="text-white">{{ viewTitle }}</h2>

          <!-- Authenticated View -->
          <section v-if="isAuthenticated" class="pb-8">
            <p class="text-base pb-4">
              Signed in as:
              <span class="text-violet">{{ user?.email }}</span>
            </p>
            <p v-if="userRole" class="text-base pb-6">
              Role:
              <span
                class="inline-block px-3 py-1 text-sm font-mono uppercase ml-2"
                :class="{
                  'bg-violet/20 text-violet': userRole === 'creator',
                  'bg-blue-500/20 text-blue-400': userRole === 'professor',
                  'bg-green-500/20 text-green-400': userRole === 'student',
                }"
              >
                {{ userRole }}
              </span>
            </p>
            <div class="flex gap-4">
              <button
                @click="goToDashboard"
                class="uppercase bg-violet text-white border border-violet font-mono px-6 py-2 hover:bg-white hover:text-black hover:border-white"
              >
                Dashboard
              </button>
              <button
                @click="handleLogout"
                :disabled="authStore.authLoading"
                class="uppercase bg-transparent text-white border border-light font-mono px-6 py-2 hover:bg-white hover:text-black hover:border-white disabled:opacity-50 disabled:pointer-events-none"
              >
                {{ authStore.authLoading ? "..." : "Sign out" }}
              </button>
            </div>
          </section>

          <!-- Login / Register / Forgot forms (shared AuthForm) -->
          <AuthForm
            v-else-if="authStore.activeAuth"
            variant="panel"
            :view="authStore.authView"
            @set-view="authStore.setView"
            @login-success="onAuthLogin"
          />
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* Close: the panel's top right corner, 44px to press. */
.auth-close {
  position: absolute;
  top: 12px;
  right: 12px;
  z-index: 1;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border: 0;
  background: transparent;
  color: #fff;
  font-size: var(--ui-size-20);
  line-height: 1;
  cursor: pointer;
}
.auth-close:hover {
  color: rgb(var(--color-accent));
}
.auth-close:focus-visible {
  outline: 2px solid #fff;
  outline-offset: -4px;
}

section {
  display: block;
  padding-bottom: 2.5rem;
  min-height: unset;
}

h2 {
  padding-bottom: 1.875rem;
}
</style>
