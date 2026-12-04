import { ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";

/**
 * A dashboard's current section, kept in the address bar as `?section=`
 * (OPENBRAIN-73, P7), the way the creator dashboard does it (OPENBRAIN-53):
 * Back and Forward move between sections, a reload stays where you were,
 * and a link to a section opens it. The home section is the bare address.
 *
 * @param {string[]} sections - every section id the dashboard has
 * @param {object} [options]
 * @param {string} [options.home="dashboard"] - the section with no query
 * @returns {import('vue').Ref<string>} the active section; assign to move
 */
export function useDashboardSection(sections, { home = "dashboard" } = {}) {
  const route = useRoute();
  const router = useRouter();
  // An unknown or missing ?section= is the home section, never a blank page.
  const known = (id) => (sections.includes(id) ? id : home);

  const activeSection = ref(known(route?.query?.section));

  // The page moved (a nav click): the address follows.
  watch(activeSection, (section) => {
    const wanted = section === home ? undefined : section;
    if (route && route.query?.section !== wanted) {
      const query = { ...route.query };
      if (wanted) query.section = wanted;
      else delete query.section;
      router?.push({ query });
    }
    // Each section starts at its top, not at the last section's scroll offset.
    if (typeof window !== "undefined") window.scrollTo?.({ top: 0 });
  });

  // The address moved (Back, Forward, a link): the page follows.
  watch(
    () => route?.query?.section,
    (section) => {
      const target = known(section);
      if (target !== activeSection.value) activeSection.value = target;
    }
  );

  return activeSection;
}
