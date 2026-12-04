<script setup>
import { computed } from "vue";
import { useRouter } from "vue-router";
import { shortDate } from "@/utils/format";

const props = defineProps({
  enrollment: {
    type: Object,
    required: true,
  },
});

const router = useRouter();

const course = computed(() => props.enrollment.course || {});

const progressPercent = computed(() => course.value.progressPercent || 0);

const modules = computed(() => course.value.modules || []);

function navigateToModule(module) {
  router.push({
    name: "chapter",
    params: {
      number: module.order_index || 1,
      slug: module.slug,
    },
  });
}

const formatDate = (dateString) => shortDate(dateString, { withYear: true });
</script>

<template>
  <div class="course-card" data-testid="course-card">
    <div class="card-header">
      <div class="header-content">
        <h3 class="course-title">{{ course.title }}</h3>
        <p class="course-meta">
          {{ course.course_code }}
          <span v-if="course.semester"> &bull; {{ course.semester }}</span>
        </p>
        <p v-if="course.description" class="course-description">
          {{ course.description }}
        </p>
        <p v-if="course.professor?.full_name" class="course-professor">
          Prof. {{ course.professor.full_name }}
        </p>
      </div>
      <span class="progress-badge" data-testid="progress-bar">
        {{ progressPercent }}% complete
      </span>
    </div>

    <!-- Progress bar -->
    <div class="progress-bar-container">
      <div
        class="progress-bar-fill"
        :style="{ width: progressPercent + '%' }"
      ></div>
    </div>

    <!-- Modules list -->
    <div v-if="modules.length > 0" class="modules-list">
      <div
        v-for="module in modules"
        :key="module.id"
        class="module-item"
        @click="navigateToModule(module)"
      >
        <div class="module-info">
          <span class="module-status">
            <svg
              v-if="module.is_completed"
              class="check-icon"
              xmlns="http://www.w3.org/2000/svg"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
              <polyline points="22 4 12 14.01 9 11.01"></polyline>
            </svg>
            <span v-else class="circle-icon"></span>
          </span>
          <span class="module-title">{{ module.title }}</span>
        </div>
        <button class="module-action" @click.stop="navigateToModule(module)">
          {{ module.is_completed ? "Review" : "Continue" }}
        </button>
      </div>
    </div>

    <!-- Empty state -->
    <div v-else class="modules-empty">
      <p>No chapters in this course yet</p>
    </div>

    <!-- Footer -->
    <div class="card-footer">
      <span class="enrolled-date">
        Enrolled {{ formatDate(enrollment.enrolled_at) }}
      </span>
    </div>
  </div>
</template>

<style scoped>
.course-card {
  background: white;
  border-radius: var(--radius-control);
  border: 1px solid rgb(var(--color-line));
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
  overflow: hidden;
  transition: all 0.2s;
}

.course-card:hover {
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
}

.card-header {
  padding: 0.9375rem;
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 0.625rem;
}

.header-content {
  flex: 1;
  min-width: 0;
}

.course-title {
  font-family: "IBM Plex Sans", sans-serif;
  font-size: 0.78125rem;
  font-weight: 600;
  color: rgb(var(--color-ink));
  margin: 0 0 0.15625rem 0;
}

.course-meta {
  font-family: "IBM Plex Mono", monospace;
  font-size: 0.546875rem;
  color: rgb(var(--color-mute));
  margin: 0 0 0.3125rem 0;
}

.course-description {
  font-size: 0.546875rem;
  color: rgb(var(--color-mute));
  margin: 0 0 0.3125rem 0;
  line-height: 1.5;
}

.course-professor {
  font-size: 0.546875rem;
  /* #3b82f6 is 3.67:1 as text on white; the gradient's deep end is 6.7:1 */
  color: #1d4ed8;
  margin: 0;
}

.progress-badge {
  flex-shrink: 0;
  background: #eff6ff;
  color: #1d4ed8;
  font-size: 0.46875rem;
  font-weight: 500;
  padding: 0.15625rem 0.46875rem;
  border-radius: var(--radius-control);
  white-space: nowrap;
}

.progress-bar-container {
  height: 4px;
  background: rgb(var(--color-line));
  margin: 0 0.9375rem;
}

.progress-bar-fill {
  height: 100%;
  background: linear-gradient(90deg, #3b82f6, #1d4ed8);
  border-radius: var(--radius-control);
  transition: width 0.3s ease;
}

.modules-list {
  padding: 0.46875rem 0.9375rem;
  border-top: 1px solid rgb(var(--color-line));
  margin-top: 0.625rem;
}

.module-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.46875rem 0;
  border-bottom: 1px solid rgb(var(--color-line));
  cursor: pointer;
  transition: background 0.2s;
}

.module-item:last-child {
  border-bottom: none;
}

.module-item:hover {
  background: rgb(var(--color-bg));
  margin: 0 -0.9375rem;
  padding-left: 0.9375rem;
  padding-right: 0.9375rem;
}

.module-info {
  display: flex;
  align-items: center;
  gap: 0.46875rem;
}

.module-status {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
}

.check-icon {
  color: #22c55e;
}

.circle-icon {
  width: 12px;
  height: 12px;
  border: 2px solid rgb(var(--color-ink) / 0.18);
  border-radius: 50%;
}

.module-title {
  font-size: 0.5859375rem;
  color: rgb(var(--color-ink) / 0.8);
}

.module-action {
  background: none;
  border: none;
  color: #1d4ed8;
  font-size: 0.546875rem;
  font-weight: 500;
  cursor: pointer;
  padding: 0.15625rem 0.3125rem;
  border-radius: var(--radius-control);
  transition: background 0.2s;
}

.module-action:hover {
  background: #eff6ff;
}

/* Review / Continue were 31px tall under a finger (OPENBRAIN-74). */
@media (pointer: coarse) {
  .module-action {
    min-height: 32px;
  }
}

.modules-empty {
  padding: 0.9375rem;
  text-align: center;
  color: rgb(var(--color-mute) / 0.6);
  font-size: 0.546875rem;
}

.card-footer {
  padding: 0.625rem 0.9375rem;
  background: rgb(var(--color-bg));
  border-top: 1px solid rgb(var(--color-line));
}

.enrolled-date {
  font-size: 0.46875rem;
  /* at 60% the mute grey was 2.3:1 on the card's foot (OPENBRAIN-74) */
  color: rgb(var(--color-mute));
}
</style>
