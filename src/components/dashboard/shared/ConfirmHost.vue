<script setup>
// The one ConfirmDialog behind askToConfirm() (OPENBRAIN-72): mounted once,
// in App.vue, it draws whichever question is open and answers it. See
// src/composables/useConfirm.js.
import { onBeforeUnmount, shallowRef, watch } from "vue";
import {
  answerConfirm,
  confirmRequest,
  registerConfirmHost,
} from "@/composables/useConfirm.js";
import ConfirmDialog from "./ConfirmDialog.vue";

onBeforeUnmount(registerConfirmHost());

// The words stay while the dialog fades out, after the question is answered.
const shown = shallowRef({});
watch(confirmRequest, (request) => request && (shown.value = request), {
  immediate: true,
});
</script>

<template>
  <ConfirmDialog
    :model-value="Boolean(confirmRequest)"
    :title="shown.title"
    :message="shown.message"
    :confirm-label="shown.confirmLabel"
    :cancel-label="shown.cancelLabel"
    :variant="shown.variant"
    @confirm="answerConfirm(true)"
    @cancel="answerConfirm(false)"
  />
</template>
