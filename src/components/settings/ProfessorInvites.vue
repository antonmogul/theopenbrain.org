<script setup>
import { ref } from "vue";
import { authedRequest, nudgeProfessorMail } from "@/services/api/client";
const emit = defineEmits(["changed"]);
const target = ref(""),
  memo = ref(""),
  days = ref(30),
  link = ref("");
const rows = ref(null),
  busy = ref(false),
  message = ref("");
function rpc(name, body = {}) {
  return authedRequest("rpc/" + name, {
    method: "POST",
    body: JSON.stringify(body),
  });
}
async function run(action) {
  if (busy.value) return;
  busy.value = true;
  message.value = "";
  try {
    await action();
  } catch {
    message.value = "Couldn’t complete this action. Refresh and try again.";
  } finally {
    busy.value = false;
  }
}
async function refresh() {
  rows.value = null;
  rows.value = await rpc("pending_professors");
  nudgeProfessorMail(); // retries any decision email that didn't go out
}
function create() {
  link.value = "";
  return run(async () => {
    const token = await rpc("make_professor_invite", {
      target: target.value,
      memo: memo.value,
      days: days.value,
    });
    link.value = location.origin + "/join/professor/" + token;
  });
}
function mailNote(status) {
  if (status === 200) return "An email is on its way to them.";
  if (status === 503)
    return "Email isn’t set up yet, so they haven’t been told.";
  return "Their email will be sent when this panel next opens.";
}
function decide(invitation, decision) {
  return run(async () => {
    await rpc("decide_professor", { invitation, decision });
    emit("changed");
    rows.value = rows.value.filter((row) => row.invite_id !== invitation);
    const done = decision === "approved" ? "Approved." : "Declined.";
    message.value = done;
    message.value = `${done} ${mailNote(await nudgeProfessorMail())}`;
  });
}
</script>
<template>
  <details @toggle="$event.target.open && run(refresh)">
    <summary>Professor invitations</summary>
    <form @submit.prevent="create">
      <label
        >Email (optional)<input v-model.trim="target" type="email"
      /></label>
      <label>Note<input v-model.trim="memo" /></label>
      <label
        >Expires in days<input
          v-model.number="days"
          type="number"
          min="1"
          required
      /></label>
      <button :disabled="busy">Create invite</button>
    </form>
    <label v-if="link"
      >Single-use link · Copy now<input
        readonly
        :value="link"
        @focus="$event.target.select()"
    /></label>
    <p role="status">{{ message }}</p>
    <button :disabled="busy" @click="run(refresh)">Refresh requests</button>
    <p v-if="rows?.length === 0">No pending requests</p>
    <article v-for="r in rows" :key="r.invite_id">
      <strong>{{ r.full_name }}</strong> · {{ r.email }} ·
      {{ r.institution || "—" }}
      <p>Invite {{ r.invite_id }} · {{ r.note }}</p>
      <button :disabled="busy" @click="decide(r.invite_id, 'approved')">
        Approve
      </button>
      <button :disabled="busy" @click="decide(r.invite_id, 'declined')">
        Decline
      </button>
    </article>
  </details>
</template>
<style scoped>
details {
  overflow-wrap: anywhere;
}
summary,
button {
  cursor: pointer;
  padding: 12px 0;
}
form {
  display: flex;
  align-items: end;
  flex-wrap: wrap;
  gap: 8px;
}
label {
  display: block;
  min-width: 0;
}
input,
button {
  padding: 8px;
  border: 1px solid rgb(var(--color-line));
  background: rgb(var(--color-paper));
  color: rgb(var(--color-ink));
  border-radius: var(--radius-control);
}
input {
  display: block;
  width: 100%;
}
article,
details > label {
  margin: 16px 0;
}
</style>
