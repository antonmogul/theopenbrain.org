<script setup>
import { computed } from "vue";

import { shortDate } from "@/utils/format";

const props = defineProps({
  enrollment: {
    type: Object,
    required: true,
  },
});

const course = computed(() => props.enrollment.course || {});

const progressPercent = computed(() => course.value.progressPercent || 0);

const modules = computed(() => course.value.modules || []);

function chapterRoute(module) {
  return {
    name: "chapter",
    params: {
      number: module.order_index ?? 1,
      slug: module.slug,
    },
    query: { courseId: course.value.id, resume: "1" },
  };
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
      <router-link
        v-for="module in modules"
        :key="module.id"
        class="module-item"
        :to="chapterRoute(module)"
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
        <span class="module-action">
          {{
            module.is_completed
              ? "Review"
              : module.progress
                ? "Continue"
                : "Start"
          }}
        </span>
      </router-link>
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
  background: rgb(var(--color-paper));
  border: 1px solid rgb(var(--color-line));
  padding: 1.25rem;
  display: flex;
  flex-direction: column;
  gap: 1rem;
}
.card-header {
  display: flex;
  flex-wrap: wrap;
  align-items: start;
  gap: 0.875rem;
}
.header-content {
  flex: 1 1 14rem;
  min-width: 0;
}
.course-title {
  font-size: var(--ui-size-20);
  font-weight: 500;
  line-height: 1.25;
}
.enrolled-date,
.course-meta {
  font: var(--ui-size-13)/1.5 var(--font-mono);
  color: rgb(var(--color-mute));
}
.enrolled-date {
  color: rgb(var(--color-mute));
}
.course-description {
  margin-top: 0.5rem;
  font-size: var(--ui-size-15);
}
.course-professor {
  margin-top: 0.5rem;
  font-size: var(--ui-size-14);
  color: #125948;
}
.progress-badge {
  background: #ddf7ee;
  color: #125948;
  font-size: var(--ui-size-13);
  font-weight: 500;
  padding: 0.25rem 0.5rem;
}
.progress-bar-container {
  height: 6px;
  background: rgb(var(--color-line));
}
.progress-bar-fill {
  height: 100%;
  background: rgb(var(--color-complete));
}
.module-item,
.module-info,
.module-status {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}
.module-item {
  min-height: 3rem;
  justify-content: space-between;
  text-decoration: none;
  padding: 0.5rem 0;
  color: inherit;
  font-size: var(--ui-size-15);
}
.module-item + .module-item {
  border-top: 1px solid rgb(var(--color-line));
}
.module-status {
  flex: none;
}
.circle-icon {
  width: 1rem;
  height: 1rem;
  border: 1px solid rgb(var(--color-mute));
  border-radius: 50%;
}
.module-action {
  flex: none;
  display: flex;
  align-items: center;
  color: #125948;
  font-size: var(--ui-size-14);
  font-weight: 500;
}
.module-item:hover .module-action {
  text-decoration: underline;
}
:global([data-theme="dark"] .course-card .course-professor),
:global([data-theme="dark"] .course-card .module-action) {
  color: rgb(var(--color-complete));
}
@media (pointer: coarse) {
  .module-action {
    min-height: 32px;
  }
}
.modules-empty {
  color: rgb(var(--color-mute));
}
.card-footer {
  margin-top: auto;
  border-top: 1px solid rgb(var(--color-line));
  padding-top: 1rem;
}
</style>
