<script setup>
// Creator-dashboard "Quizzes" section (#11 split). Presentational: parent owns
// the useDashboardQuizzes instance. Quiz editor + nested question editor live
// here; their two-way form state comes in via defineModel.
import { nextTick, ref, watch } from "vue";
import {
  SectionHeader,
  BaseCard,
  StatusBadge,
  EmptyState,
  LoadingState,
  ErrorState,
  BaseModal,
  Button,
  FormField,
  ConfirmDialog,
} from "@/components/dashboard/shared";
import { attemptPercent, questionTypeLabel } from "@/utils/quizLabels";

const props = defineProps({
  quizzes: { type: Array, default: () => [] },
  quizzesLoading: { type: Boolean, default: false },
  quizzesError: { type: [String, null], default: null },
  editingQuiz: { type: [Object, null], default: null },
  editingQuestion: { type: [Object, null], default: null },
  // Chapters a quiz can be attached to ({ id, title, order_index }).
  chapters: { type: Array, default: () => [] },
  // A save or delete that failed, in plain words.
  notice: { type: String, default: "" },
});

const showQuizEditor = defineModel("showQuizEditor", {
  type: Boolean,
  default: false,
});
const quizForm = defineModel("quizForm", { type: Object, required: true });
const showQuestionEditor = defineModel("showQuestionEditor", {
  type: Boolean,
  default: false,
});
const questionForm = defineModel("questionForm", {
  type: Object,
  required: true,
});

const emit = defineEmits([
  "fetch",
  "open-quiz",
  "close-quiz",
  "save-quiz",
  "delete-quiz",
  "open-question",
  "close-question",
  "save-question",
  "delete-question",
]);

// A notice must be seen: it can appear far from the button that caused it
// (a question deleted at the foot of a long quiz), so bring it into view.
const root = ref(null);
watch(
  () => props.notice,
  async (text) => {
    if (!text) return;
    await nextTick();
    root.value
      ?.querySelector?.(".section-notice")
      ?.scrollIntoView?.({ block: "nearest" });
  }
);

// Deleting asks first, in the dashboard's own dialog (it was a browser
// confirm). A quiz takes its questions and its students' results with it.
const pendingDelete = ref(null); // { kind: "quiz" | "question", id, title }

function confirmDelete() {
  const { kind, id } = pendingDelete.value;
  pendingDelete.value = null;
  emit(kind === "quiz" ? "delete-quiz" : "delete-question", id);
}
</script>

