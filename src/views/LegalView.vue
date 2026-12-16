<script setup>
// The Terms of Use (/terms) and Privacy Policy (/privacy), OPENBRAIN-75.
// Public and unlisted; the sign-up tick box links to both. The text lives in
// data/legal.js with its version, so the page and the recorded consent agree.
import { computed } from "vue";
import { RouterLink } from "vue-router";
import { LEGAL_DOCS, LEGAL_VERSION } from "@/data/legal";
import { DAY_FIRST } from "@/utils/format";

const props = defineProps({
  doc: { type: String, required: true, validator: (d) => d in LEGAL_DOCS },
});

const page = computed(() => LEGAL_DOCS[props.doc]);
const other = computed(() => (props.doc === "terms" ? "privacy" : "terms"));
const dated = new Date(`${LEGAL_VERSION}T12:00:00Z`).toLocaleDateString(
  DAY_FIRST,
  { day: "numeric", month: "long", year: "numeric" }
);
</script>

<template>
  <main class="legal">
    <article class="legal-card">
      <p class="eyebrow">The Open Brain</p>
      <h1>{{ page.title }}</h1>
      <p class="legal-version">
        Version {{ LEGAL_VERSION }} · in effect from {{ dated }}
      </p>
      <section v-for="part in page.sections" :key="part.heading">
        <h2>{{ part.heading }}</h2>
        <!-- eslint-disable-next-line vue/no-v-html -- fixed text from data/legal.js -->
        <p v-for="(para, i) in part.body" :key="i" v-html="para" />
      </section>
      <nav class="legal-nav" aria-label="Legal">
        <RouterLink :to="`/${other}`">{{ LEGAL_DOCS[other].title }}</RouterLink>
        <RouterLink to="/">Back to the book</RouterLink>
      </nav>
    </article>
  </main>
</template>

<style scoped>
.legal {
  min-height: 100svh;
  background: rgb(var(--color-bg));
  color: rgb(var(--color-ink));
  padding: 4rem 1.25rem 6rem;
}
.legal-card {
  max-width: 42rem;
  margin: 0 auto;
  font-family: var(--font-body);
  line-height: 1.6;
}
.eyebrow {
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: rgb(var(--color-mute));
}
h1 {
  font-family: var(--font-ui);
  font-size: var(--ui-size-32);
  line-height: 1.15;
  margin: 0.5rem 0 0.25rem;
}
.legal-version {
  font-family: var(--font-mono);
  font-size: var(--ui-size-12);
  color: rgb(var(--color-mute));
  margin-bottom: 2.5rem;
}
h2 {
  font-family: var(--font-ui);
  font-size: var(--ui-size-18);
  margin: 2rem 0 0.5rem;
}
p {
  margin: 0 0 0.75rem;
}
.legal-card :deep(a) {
  color: color-mix(
    in srgb,
    rgb(var(--color-accent)) 55%,
    rgb(var(--color-ink))
  );
  text-decoration: underline;
}
.legal-nav {
  display: flex;
  flex-wrap: wrap;
  gap: 1.5rem;
  margin-top: 3rem;
  padding-top: 1.5rem;
  border-top: 1px solid rgb(var(--color-line));
  font-family: var(--font-ui);
  font-size: var(--ui-size-14);
}
</style>
