<script setup>
// Where a password reset link ends (OPENBRAIN-67). The email's link returns
// with a one-hour token in the URL hash; this page takes it out of the
// address bar, asks for the new password twice and saves it. The reader is
// then signed in with it. A used or timed-out link, or the page opened with
// no link at all, says so and points back to "Forgot password?".
import { computed, ref } from "vue";
import { useRoute } from "vue-router";
import { completeRecoveryREST } from "@/utils/authHelpers";
import {
  MIN_PASSWORD,
  passwordProblem,
  readRecoveryHash,
} from "@/utils/passwordRecovery";
import { Button, FormField } from "@/components/dashboard/shared";

const route = useRoute();
const link = readRecoveryHash(route.hash);

// The token must not stay in the address bar or the browser's history.
if (
  typeof window !== "undefined" &&
  readRecoveryHash(window.location.hash) &&
  window.history?.replaceState
) {
  window.history.replaceState(
    window.history.state,
    "",
    window.location.pathname + window.location.search
  );
}

// "form" | "done" | "expired" | "missing"
const stage = ref(
  link?.kind === "recovery"
    ? "form"
    : link?.kind === "expired"
      ? "expired"
      : "missing"
);
const password = ref("");
const again = ref("");
const saving = ref(false);
const problem = ref("");

const canSave = computed(() => password.value && again.value && !saving.value);

async function save() {
  problem.value = passwordProblem(password.value, again.value);
  if (problem.value) return;

  saving.value = true;
  const { error } = await completeRecoveryREST(link, password.value);
  saving.value = false;

  if (!error) {
    stage.value = "done";
    return;
  }
  // 401/403: the hour is up or the link was used. Anything else can be
  // tried again with the same link.
  if (error.status === 401 || error.status === 403) stage.value = "expired";
  else if (error.status === 422)
    problem.value =
      "That password wasn't accepted. Choose a different, longer one.";
  else
    problem.value =
      "Your new password didn't save. Check your connection and try again.";
}
</script>

<template>
  <main class="reset">
    <div class="reset-card">
      <p class="eyebrow">The Open Brain</p>

      <template v-if="stage === 'form'">
        <h1>Choose a new password</h1>
        <form class="reset-form" novalidate @submit.prevent="save">
          <FormField
            label="New password"
            :hint="`At least ${MIN_PASSWORD} characters.`"
          >
            <input
              v-model="password"
              type="password"
              autocomplete="new-password"
              :minlength="MIN_PASSWORD"
              required
            />
          </FormField>
          <FormField label="New password again">
            <input
              v-model="again"
              type="password"
              autocomplete="new-password"
              required
            />
          </FormField>
          <p v-if="problem" class="reset-problem" role="alert">
            {{ problem }}
          </p>
          <Button
            type="submit"
            variant="solid"
            :loading="saving"
            :disabled="!canSave"
          >
            {{ saving ? "Saving…" : "Save password" }}
          </Button>
        </form>
      </template>

      <template v-else-if="stage === 'done'">
        <h1>Your password is changed</h1>
        <p class="reset-text" role="status">
          You're signed in with the new password.
        </p>
        <!-- A plain link: a full page load picks the new session up. -->
        <a class="reset-link" href="/chapters">Go to the chapters</a>
      </template>

      <template v-else>
        <h1>
          {{
            stage === "expired"
              ? "This link no longer works"
              : "Reset your password"
          }}
        </h1>
        <p class="reset-text">
          <template v-if="stage === 'expired'">
            A reset link works once, for an hour.
          </template>
          To get a new link, open Sign in on the home page, choose “Forgot
          password?” and enter your email address.
        </p>
        <a class="reset-link" href="/">Go to the home page</a>
      </template>
    </div>
  </main>
</template>

<style scoped>
.reset {
  min-height: 100svh;
  display: grid;
  place-items: center;
  padding: 24px 16px;
  background: rgb(var(--color-bg));
  color: rgb(var(--color-ink));
}
.reset-card {
  width: 100%;
  max-width: 26rem;
  padding: 32px 28px;
  background: rgb(var(--color-paper));
  border: 1px solid rgb(var(--color-line));
}
.eyebrow {
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  text-transform: uppercase;
  letter-spacing: 0.12em;
  color: rgb(var(--color-mute));
  margin: 0 0 12px;
}
h1 {
  font-family: var(--font-body);
  font-size: var(--ui-size-20);
  font-weight: 500;
  line-height: 1.15;
  margin: 0 0 20px;
}
.reset-form {
  display: flex;
  flex-direction: column;
  gap: 18px;
}
.reset-problem {
  margin: 0;
  padding-left: 10px;
  border-left: 2px solid rgb(var(--color-warn));
  font-family: var(--font-ui);
  font-size: var(--ui-size-13);
  line-height: 1.4;
}
.reset-text {
  font-family: var(--font-body);
  font-size: var(--ui-size-16);
  line-height: 1.5;
  color: rgb(var(--color-mute));
  margin: 0 0 20px;
}
.reset-link {
  font-family: var(--font-ui);
  font-size: var(--ui-size-14);
  color: rgb(var(--color-ink));
  text-decoration: underline;
  text-underline-offset: 3px;
}
.reset-link:focus-visible {
  outline: 2px solid rgb(var(--color-ink));
  outline-offset: 3px;
}
</style>
