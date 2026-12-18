import { ref, computed } from "vue";
import { readDashboardRows } from "./dashboardReadRows";
import { authedRequest as supabaseRest } from "@/services/api/client";
import { couldntLoad } from "@/composables/withAsyncState";

/**
 * The `or=` filter for the search box. PostgREST reads commas, brackets and
 * dots in a bare value as syntax, so "Byron, Ada" broke the list; a quoted
 * value is taken literally (OPENBRAIN-67).
 */
export function searchFilter(text) {
  const term = (text || "").trim();
  if (!term) return "";
  const quoted = encodeURIComponent(`"*${term.replace(/[\\"]/g, "\\$&")}*"`);
  return `&or=(full_name.ilike.${quoted},email.ilike.${quoted})`;
}

export function useDashboardUsers() {
  // ---- state ----
  const users = ref([]);
  const usersLoading = ref(false);
  const usersError = ref(null);
  const usersNotice = ref(""); // a role change that failed
  const usersFilter = ref("all"); // all, creator, professor, student
  const usersSearch = ref("");
  const usersPage = ref(1);
  const usersPerPage = 20;
  const usersTotalCount = ref(0);
  const selectedUser = ref(null);
  // Overview totals stay independent of the user list filters.
  const userRoleBreakdown = ref({ creators: 0, professors: 0, students: 0 });

  // ---- fetch ----
  let requestId = 0;
  async function fetchUsers({ totalsOnly = false } = {}) {
    const current = ++requestId;
    usersLoading.value = true;
    usersError.value = null;

    try {
      const filter =
        (usersFilter.value === "all" ? "" : `&role=eq.${usersFilter.value}`) +
        searchFilter(usersSearch.value);
      const offset = (usersPage.value - 1) * usersPerPage;
      // Only load names and email addresses when the user list is open.
      // Page IDs to get exact totals even when the server caps a response.
      const currentRequest = () => current === requestId;
      const [data, countData, allProfiles] = await Promise.all([
        totalsOnly
          ? null
          : supabaseRest(
              `profiles?select=*&order=created_at.desc,id.asc&limit=${usersPerPage}&offset=${offset}${filter}`
            ),
        !totalsOnly && filter
          ? readDashboardRows(
              `profiles?select=id${filter}&order=id.asc`,
              currentRequest
            )
          : null,
        readDashboardRows(
          "profiles?select=id,role&order=id.asc",
          currentRequest
        ),
      ]);
      if (!currentRequest()) return;
      if (!totalsOnly) {
        users.value = data;
        usersTotalCount.value = (countData ?? allProfiles).length;
      }
      userRoleBreakdown.value = {
        creators: allProfiles.filter((p) => p.role === "creator").length,
        professors: allProfiles.filter((p) => p.role === "professor").length,
        students: allProfiles.filter((p) => p.role === "student").length,
      };
    } catch (err) {
      if (current !== requestId) return;
      console.error("Error fetching users:", err);
      usersError.value = couldntLoad("the users");
    } finally {
      if (current === requestId) usersLoading.value = false;
    }
  }

  // ---- derived ----
  const usersTotalPages = computed(() => {
    return Math.ceil(usersTotalCount.value / usersPerPage);
  });

  // ---- paging + actions ----
  function nextUsersPage() {
    if (usersPage.value < usersTotalPages.value) {
      usersPage.value++;
      fetchUsers();
    }
  }

  function prevUsersPage() {
    if (usersPage.value > 1) {
      usersPage.value--;
      fetchUsers();
    }
  }

  function selectUser(user) {
    usersNotice.value = "";
    selectedUser.value = user;
  }

  async function updateUserRole(userId, newRole) {
    usersNotice.value = "";
    try {
      const rows = await supabaseRest(`profiles?id=eq.${userId}`, {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({ role: newRole }),
      });
      // RLS answers a refused update with 0 rows, not an error.
      if (Array.isArray(rows) && rows.length === 0) {
        throw new Error("the database didn't allow this change");
      }
      await fetchUsers();
      if (selectedUser.value?.id === userId) {
        selectedUser.value.role = newRole;
      }
    } catch (err) {
      console.error("Error updating user role:", err);
      usersNotice.value = /didn't allow/.test(err.message || "")
        ? "The role didn't change: the database didn't allow it."
        : "The role didn't change. Try again.";
    }
  }

  return {
    // state
    users,
    usersLoading,
    usersError,
    usersNotice,
    usersFilter,
    usersSearch,
    usersPage,
    usersPerPage,
    usersTotalCount,
    selectedUser,
    userRoleBreakdown,
    // derived
    usersTotalPages,
    // actions
    fetchUsers,
    nextUsersPage,
    prevUsersPage,
    selectUser,
    updateUserRole,
  };
}
