<script setup>
import { computed, ref, watch, onMounted } from "vue";
import Button from "@/components/dashboard/shared/Button.vue";
import { apiRequest } from "@/services/api/client";
import { roles, contact, fields } from "./readerOptions";

const props = defineProps({ settings: Boolean, start: Boolean });
const details = ref(null),
  step = ref(""),
  studies = ref({}),
  choices = ref({}),
  busy = ref(false),
  error = ref(""),
  names = ref([]);
const dialog = ref(null);
let version;
let savedChoices = {};
watch(
  step,
  () => {
    if (step.value) dialog.value?.showModal();
  },
  { flush: "post" }
);
function studyDraft(row) {
  return {
    role: "",
    country: "",
    programme: "",
    source: "",
    why: "",
    ...row?.studies,
  };
}
const student = computed(() => roles.slice(0, 4).includes(studies.value.role));
const pending = computed(() =>
  !details.value?.studies
    ? "studies"
    : !details.value.contact_done
      ? "contact"
      : ""
);
onMounted(async () => {
  try {
    const [rows, [rules], history] = await Promise.all(
      [
        "profile_details",
        "signup_settings",
        "consents?select=kind,granted&order=id.desc&limit=4",
      ].map((path) => apiRequest(path, { cache: "no-store" }))
    );
    if (!rules) return;
    version = rules.policy_version;
    studies.value = studyDraft(rows[0]);
    for (const kind of Object.keys(contact))
      choices.value[kind] =
        history.find((row) => row.kind === kind)?.granted ?? false;
    savedChoices = { ...choices.value };
    details.value = rows[0] || {};
    if (props.start && !details.value.dismissed) step.value = pending.value;
  } catch {
    error.value = "Couldn’t load preferences. Reload to retry.";
  }
});
watch(
  () => studies.value.institution,
  (value, old, cleanup) => {
    names.value = [];
    if (typeof value !== "string" || !value.trim() || step.value !== "studies")
      return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        names.value = await apiRequest(
          "rpc/institution_names?prefix=" + encodeURIComponent(value),
          { signal: controller.signal }
        );
      } catch {
        /* Free text remains available. */
      }
    }, 250);
    cleanup(() => {
      clearTimeout(timer);
      controller.abort();
    });
  }
);
function open(next = "") {
  error.value = "";
  if (next === "studies") studies.value = studyDraft(details.value);
  if (next === "contact") choices.value = { ...savedChoices };
  step.value = next;
}
async function save(action) {
  busy.value = true;
  error.value = "";
  const answers =
    action === "contact"
      ? { ...choices.value, policy_version: version }
      : action === "studies"
        ? { ...studies.value }
        : {};
  if (!student.value) delete answers.year;
  try {
    await apiRequest("rpc/save_reader", {
      method: "POST",
      body: JSON.stringify({ step: action, answers }),
    });
    if (action === "studies") details.value.studies = answers;
    if (action === "contact") {
      details.value.contact_done = true;
      savedChoices = { ...choices.value };
    }
    if (action === "dismiss") details.value.dismissed = true;
    open(
      !props.settings && action === "studies" && !details.value.contact_done
        ? "contact"
        : ""
    );
  } catch {
    error.value = "Couldn’t save. Reload and try again.";
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <section class="reader-setup">
    <p v-if="error && !step" role="alert">{{ error }}</p>
    <template v-if="details">
      <div v-if="!step && settings" class="actions">
        <Button variant="outline" @click="open('studies')">Your studies</Button>
        <Button variant="outline" @click="open('contact')"
          >Staying in touch</Button
        >
      </div>
      <div v-else-if="!step && pending && !details.dismissed" class="actions">
        <Button variant="outline" :disabled="busy" @click="open(pending)"
          >Finish your profile</Button
        >
        <Button variant="ghost" :disabled="busy" @click="save('dismiss')"
          >Dismiss</Button
        >
      </div>
      <dialog
        v-else-if="step"
        :key="step"
        ref="dialog"
        aria-labelledby="reader-step"
        @cancel.prevent="!busy && open()"
      >
        <form @submit.prevent="save(step)">
          <fieldset :disabled="busy">
            <legend id="reader-step">
              <span v-if="!settings"
                >{{ step === "studies" ? 2 : 3 }} of 3 · </span
              >{{ step === "studies" ? "Your studies" : "Staying in touch" }}
            </legend>
            <template v-if="step === 'studies'">
              <label
                >I am a
                <select v-model="studies.role" required>
                  <option value="" disabled>Choose</option>
                  <option v-for="role in roles" :key="role">{{ role }}</option>
                </select></label
              >
              <label
                >Institution<input
                  v-model="studies.institution"
                  list="institutions"
                  autocomplete="off"
                  maxlength="200"
              /></label>
              <datalist id="institutions">
                <option
                  v-for="item in names"
                  :key="item.name"
                  :value="item.name"
                />
              </datalist>
              <label v-if="student"
                >Year of study<input
                  v-model="studies.year"
                  type="number"
                  min="1"
                  max="99"
              /></label>
              <label v-for="([label, options], key) in fields" :key="key"
                >{{ label }}
                <select
                  v-model="studies[key]"
                  :required="['country', 'why'].includes(key)"
                >
                  <option value="">Choose</option>
                  <option v-for="option in options" :key="option">
                    {{ option }}
                  </option>
                </select></label
              >
            </template>
            <template v-else>
              <label v-for="(label, key) in contact" :key="key" class="choice"
                ><input v-model="choices[key]" type="checkbox" />{{
                  label
                }}</label
              >
            </template>
            <p v-if="error" role="alert">{{ error }}</p>
            <div class="actions">
              <button type="submit" class="save">
                {{
                  !settings && step === "studies" && !details.contact_done
                    ? "Save and continue"
                    : "Save"
                }}
              </button>
              <Button
                v-if="!settings"
                variant="ghost"
                @click="
                  open(
                    step === 'studies' && !details.contact_done ? 'contact' : ''
                  )
                "
                >Skip</Button
              >
              <Button v-else variant="ghost" @click="open()">Close</Button>
            </div>
          </fieldset>
        </form>
      </dialog>
    </template>
  </section>
</template>
<style scoped>
dialog {
  margin: auto;
  width: min(94vw, 34rem);
  padding: 20px;
  background: rgb(var(--color-paper));
  color: rgb(var(--color-ink));
  border-radius: var(--radius-control);
}
dialog::backdrop {
  background: rgb(0 0 0 / 0.5);
}
fieldset {
  max-width: 32rem;
  min-width: 0;
}
legend {
  font-size: var(--ui-size-20);
  font-weight: 600;
}
label {
  display: block;
  margin: 12px 0;
}
select,
input:not([type="checkbox"]),
.save {
  display: block;
  width: 100%;
  border: 1px solid rgb(var(--color-line));
  border-radius: var(--radius-control);
  padding: 10px;
  background: rgb(var(--color-paper));
  color: rgb(var(--color-ink));
  font-size: 1rem;
}
.save {
  width: auto;
  background: rgb(var(--color-ink));
  color: rgb(var(--color-paper));
}
.actions,
.choice {
  display: flex;
  align-items: center;
  gap: 12px;
}
.actions {
  flex-wrap: wrap;
  margin: 16px 0;
}
.choice {
  min-height: 44px;
}
</style>
