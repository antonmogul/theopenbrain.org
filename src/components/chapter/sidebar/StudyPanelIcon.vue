<script setup>
/*
 * The Study panel's icons (Figma 3688:6138): 16px, 1.5 stroke, drawn in
 * currentColor so the panel's light and night themes colour them. Names:
 * more, dock, moon, sun, minimise, search, trash, send, history, book,
 * help, plus, out, close.
 */
defineProps({
  name: { type: String, required: true },
  size: { type: Number, default: 16 },
});
</script>

<template>
  <svg
    class="study-panel-icon"
    :width="size"
    :height="size"
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    stroke-width="1.5"
    stroke-linecap="square"
    stroke-linejoin="miter"
    aria-hidden="true"
    focusable="false"
  >
    <template v-if="name === 'more'">
      <circle cx="3" cy="8" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="8" cy="8" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="13" cy="8" r="0.9" fill="currentColor" stroke="none" />
    </template>
    <template v-else-if="name === 'dock'">
      <rect x="2" y="2.5" width="12" height="11" />
      <path d="M9.5 2.5v11" />
    </template>
    <path
      v-else-if="name === 'moon'"
      d="M13.5 9.6A6 6 0 0 1 6.4 2.5 6 6 0 1 0 13.5 9.6Z"
    />
    <template v-else-if="name === 'sun'">
      <circle cx="8" cy="8" r="2.8" />
      <path
        d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M3.4 12.6l1.1-1.1M11.5 4.5l1.1-1.1"
      />
    </template>
    <template v-else-if="name === 'minimise'">
      <path d="M9 2.5h4.5V7" />
      <path d="M13.5 2.5 8.5 7.5" />
      <path d="M2.5 9H7v4.5" />
      <path d="M7 9 2.5 13.5" />
    </template>
    <template v-else-if="name === 'search'">
      <circle cx="7" cy="7" r="4.3" />
      <path d="m10.3 10.3 3.7 3.7" />
    </template>
    <template v-else-if="name === 'trash'">
      <path
        d="M2.5 4h11M6 4V2.5h4V4M4 4l.6 9.5h6.8L12 4M6.8 6.5v4.5M9.2 6.5v4.5"
      />
    </template>
    <template v-else-if="name === 'send'">
      <path d="M2.5 8h10M8.5 3.5 13 8l-4.5 4.5" />
    </template>
    <template v-else-if="name === 'history'">
      <path d="M2.5 8a5.5 5.5 0 1 0 1.7-4" />
      <path d="M2.5 2.5v3h3M8 5v3.3l2 1.2" />
    </template>
    <template v-else-if="name === 'book'">
      <path
        d="M2.5 3.5c1.9-.8 3.6-.8 5.5.5v8.7c-1.9-1.3-3.6-1.3-5.5-.5ZM13.5 3.5c-1.9-.8-3.6-.8-5.5.5v8.7c1.9-1.3 3.6-1.3 5.5-.5Z"
      />
    </template>
    <template v-else-if="name === 'help'">
      <circle cx="8" cy="8" r="6" />
      <path d="M6.2 6.3a1.9 1.9 0 0 1 3.6.6c0 1.2-1.8 1.5-1.8 2.5M8 11.4v.1" />
    </template>
    <template v-else-if="name === 'plus'">
      <path d="M8 3v10M3 8h10" />
    </template>
    <template v-else-if="name === 'out'">
      <path d="M6 10 12.5 3.5M7.5 3.5h5v5" />
    </template>
    <template v-else-if="name === 'close'">
      <path d="m3.5 3.5 9 9M12.5 3.5l-9 9" />
    </template>
  </svg>
</template>

<style scoped>
.study-panel-icon {
  flex: none;
  display: block;
}
</style>
