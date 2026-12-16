<script setup>
// Shared auth form (login / register / forgot) extracted from NavDrawer.vue and
// MenuAuth.vue (audit #19). Both parents previously duplicated the same three
// forms + validation, which had drifted (different copy, same logic). This is
// the single source of truth for the form markup, validation, and the
// signIn / signUp / resetPassword calls. Parents control which view shows
// (via authStore.authView) and own their surrounding chrome + post-success
// behavior, reacting to the success events this component emits.
//
// `variant` swaps the visual skin so each parent keeps its identity:
//   - "drawer"  -> token-driven styling used inside NavDrawer
//   - "panel"   -> Tailwind dark/violet styling used inside MenuAuth
//
// Validation reconciliation (drift unified to the stricter / clearer copy):
//   - empty fields:     "Please fill in all fields"   (was NavDrawer:
//                       "Please enter your email and password")
//   - password mismatch:"Passwords do not match"       (was NavDrawer:
//                       "Passwords don't match")
//   - min length:       ">= 6 chars" — identical in both, preserved.
//   - forgot empty:     "Please enter your email" — identical in both.
import { ref, watch } from "vue";
import { useAuthStore } from "@/stores/auth";
import { useAuth } from "@/composables/useAuth";
import { MIN_PASSWORD, passwordProblem } from "@/utils/passwordRecovery";

import { useRouter } from "vue-router";
import { apiRequest } from "@/services/api/client";
const router = useRouter();
const name = ref("");
const accepted = ref(false);
const ageConfirmed = ref(false);
const rules = ref(null);
const props = defineProps({
  redirectAfterSignup: { type: Boolean, default: true },
  // Which form to render. Mirrors authStore.authView so parents stay in control.
  view: {
    type: String,
    default: "login",
    validator: (v) => ["login", "register", "forgot"].includes(v),
  },
  // Visual skin: "drawer" (NavDrawer tokens) or "panel" (MenuAuth Tailwind).
  variant: {
    type: String,
    default: "drawer",
    validator: (v) => ["drawer", "panel"].includes(v),
  },
});

const emit = defineEmits([
  "login-success",
  "register-success",
  "forgot-success",
  "set-view",
]);

const authStore = useAuthStore();
const { signIn, signUp, resetPassword } = useAuth();

const email = ref("");
const password = ref("");
const confirmPassword = ref("");

// Reset fields + clear messages whenever the active view changes (mirrors the
// watch that previously lived in MenuAuth; NavDrawer reset on submit/close).
watch(
  () => props.view,
  async (view, old, cleanup) => {
    resetFields();
    if (old !== undefined) authStore.clearMessages();
    rules.value = null;
    if (view !== "register") return;
    let current = true;
    cleanup(() => (current = false));
    try {
      const [row] = await apiRequest("signup_settings", { cache: "no-store" });
      if (!row?.policy_version) throw new Error();
      if (current) rules.value = row;
    } catch {
      if (current)
        authStore.setError(
          "Couldn’t load account requirements. Reopen this form to retry."
        );
    }
  },
  { immediate: true }
);

function resetFields() {
  name.value = "";
  accepted.value = ageConfirmed.value = false;
  email.value = "";
  password.value = "";
  confirmPassword.value = "";
}

async function handleLogin() {
  if (!email.value || !password.value) {
    authStore.setError("Please fill in all fields");
    return;
  }
  authStore.setLoading(true);
  const { error } = await signIn(email.value, password.value);
  authStore.setLoading(false);
  if (error) {
    authStore.setError(error.message || "We couldn't sign you in. Try again.");
    return;
  }
  emit("login-success");
}

