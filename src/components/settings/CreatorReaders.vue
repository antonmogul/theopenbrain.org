<script setup>
import { onMounted, ref } from "vue";
import { apiRequest } from "@/services/api/client";
import { contact } from "./readerOptions";
const age = ref(null),
  report = ref(null),
  message = ref("");
onMounted(async () => {
  try {
    const [[rules], data] = await Promise.all(
      ["signup_settings", "rpc/reader_report"].map((path) =>
        apiRequest(path, { cache: "no-store" })
      )
    );
    age.value = rules.min_signup_age;
    report.value = data;
  } catch {
    message.value = "Couldn’t load reader preferences.";
  }
});
async function save() {
  message.value = "";
  try {
    const [row] = await apiRequest("signup_settings?singleton=eq.true", {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ min_signup_age: age.value || null }),
    });
    age.value = row.min_signup_age;
    message.value = "Saved.";
  } catch {
    message.value = "Couldn’t save the minimum age.";
  }
}
</script>
<template>
  <details>
    <summary>Reader preferences and minimum age</summary>
    <p role="status">{{ message }}</p>
    <template v-if="report">
      <form @submit.prevent="save">
        <label
          >Minimum age (blank for off)
          <input v-model="age" type="number" min="1" max="120"
        /></label>
        <button type="submit">Save</button>
      </form>
      <table>
        <caption>
          Readers
        </caption>
        <tbody>
          <tr v-for="row in report.counts" :key="row.field + row.answer">
            <th>{{ row.field }}</th>
            <td>{{ row.answer }}</td>
            <td>{{ row.total }}</td>
          </tr>
        </tbody>
      </table>
      <table>
        <caption>
          Current opt-ins
        </caption>
        <tbody>
          <tr v-for="row in report.contacts" :key="row.kind + row.email">
            <td>{{ contact[row.kind] }}</td>
            <td>{{ row.email }}</td>
          </tr>
        </tbody>
      </table>
    </template>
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
input,
button,
td,
th {
  padding: 8px;
  border: 1px solid rgb(var(--color-line));
}
input,
button {
  background: rgb(var(--color-paper));
  color: rgb(var(--color-ink));
}
table {
  margin: 16px 0;
  width: 100%;
}
</style>
