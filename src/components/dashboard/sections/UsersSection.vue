<script setup>
// Creator-dashboard "Users" section (#11 split). Presentational: parent owns
// the useDashboardUsers instance.
import { ref } from "vue";
import { relativeLong as formatDate } from "@/utils/format";
import {
  SectionHeader,
  BaseCard,
  StatCard,
  StatGrid,
  StatusBadge,
  EmptyState,
  LoadingState,
  ErrorState,
  BaseModal,
  Button,
  SearchInput,
  FormField,
  ConfirmDialog,
} from "@/components/dashboard/shared";

const props = defineProps({
  users: { type: Array, default: () => [] },
  usersLoading: { type: Boolean, default: false },
  usersError: { type: [String, null], default: null },
  usersFilter: { type: String, default: "all" },
  usersSearch: { type: String, default: "" },
  usersPage: { type: Number, default: 1 },
  usersTotalPages: { type: Number, default: 1 },
  usersTotalCount: { type: Number, default: 0 },
  userRoleBreakdown: {
    type: Object,
    default: () => ({ creators: 0, professors: 0, students: 0 }),
  },
  roleSelectOptions: { type: Array, default: () => [] },
  // The signed-in creator: they can't change their own role here, so a
  // creator can't lock themselves out of the console.
  currentUserId: { type: [String, null], default: null },
  // A role change that failed, in plain words.
  notice: { type: String, default: "" },
});

const selectedUser = defineModel("selectedUser", {
  type: [Object, null],
  default: null,
});

const emit = defineEmits([
  "fetch",
  "filter",
  "search",
  "select",
  "page",
  "update-role",
]);

// A role change widens or narrows what someone can do, so it asks first.
const pendingRole = ref(null); // { user, role }

function requestRole(user, event) {
  const role = event.target.value;
  event.target.value = user.role; // stays as-is until confirmed
  if (role !== user.role) pendingRole.value = { user, role };
}

function roleLabel(value) {
  return props.roleSelectOptions.find((o) => o.value === value)?.label || value;
}

function displayName(u) {
  return u.full_name || u.email?.split("@")[0] || "Unnamed user";
}

function confirmRole() {
  const { user, role } = pendingRole.value;
  pendingRole.value = null;
  emit("update-role", user.id, role);
}

// Role badges: creators stand out; students are the quiet default.
const ROLE_VARIANT = {
  creator: "accent",
  professor: "complete",
  student: "neutral",
};
</script>