<template>
  <section ref="root" class="section">
    <SectionHeader eyebrow="06 · Quizzes" title="Quizzes">
      <template #actions>
        <Button
          v-if="!showQuizEditor"
          variant="solid"
          size="sm"
          @click="$emit('open-quiz')"
          >New quiz</Button
        >
      </template>
    </SectionHeader>

    <!-- With the editor open the notice sits by its Save button instead. -->
    <p
      v-if="notice && !showQuizEditor && !showQuestionEditor"
      class="section-notice"
      role="alert"
    >
      {{ notice }}
    </p>

    <LoadingState v-if="quizzesLoading" message="Loading quizzes…" />
    <ErrorState
      v-else-if="quizzesError"
      :message="quizzesError"
      @retry="$emit('fetch')"
    />

    <EmptyState
      v-else-if="quizzes.length === 0 && !showQuizEditor"
      title="No quizzes yet"
      message="Create quizzes to test student understanding."
      action-label="Create quiz"
      @action="$emit('open-quiz')"
    />

    <!-- Quiz editor (inline panel) -->
    <BaseCard v-else-if="showQuizEditor" padding="lg">
      <div class="card-head">
        <h3 class="card-title">{{ editingQuiz ? "Edit quiz" : "New quiz" }}</h3>
        <Button variant="ghost" size="sm" @click="$emit('close-quiz')"
          >← Back to quizzes</Button
        >
      </div>
      <div class="form-stack">
        <FormField label="Quiz title">
          <input
            v-model="quizForm.title"
            type="text"
            placeholder="e.g., Chapter 1 Quiz"
          />
        </FormField>
        <FormField label="Description">
          <textarea
            v-model="quizForm.description"
            placeholder="Quiz description…"
            rows="2"
          ></textarea>
        </FormField>
        <div class="grid-2">
          <FormField
            label="Chapter"
            hint="Students find a quiz through its chapter."
          >
            <select v-model="quizForm.module_id">
              <option :value="null">Not attached</option>
              <option v-for="c in chapters" :key="c.id" :value="c.id">
                {{ c.order_index }}. {{ c.title }}
              </option>
            </select>
          </FormField>
          <!-- Not a FormField: that is a <label> itself, and it stretched
               the tick box across the column, far from its word. -->
          <div class="quiz-visible">
            <span id="quiz-visible-label" class="field-label-static"
              >Visible to students</span
            >
            <label class="check-row">
              <input
                v-model="quizForm.is_published"
                type="checkbox"
                aria-labelledby="quiz-visible-label"
                aria-describedby="quiz-visible-state"
              />
              <span id="quiz-visible-state">{{
                quizForm.is_published ? "Visible" : "Hidden (draft)"
              }}</span>
            </label>
          </div>
        </div>
        <p
          v-if="quizForm.is_published && !quizForm.module_id"
          class="form-note"
          role="note"
        >
          Visible, but not attached to a chapter, so students still won't find
          it.
        </p>
        <div class="grid-2">
          <FormField label="Time limit (min)">
            <input
              v-model.number="quizForm.time_limit_minutes"
              type="number"
              min="1"
            />
          </FormField>
          <FormField label="Passing score (%)">
            <input
              v-model.number="quizForm.passing_score"
              type="number"
              min="0"
              max="100"
            />
          </FormField>
        </div>
        <label class="check-row">
          <input type="checkbox" v-model="quizForm.allow_multiple_attempts" />
          <span>Allow multiple attempts</span>
        </label>
        <label class="check-row">
          <input type="checkbox" v-model="quizForm.show_correct_answers" />
          <span>Show correct answers after submission</span>
        </label>
        <p
          v-if="notice && !showQuestionEditor"
          class="section-notice"
          role="alert"
        >
          {{ notice }}
        </p>
        <div class="form-actions">
          <Button variant="ghost" size="sm" @click="$emit('close-quiz')"
            >Cancel</Button
          >
          <Button variant="solid" size="sm" @click="$emit('save-quiz')">{{
            editingQuiz ? "Save changes" : "Create quiz"
          }}</Button>
        </div>
      </div>

      <!-- Questions (only when editing existing quiz) -->
      <div v-if="editingQuiz" class="questions-section">
        <div class="card-head">
          <h4 class="card-title sm">
            Questions ({{ quizForm.questions.length }})
          </h4>
          <Button variant="outline" size="sm" @click="$emit('open-question')"
            >+ Add question</Button
          >
        </div>

        <EmptyState
          v-if="quizForm.questions.length === 0"
          title="No questions yet"
          message="Add your first question to get started."
        />

        <div v-else class="stack">
          <BaseCard
            v-for="(question, index) in quizForm.questions"
            :key="question.id"
            padding="md"
          >
            <div class="card-head">
              <div class="q-head-meta">
                <span class="eyebrow-mono">Q{{ index + 1 }}</span>
                <StatusBadge variant="neutral">{{
                  questionTypeLabel(question.question_type)
                }}</StatusBadge>
                <span class="muted-mono"
                  >{{ question.points }} pt{{
                    question.points !== 1 ? "s" : ""
                  }}</span
                >
              </div>
              <div class="btn-row">
                <Button
                  variant="outline"
                  size="sm"
                  @click="$emit('open-question', question)"
                  >Edit</Button
                >
                <Button
                  variant="danger"
                  size="sm"
                  @click="
                    pendingDelete = {
                      kind: 'question',
                      id: question.id,
                      title: question.question_text,
                    }
                  "
                  >Delete</Button
                >
              </div>
            </div>
            <p class="q-text">{{ question.question_text }}</p>
            <div v-if="question.options" class="q-options">
              <div
                v-for="(option, optIndex) in question.options"
                :key="optIndex"
                class="q-option"
                :class="{ correct: option === question.correct_answer }"
              >
                {{ String.fromCharCode(65 + optIndex) }}. {{ option }}
              </div>
            </div>
          </BaseCard>
        </div>
      </div>

      <!-- Question editor modal -->
      <BaseModal
        v-model="showQuestionEditor"
        :title="editingQuestion ? 'Edit question' : 'Add question'"
        size="lg"
      >
        <div class="form-stack">
          <FormField label="Question type">
            <select v-model="questionForm.question_type">
              <option value="multiple_choice">Multiple choice</option>
              <option value="true_false">True/False</option>
              <option value="short_answer">Short answer</option>
            </select>
          </FormField>
          <FormField label="Question">
            <textarea
              v-model="questionForm.question_text"
              placeholder="Enter your question…"
              rows="3"
            ></textarea>
          </FormField>

          <div v-if="questionForm.question_type === 'multiple_choice'">
            <span class="field-label-static">Options</span>
            <div
              v-for="(option, index) in questionForm.options"
              :key="index"
              class="option-input-row"
            >
              <span class="option-letter">{{
                String.fromCharCode(65 + index)
              }}</span>
              <input
                v-model="questionForm.options[index]"
                type="text"
                :placeholder="'Option ' + String.fromCharCode(65 + index)"
                class="option-text-input"
              />
              <label class="radio-label">
                <input
                  type="radio"
                  :value="questionForm.options[index]"
                  v-model="questionForm.correct_answer"
                />
                Correct
              </label>
            </div>
          </div>

          <FormField
            v-else-if="questionForm.question_type === 'true_false'"
            label="Correct answer"
          >
            <div class="radio-row">
              <label class="radio-label"
                ><input
                  type="radio"
                  value="true"
                  v-model="questionForm.correct_answer"
                />
                True</label
              >
              <label class="radio-label"
                ><input
                  type="radio"
                  value="false"
                  v-model="questionForm.correct_answer"
                />
                False</label
              >
            </div>
          </FormField>

          <FormField v-else label="Expected answer (keywords)">
            <input
              v-model="questionForm.correct_answer"
              type="text"
              placeholder="Keywords separated by commas"
            />
          </FormField>

          <FormField label="Points">
            <input v-model.number="questionForm.points" type="number" min="1" />
          </FormField>
          <p v-if="notice" class="section-notice" role="alert">{{ notice }}</p>
        </div>
        <template #footer>
          <Button variant="ghost" size="sm" @click="$emit('close-question')"
            >Cancel</Button
          >
          <Button variant="solid" size="sm" @click="$emit('save-question')">{{
            editingQuestion ? "Save changes" : "Add question"
          }}</Button>
        </template>
      </BaseModal>
    </BaseCard>

    <!-- Quizzes list -->
    <div v-else class="card-grid qz-grid">
      <BaseCard
        v-for="quiz in quizzes"
        :key="quiz.id"
        padding="md"
        class="qz-card"
      >
        <div class="qz-head">
          <h3 class="card-title sm qz-title">{{ quiz.title }}</h3>
          <StatusBadge :variant="quiz.is_published ? 'complete' : 'neutral'">{{
            quiz.is_published ? "Visible" : "Hidden"
          }}</StatusBadge>
        </div>
        <p class="qz-chapter">
          {{ quiz.modules ? quiz.modules.title : "Not attached to a chapter" }}
        </p>
        <div class="meta-row">
          <span>{{ quiz.questionCount }} questions</span>
          <span v-if="quiz.time_limit_minutes"
            >{{ quiz.time_limit_minutes }} min</span
          >
          <span>Pass: {{ quiz.passing_score }}%</span>
        </div>
        <div class="mini-stats">
          <div class="mini-stat">
            <span class="mini-value">{{ quiz.attemptCount }}</span>
            <span class="mini-label">Attempts</span>
          </div>
          <div class="mini-stat">
            <span class="mini-value">{{
              attemptPercent(quiz.avgScore, quiz.attemptCount)
            }}</span>
            <span class="mini-label">Avg score</span>
          </div>
          <div class="mini-stat">
            <span class="mini-value">{{
              attemptPercent(quiz.passRate, quiz.attemptCount)
            }}</span>
            <span class="mini-label">Pass rate</span>
          </div>
        </div>
        <div class="qz-actions">
          <Button variant="outline" size="sm" @click="$emit('open-quiz', quiz)"
            >Edit</Button
          >
          <Button
            variant="danger"
            size="sm"
            @click="
              pendingDelete = { kind: 'quiz', id: quiz.id, title: quiz.title }
            "
            >Delete</Button
          >
        </div>
      </BaseCard>
    </div>

    <ConfirmDialog
      :model-value="!!pendingDelete"
      :title="
        pendingDelete?.kind === 'quiz'
          ? 'Delete this quiz?'
          : 'Delete this question?'
      "
      confirm-label="Delete"
      @update:model-value="(open) => !open && (pendingDelete = null)"
      @confirm="confirmDelete"
    >
      <template v-if="pendingDelete?.kind === 'quiz'">
        <strong>{{ pendingDelete.title }}</strong> will be deleted with all its
        questions and every student's results for it. This can't be undone.
      </template>
      <template v-else>
        “{{ pendingDelete?.title }}” will be removed from the quiz. This can't
        be undone.
      </template>
    </ConfirmDialog>
  </section>