async function handleRegister() {
  if (!email.value || !password.value) {
    authStore.setError("Please fill in all fields");
    return;
  }
  // One rule for a new password wherever it is typed (A5): sign-up took 6
  // characters while Settings and the reset page asked for 8.
  const problem = passwordProblem(password.value, confirmPassword.value);
  if (problem) {
    authStore.setError(problem);
    return;
  }
  if (
    !rules.value ||
    !name.value.trim() ||
    !accepted.value ||
    (rules.value.min_signup_age && !ageConfirmed.value)
  ) {
    authStore.setError("Complete the account requirements first.");
    return;
  }
  authStore.setLoading(true);
  const { data, error } = await signUp(email.value, password.value, {
    full_name: name.value.trim(),
    terms: true,
    privacy: true,
    policy_version: rules.value.policy_version,
    age: rules.value.min_signup_age,
  });
  authStore.setLoading(false);
  if (error) {
    authStore.setError(
      error.message || "Your account wasn't created. Try again."
    );
    return;
  }
  // Supabase returns a session straight away when email confirmation is off
  // (the current project setting); only ask for the email when it didn't.
  authStore.setSuccess(
    data?.session
      ? "Account created. You're signed in."
      : "Check your email to confirm your account"
  );
  resetFields();
  emit("register-success");
  if (data?.session) {
    authStore.closeAuth();
    if (props.redirectAfterSignup) router?.push("/student?setup=1");
  }
}

async function handleForgot() {
  if (!email.value) {
    authStore.setError("Please enter your email");
    return;
  }
  authStore.setLoading(true);
  const { error } = await resetPassword(email.value);
  authStore.setLoading(false);
  if (error) {
    authStore.setError(error.message || "Couldn't send reset link");
    return;
  }
  authStore.setSuccess("Check your email for password reset instructions");
  emit("forgot-success");
}
</script>