<template>
  <section class="section">
    <!-- The "All users" tile below already shows the total (OPENBRAIN-56). -->
    <SectionHeader eyebrow="Community" title="Accounts & roles" />
    <div v-if="$slots.management" class="management">
      <slot name="management" />
    </div>

    <!-- Role breakdown stats (also act as filters) -->
    <StatGrid
      v-if="!usersError"
      :columns="4"
      role="group"
      aria-label="Filter users by role"
    >
      <StatCard
        class="stat-click"
        :value="userRoleBreakdown.creators"
        label="Creators"
        :tone="usersFilter === 'creator' ? 'accent' : 'auto'"
        :pressed="usersFilter === 'creator'"
        @click="$emit('filter', 'creator')"
      />
      <StatCard
        class="stat-click"
        :value="userRoleBreakdown.professors"
        label="Professors"
        :tone="usersFilter === 'professor' ? 'accent' : 'auto'"
        :pressed="usersFilter === 'professor'"
        @click="$emit('filter', 'professor')"
      />
      <StatCard
        class="stat-click"
        :value="userRoleBreakdown.students"
        label="Students"
        :tone="usersFilter === 'student' ? 'accent' : 'auto'"
        :pressed="usersFilter === 'student'"
        @click="$emit('filter', 'student')"
      />
      <StatCard
        class="stat-click"
        :value="
          userRoleBreakdown.creators +
          userRoleBreakdown.professors +
          userRoleBreakdown.students
        "
        label="All users"
        :tone="usersFilter === 'all' ? 'accent' : 'auto'"
        :pressed="usersFilter === 'all'"
        @click="$emit('filter', 'all')"
      />
    </StatGrid>

    <div class="filters-bar">
      <span v-if="!usersLoading && !usersError" role="status"
        >{{ usersTotalCount }}
        {{ usersTotalCount === 1 ? "result" : "results" }}</span
      >
      <SearchInput
        :model-value="usersSearch"
        placeholder="Search by name or email…"
        class="search-grow"
        @update:model-value="$emit('search', $event)"
      />
    </div>

    <LoadingState v-if="usersLoading" message="Loading users…" />
    <ErrorState
      v-else-if="usersError"
      :message="usersError"
      @retry="$emit('fetch')"
    />
    <EmptyState v-else-if="users.length === 0" title="No users found" />

    <div v-else class="stack user-list">
      <BaseCard
        v-for="u in users"
        :key="u.id"
        padding="sm"
        interactive
        @click="$emit('select', u)"
      >
        <div class="user-row">
          <div class="user-avatar" aria-hidden="true">
            {{ (u.full_name || u.email || "?")[0].toUpperCase() }}
          </div>
          <div class="user-info-col">
            <span class="card-title sm">{{ displayName(u) }}</span>
            <span class="muted-mono">{{ u.email }}</span>
          </div>
          <!-- One line per account: what's known, then role and date. -->
          <span v-if="u.institution" class="muted-mono user-inst">{{
            u.institution
          }}</span>
          <StatusBadge :variant="ROLE_VARIANT[u.role] || 'neutral'">{{
            u.role
          }}</StatusBadge>
          <span v-if="u.created_at" class="muted-mono user-joined"
            >Joined {{ formatDate(u.created_at) }}</span
          >
        </div>
      </BaseCard>

      <!-- Pagination -->
      <div v-if="usersTotalPages > 1" class="pager">
        <Button
          variant="outline"
          size="sm"
          :disabled="usersPage === 1"
          @click="$emit('page', usersPage - 1)"
          >‹ Prev</Button
        >
        <span class="muted-mono"
          >Page {{ usersPage }} of {{ usersTotalPages }}</span
        >
        <Button
          variant="outline"
          size="sm"
          :disabled="usersPage === usersTotalPages"
          @click="$emit('page', usersPage + 1)"
          >Next ›</Button
        >
      </div>
    </div>

    <!-- User detail modal -->
    <BaseModal
      :model-value="!!selectedUser"
      size="lg"
      :title="selectedUser ? selectedUser.full_name || 'Unnamed user' : ''"
      @update:model-value="selectedUser = null"
    >
      <template v-if="selectedUser">
        <div class="user-detail-head">
          <div class="user-avatar lg" aria-hidden="true">
            {{
              (selectedUser.full_name ||
                selectedUser.email ||
                "?")[0].toUpperCase()
            }}
          </div>
          <div>
            <span class="muted-mono user-email">{{ selectedUser.email }}</span>
            <div class="mt-2">
              <StatusBadge variant="accent">{{
                selectedUser.role
              }}</StatusBadge>
            </div>
          </div>
        </div>
        <div class="kv-list mt-3">
          <div class="kv-row">
            <span class="kv-key">Institution</span
            ><span class="kv-val">{{ selectedUser.institution || "—" }}</span>
          </div>
          <div class="kv-row">
            <span class="kv-key">Joined</span
            ><span class="kv-val">{{
              formatDate(selectedUser.created_at)
            }}</span>
          </div>
          <div v-if="selectedUser.role === 'professor'" class="kv-row">
            <span class="kv-key">Department</span
            ><span class="kv-val">{{
              selectedUser.professor_department || "—"
            }}</span>
          </div>
          <div v-if="selectedUser.role === 'student'" class="kv-row">
            <span class="kv-key">Year</span
            ><span class="kv-val">{{ selectedUser.student_year || "—" }}</span>
          </div>
          <div v-if="selectedUser.role === 'student'" class="kv-row">
            <span class="kv-key">Major</span
            ><span class="kv-val">{{ selectedUser.student_major || "—" }}</span>
          </div>
          <div v-if="selectedUser.role === 'creator'" class="kv-row">
            <span class="kv-key">Bio</span
            ><span class="kv-val">{{ selectedUser.creator_bio || "—" }}</span>
          </div>
        </div>
        <FormField
          label="Change role"
          class="mt-3"
          :hint="
            selectedUser.id === currentUserId
              ? 'You can\'t change your own role here.'
              : ''
          "
        >
          <select
            :value="selectedUser.role"
            :disabled="selectedUser.id === currentUserId"
            @change="requestRole(selectedUser, $event)"
          >
            <option
              v-for="opt in roleSelectOptions"
              :disabled="opt.value === 'professor'"
              :key="opt.value"
              :value="opt.value"
            >
              {{ opt.label }}
            </option>
          </select>
        </FormField>
        <p v-if="notice" class="section-notice" role="alert">{{ notice }}</p>
      </template>
      <template #footer>
        <Button variant="ghost" size="sm" @click="selectedUser = null"
          >Close</Button
        >
      </template>
    </BaseModal>
    <ConfirmDialog
      :model-value="!!pendingRole"
      title="Change this person's role?"
      confirm-label="Change role"
      variant="warn"
      @update:model-value="(open) => !open && (pendingRole = null)"
      @confirm="confirmRole"
    >
      Make <strong>{{ pendingRole && displayName(pendingRole.user) }}</strong> a
      <strong>{{ pendingRole && roleLabel(pendingRole.role) }}</strong
      >?
      <template v-if="pendingRole?.role === 'creator'">
        Creators can edit and publish every chapter and change anyone's role.
      </template>
      <template v-else>
        They'll use the {{ pendingRole && roleLabel(pendingRole.role) }}
        dashboard the next time they sign in.
      </template>
    </ConfirmDialog>
  </section>