</template>

<style scoped>
/* Must stay the first rule: CSS drops an @import that follows any other
   rule, which unstyled this section in production (OPENBRAIN-57). */
@import "@/styles/dashboard-sections.css";

/* The tick box and its word, level with the Chapter select beside them. */
.quiz-visible .check-row {
  min-height: 42px;
}

/* Quiz cards: title and status, then details, actions last. */
.qz-grid {
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 380px), 1fr));
}
.qz-card {
  display: flex;
  flex-direction: column;
}
.qz-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}
.qz-title {
  margin: 0;
}
.qz-chapter {
  margin: 4px 0 12px;
  font-family: var(--font-mono);
  font-size: var(--ui-size-12);
  color: rgb(var(--color-mute));
}
.qz-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: auto;
  padding-top: 14px;
  border-top: 1px solid rgb(var(--color-line));
}
.qz-card .mini-stats {
  margin-bottom: 14px;
}

.form-note {
  margin: 0;
  font-family: var(--font-ui);
  font-size: var(--ui-size-13);
  color: rgb(var(--color-ink));
  background: rgb(var(--color-warn) / 0.14);
  padding: 8px 12px;
  border-radius: var(--radius-control);
}
/* Brought into view when it appears: not flush against the screen's edge. */
.section-notice {
  scroll-margin-block: 1rem;
}
</style>