<template>
  <div
    v-if="view === 'register'"
    :class="variant === 'drawer' ? 'af-drawer' : 'af-panel'"
  >
    <!-- Register -->
    <form class="auth-form" @submit.prevent="handleRegister">
      <strong>1 of 3 · Account</strong>
      <input
        v-model="name"
        required
        class="auth-input"
        autocomplete="name"
        placeholder="Name"
        aria-label="Name"
      />
      <input
        v-model="email"
        class="auth-input"
        type="email"
        placeholder="Email"
        aria-label="Email"
        autocomplete="email"
        :disabled="authStore.authLoading"
      />
      <input
        v-model="password"
        class="auth-input"
        type="password"
        :placeholder="`Password (at least ${MIN_PASSWORD} characters)`"
        aria-label="Password"
        autocomplete="new-password"
        :disabled="authStore.authLoading"
      />
      <input
        v-model="confirmPassword"
        class="auth-input"
        type="password"
        placeholder="Confirm password"
        aria-label="Confirm password"
        autocomplete="new-password"
        :disabled="authStore.authLoading"
      />
      <label
        ><input
          v-model="accepted"
          type="checkbox"
          required
          aria-label="I accept the Terms of Use and Privacy Policy"
        />
        I accept the
        <a href="/terms" target="_blank" rel="noopener">Terms of Use</a> and
        <a href="/privacy" target="_blank" rel="noopener"
          >Privacy Policy</a
        ></label
      >
      <template v-if="rules?.min_signup_age">
        <label
          ><input
            v-model="ageConfirmed"
            type="checkbox"
            required
            :aria-label="'I am ' + rules.min_signup_age + ' or over'"
          />
          I am {{ rules.min_signup_age }} or over</label
        >
        <p v-if="!ageConfirmed">
          If you’re under {{ rules.min_signup_age }}, you can’t create an
          account.
        </p>
      </template>
      <button
        class="auth-submit"
        type="submit"
        :disabled="!rules || authStore.authLoading"
      >
        {{ authStore.authLoading ? "…" : "Create account" }}
      </button>
    </form>

    <p v-if="authStore.authError" role="alert">{{ authStore.authError }}</p>
    <p v-if="authStore.authSuccess" role="status">
      {{ authStore.authSuccess }}
    </p>
    <button
      v-if="variant === 'panel'"
      class="af-link"
      @click="emit('set-view', 'login')"
    >
      Sign in
    </button>
  </div>
  <!-- DRAWER VARIANT (token-driven, used by NavDrawer) -->
  <div v-else-if="variant === 'drawer'" class="af-drawer">
    <!-- Login -->
    <form
      v-if="view === 'login'"
      class="auth-form"
      @submit.prevent="handleLogin"
    >
      <input
        v-model="email"
        class="auth-input"
        type="email"
        placeholder="Email"
        aria-label="Email"
        autocomplete="email"
        :disabled="authStore.authLoading"
      />
      <input
        v-model="password"
        class="auth-input"
        type="password"
        placeholder="Password"
        aria-label="Password"
        autocomplete="current-password"
        :disabled="authStore.authLoading"
      />
      <button
        class="auth-submit"
        type="submit"
        :disabled="authStore.authLoading"
      >
        {{ authStore.authLoading ? "…" : "Sign in" }}
      </button>
      <button
        class="auth-link"
        type="button"
        @click="emit('set-view', 'forgot')"
      >
        Forgot password?
      </button>
    </form>

    <!-- Forgot -->
    <form
      v-else-if="view === 'forgot'"
      class="auth-form"
      @submit.prevent="handleForgot"
    >
      <input
        v-model="email"
        class="auth-input"
        type="email"
        placeholder="Email"
        aria-label="Email"
        autocomplete="email"
        :disabled="authStore.authLoading"
      />
      <button
        class="auth-submit"
        type="submit"
        :disabled="authStore.authLoading"
      >
        {{ authStore.authLoading ? "…" : "Send reset link" }}
      </button>
      <button
        class="auth-link"
        type="button"
        @click="emit('set-view', 'login')"
      >
        Back to sign in
      </button>
    </form>

    <p v-if="authStore.authError" class="auth-msg auth-msg--error" role="alert">
      {{ authStore.authError }}
    </p>
    <p v-if="authStore.authSuccess" class="auth-msg auth-msg--ok" role="status">
      {{ authStore.authSuccess }}
    </p>
  </div>

  <!-- PANEL VARIANT (Tailwind dark/violet, used by MenuAuth) -->
  <div v-else class="af-panel">
    <!-- Login -->
    <section v-if="view === 'login'" class="pb-8">
      <form @submit.prevent="handleLogin" class="flex flex-col gap-6">
        <div class="flex flex-col gap-2">
          <label
            class="text-small uppercase font-mono text-light"
            for="af-email-2"
            >Email</label
          >
          <input
            id="af-email-2"
            v-model="email"
            type="email"
            placeholder="your@email.com"
            class="auth-input"
            :disabled="authStore.authLoading"
          />
        </div>
        <div class="flex flex-col gap-2">
          <label
            class="text-small uppercase font-mono text-light"
            for="af-password-2"
            >Password</label
          >
          <input
            id="af-password-2"
            v-model="password"
            type="password"
            placeholder="Your password"
            class="auth-input"
            :disabled="authStore.authLoading"
          />
        </div>

        <p
          v-if="authStore.authError"
          class="text-small text-red-400"
          role="alert"
        >
          {{ authStore.authError }}
        </p>
        <p
          v-if="authStore.authSuccess"
          class="text-small text-green-400"
          role="status"
        >
          {{ authStore.authSuccess }}
        </p>

        <button
          type="submit"
          :disabled="authStore.authLoading"
          class="uppercase bg-white text-black border border-white font-mono px-6 py-2 hover:bg-violet hover:text-white hover:border-violet disabled:opacity-50 disabled:pointer-events-none"
        >
          {{ authStore.authLoading ? "Signing in…" : "Sign in" }}
        </button>
      </form>

      <div class="pt-8 text-base flex flex-col gap-2">
        <p class="text-light">
          Don't have an account?
          <button
            @click="emit('set-view', 'register')"
            class="af-link text-violet hover:underline"
          >
            Create account
          </button>
        </p>
        <p class="text-light">
          <button
            @click="emit('set-view', 'forgot')"
            class="af-link text-violet hover:underline"
          >
            Forgot password?
          </button>
        </p>
      </div>
    </section>

    <!-- Forgot Password -->
    <section v-else-if="view === 'forgot'" class="pb-8">
      <form @submit.prevent="handleForgot" class="flex flex-col gap-6">
        <div class="flex flex-col gap-2">
          <label
            class="text-small uppercase font-mono text-light"
            for="af-email-3"
            >Email</label
          >
          <input
            id="af-email-3"
            v-model="email"
            type="email"
            placeholder="your@email.com"
            class="auth-input"
            :disabled="authStore.authLoading"
          />
        </div>

        <p
          v-if="authStore.authError"
          class="text-small text-red-400"
          role="alert"
        >
          {{ authStore.authError }}
        </p>
        <p
          v-if="authStore.authSuccess"
          class="text-small text-green-400"
          role="status"
        >
          {{ authStore.authSuccess }}
        </p>

        <button
          type="submit"
          :disabled="authStore.authLoading"
          class="uppercase bg-white text-black border border-white font-mono px-6 py-2 hover:bg-violet hover:text-white hover:border-violet disabled:opacity-50 disabled:pointer-events-none"
        >
          {{ authStore.authLoading ? "Sending..." : "Send Reset Link" }}
        </button>
      </form>

      <div class="pt-8 text-base">
        <p class="text-light">
          Back to
          <button
            @click="emit('set-view', 'login')"
            class="af-link text-violet hover:underline"
          >
            sign in
          </button>
        </p>
      </div>
    </section>
  </div>