</template>

<style scoped>
@import "@/styles/dashboard-sections.css";

.user-row {
  display: flex;
  align-items: center;
  gap: 16px;
}
.user-avatar {
  width: 44px;
  height: 44px;
  border-radius: 999px;
  flex: none;
  display: grid;
  place-items: center;
  background: rgb(var(--color-accent) / 0.14);
  color: rgb(var(--color-ink));
  font-family: var(--font-mono);
  font-size: 1rem;
  font-weight: 600;
}
.user-avatar.lg {
  width: 56px;
  height: 56px;
  font-size: 1.25rem;
}
.user-info-col {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.user-detail-head {
  display: flex;
  align-items: center;
  gap: 16px;
}
.pager {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 16px;
  padding-top: 12px;
}

.user-inst {
  max-width: 28ch;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* A long address wraps inside the dialog instead of running out of it. */
.user-detail-head > div:last-child {
  min-width: 0;
}
.user-email {
  overflow-wrap: anywhere;
}
.user-joined {
  min-width: 9ch;
  text-align: right;
  white-space: nowrap;
}
@media (max-width: 640px) {
  .user-inst,
  .user-joined {
    display: none;
  }
}
.management {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 20rem), 1fr));
  gap: 0.75rem;
}
.management :slotted(details) {
  background: rgb(var(--color-paper));
  border: 1px solid rgb(var(--color-line));
  padding-inline: 1rem;
}
.management :slotted(details[open]) {
  grid-column: 1/-1;
  padding-bottom: 1rem;
}
.user-list {
  gap: 0;
  background: rgb(var(--color-paper));
  border: 1px solid rgb(var(--color-line));
}
.user-list :deep(.base-card) {
  border: 0;
  border-bottom: 1px solid rgb(var(--color-line));
  padding-inline: 1rem;
}
.user-list :deep(.base-card:last-child) {
  border-bottom: 0;
}
.user-list :deep(.base-card:hover) {
  background: rgb(var(--color-ink) / 0.035);
}
.user-list .pager {
  padding: 0.75rem;
  flex-wrap: wrap;
}

@media (max-width: 540px) {
  .user-row {
    gap: 0.5rem;
  }
  .user-avatar {
    width: 2rem;
    height: 2rem;
  }
  .user-row .muted-mono {
    font-size: var(--ui-size-11);
  }
}
</style>
