<script setup>
import { ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import AuthForm from "@/components/Navigation/AuthForm.vue";
import { useAuth } from "@/composables/useAuth";
import { authedRequest } from "@/services/api/client";
const { user, loading } = useAuth();
const router = useRouter(),
  route = useRoute();
const view = ref("register"),
  busy = ref(false),
  error = ref("");
async function redeem(signup = false) {
  if (!user.value || busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    await authedRequest("rpc/redeem_professor_invite", {
      method: "POST",
      body: JSON.stringify({ token: route.params.token }),
    });
    await router.replace(signup ? "/student?setup=1" : "/student");
  } catch {
    error.value =
      "Couldn’t submit your request. Check the account and invitation, or try again.";
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <main v-if="!loading">
    <h1>You've been invited to teach with The Open Brain</h1>
    <!-- Keep the form mounted through the profile fetch after session creation. -->
    <div v-show="!user">
      <AuthForm
        :view="view"
        :redirect-after-signup="false"
        @set-view="view = $event"
        @register-success="redeem(true)"
        @login-success="redeem()"
      />
      <button
        v-if="view !== 'forgot'"
        @click="view = view === 'register' ? 'login' : 'register'"
      >
        {{ view === "register" ? "Sign in" : "Create account" }}
      </button>
    </div>
    <div v-if="user">
      <p>{{ user.email }}</p>
      <button :disabled="busy" @click="redeem()">Request approval</button>
      <p role="alert">{{ error }}</p>
      <RouterLink to="/dashboard">Dashboard</RouterLink>
    </div>
  </main>
</template>
<style scoped>
main {
  max-width: 30rem;
  margin: auto;
  padding: 6rem 1rem 2rem;
  color: rgb(var(--color-ink));
  overflow-wrap: anywhere;
}
h1 {
  font-size: 1.5rem;
  margin-bottom: 1rem;
}
button,
a {
  display: block;
  padding: 12px 0;
  text-decoration: underline;
}
</style>