</template>

<style scoped>
/* ---- Drawer variant (token-driven, copied from NavDrawer) ---- */
.af-drawer {
  display: contents;
}
.auth-form label {
  font-size: var(--ui-size-14);
  padding: 6px 0;
}
.auth-form {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.af-drawer .auth-input {
  width: 100%;
  border: 1px solid rgb(var(--color-line));
  border-radius: var(--radius-control);
  background: transparent;
  padding: 10px 12px;
  font-family: var(--font-body);
  font-size: var(--ui-size-14);
  color: rgb(var(--color-ink));
  outline: none;
}
.af-drawer .auth-input:focus {
  border-color: rgb(var(--color-ink));
}
.auth-submit {
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  text-transform: uppercase;
  letter-spacing: 0.08em;
  padding: 11px 18px;
  border-radius: var(--radius-control);
  background: rgb(var(--color-accent));
  color: #fff;
  border: 1px solid rgb(var(--color-accent));
  cursor: pointer;
  transition: opacity 0.12s ease;
}
.auth-submit:hover:not(:disabled) {
  opacity: 0.9;
}
.auth-submit:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
.auth-link {
  align-self: flex-start;
  background: transparent;
  border: 0;
  font-family: var(--font-mono);
  font-size: var(--ui-size-10);
  color: rgb(var(--color-mute));
  cursor: pointer;
  padding: 2px 0;
}
.auth-link:hover {
  color: rgb(var(--color-accent));
  text-decoration: underline;
}
.auth-msg {
  font-family: var(--font-mono);
  font-size: 0.65625rem;
  margin: 0;
}
.auth-msg--error {
  color: rgb(var(--color-accent));
}
.auth-msg--ok {
  color: rgb(var(--color-complete));
}

/* ---- Panel variant (Tailwind dark/violet, copied from MenuAuth) ---- */
/* Under a finger the panel's text buttons are 32px lines, not 26. */
@media (pointer: coarse) {
  .af-panel .af-link {
    display: inline-block;
    min-height: 32px;
  }
}

/* The panel is the dark ground. The mute grey its labels and prompts used
   is made for paper and is 3.7:1 there; the grey of the fields' underline
   is 9.6:1 (OPENBRAIN-74). */
.af-panel .text-light {
  color: rgb(181, 181, 181);
}

/* Scoped to .af-panel so the base `all: unset` can't bleed onto the drawer
   variant's inputs (which carry their own .af-drawer .auth-input rules). */
.af-panel .auth-input {
  all: unset;
  background: transparent;
  border-bottom: 1px solid rgb(181, 181, 181);
  padding: 0.46875rem 0;
  font-size: var(--ui-size-16);
  line-height: 1.25rem;
  color: white;
  transition: border-color 0.3s;
}
.af-panel .auth-input:focus {
  border-color: rgb(151, 71, 255);
}
.af-panel .auth-input::placeholder {
  color: rgb(137, 137, 137);
}
.af-panel .auth-input:disabled {
  opacity: 0.5;
}
section {
  display: block;
  padding-bottom: 2.5rem;
  min-height: unset;
}
</style>
