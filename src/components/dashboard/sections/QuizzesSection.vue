<script setup>
// Creator-dashboard "Quizzes" section (#11 split). Presentational: parent owns
// the useDashboardQuizzes instance. Quiz editor + nested question editor live
// here; their two-way form state comes in via defineModel.
import { publicAsset } from "@/helper/publicAsset.mjs";
import { coverForModule } from "@/helper/chapterCover";
import { countOf } from "@/utils/format";
import { computed, nextTick, ref, watch } from "vue";
import {
  SectionHeader,
  FilterChips,
  SearchInput,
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
import {
  attemptPercent,
  questionTypeLabel,
  BOOLEAN_OPTIONS,
} from "@/utils/quizLabels";

const props = defineProps({
  quizzes: { type: Array, default: () => [] },
  quizzesLoading: { type: Boolean, default: false },
  quizSaving: Boolean,
  questionSaving: Boolean,
  quizzesError: { type: [String, null], default: null },
  editingQuiz: { type: [Object, null], default: null },
  editingQuestion: { type: [Object, null], default: null },
  // Chapters a quiz can be attached to ({ id, title, order_index }).
  chapters: { type: Array, default: () => [] },
  // A save or delete that failed, in plain words.
  notice: { type: String, default: "" },
});

const covers = computed(
  () =>
    new Map(
      props.chapters.map((chapter) => [
        chapter.id,
        publicAsset(coverForModule(chapter)),
      ])
    )
);
const search = ref("");
const visibility = ref("all");
const options = [
  { value: "all", label: "All" },
  { value: "visible", label: "Visible" },
  { value: "hidden", label: "Hidden" },
];
const visibleQuizzes = computed(() => {
  const term = search.value.trim().toLowerCase();
  return props.quizzes.filter(
    (quiz) =>
      (visibility.value === "all" ||
        Boolean(quiz.is_published) === (visibility.value === "visible")) &&
      [quiz.title, quiz.modules?.title].some((text) =>
        text?.toLowerCase().includes(term)
      )
  );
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

// The answer is stored as text. Keep it in sync when its option is edited.
function editOption(index, text) {
  const form = questionForm.value;
  if (form.options[index] && form.correct_answer === form.options[index])
    form.correct_answer = text;
  form.options[index] = text;
}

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
    <SectionHeader
      eyebrow="Book"
      :title="
        showQuizEditor ? (editingQuiz ? 'Edit quiz' : 'New quiz') : 'Quizzes'
      "
    >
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

    <LoadingState
      v-if="quizzesLoading && !showQuizEditor"
      message="Loading quizzes…"
    />
    <ErrorState
      v-else-if="quizzesError && !showQuizEditor"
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
        <h3 class="card-title">Quiz details</h3>
        <Button variant="ghost" size="sm" @click="$emit('close-quiz')"
          >← Back to quizzes</Button
        >
      </div>
      <form class="form-stack" @submit.prevent="$emit('save-quiz')">
        <FormField label="Quiz title" required>
          <input
            v-model.trim="quizForm.title"
            required
            pattern=".*\S.*"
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
              required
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
          <Button
            variant="solid"
            type="submit"
            size="sm"
            :loading="quizSaving"
            >{{
              editingQuiz ? "Save changes" : "Create quiz & add questions"
            }}</Button
          >
        </div>
      </form>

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
            <p
              v-if="
                question.question_type === 'true_false' &&
                !BOOLEAN_OPTIONS.includes(question.correct_answer)
              "
              class="answer-warning"
            >
              Check this answer before students take the quiz. Edit the
              question, confirm True or False and save to match the quiz grader.
            </p>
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
            <select
              v-model="questionForm.question_type"
              @change="questionForm.correct_answer = ''"
            >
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
            <p class="question-hint">
              Enter at least two different options and mark the correct one.
              Blank options are left out.
            </p>
            <div
              v-for="(option, index) in questionForm.options"
              :key="index"
              class="option-input-row"
            >
              <span class="option-letter">{{
                String.fromCharCode(65 + index)
              }}</span>
              <input
                :value="option"
                :aria-label="'Option ' + String.fromCharCode(65 + index)"
                @input="editOption(index, $event.target.value)"
                type="text"
                :placeholder="'Option ' + String.fromCharCode(65 + index)"
                class="option-text-input"
              />
              <label class="radio-label">
                <input
                  type="radio"
                  name="correct-option"
                  :aria-label="
                    'Option ' + String.fromCharCode(65 + index) + ' is correct'
                  "
                  :checked="!!option && option === questionForm.correct_answer"
                  :disabled="!option.trim()"
                  @change="questionForm.correct_answer = option"
                />
                Correct
              </label>
            </div>
          </div>

          <fieldset
            class="boolean-answer"
            v-else-if="questionForm.question_type === 'true_false'"
          >
            <legend>Correct answer</legend>
            <div class="radio-row">
              <label
                v-for="choice in BOOLEAN_OPTIONS"
                :key="choice"
                class="radio-label"
              >
                <input
                  type="radio"
                  name="boolean-answer"
                  :value="choice"
                  v-model="questionForm.correct_answer"
                />
                {{ choice }}
              </label>
            </div>
          </fieldset>

          <FormField
            v-else
            label="Expected answer"
            hint="The answer must match exactly, ignoring capitalisation and spaces at the beginning or end."
          >
            <input
              v-model="questionForm.correct_answer"
              type="text"
              placeholder="Enter one answer"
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
          <Button
            variant="solid"
            size="sm"
            :loading="questionSaving"
            @click="$emit('save-question')"
            >{{ editingQuestion ? "Save changes" : "Add question" }}</Button
          >
        </template>
      </BaseModal>
    </BaseCard>

    <!-- Quizzes list -->
    <template v-else>
      <div
        v-if="quizzes.length > 1 || search || visibility !== 'all'"
        class="filters-bar"
      >
        <FilterChips v-model="visibility" :options="options" />
        <SearchInput
          v-model="search"
          class="search-grow"
          placeholder="Search by quiz or chapter"
          :debounce="100"
        />
      </div>
      <EmptyState
        v-if="!visibleQuizzes.length"
        title="No matching quizzes"
        action-label="Clear filters"
        @action="
          search = '';
          visibility = 'all';
        "
      />
      <div v-else class="card-grid qz-grid">
        <BaseCard
          v-for="quiz in visibleQuizzes"
          :key="quiz.id"
          padding="md"
          class="qz-card"
        >
          <img
            v-if="covers.has(quiz.module_id)"
            :src="covers.get(quiz.module_id)"
            class="qz-cover"
            alt=""
            loading="lazy"
          />
          <div class="qz-head">
            <h3 class="card-title qz-title">{{ quiz.title }}</h3>
            <StatusBadge
              :variant="quiz.is_published ? 'complete' : 'neutral'"
              >{{ quiz.is_published ? "Visible" : "Hidden" }}</StatusBadge
            >
          </div>
          <p class="qz-chapter">
            {{
              quiz.modules ? quiz.modules.title : "Not attached to a chapter"
            }}
          </p>
          <div class="meta-row">
            <span>{{ countOf(quiz.questionCount, "question") }}</span>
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
            <Button
              variant="solid"
              size="sm"
              :aria-label="'Edit quiz ' + quiz.title"
              @click="$emit('open-quiz', quiz)"
              >Edit</Button
            >
            <Button
              variant="danger"
              size="sm"
              :aria-label="'Delete quiz ' + quiz.title"
              @click="
                pendingDelete = { kind: 'quiz', id: quiz.id, title: quiz.title }
              "
              >Delete</Button
            >
          </div>
        </BaseCard>
      </div>
    </template>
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

.form-actions {
  flex-wrap: wrap;
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding-top: 16px;
  border-top: 1px solid rgb(var(--color-line));
}
.check-row,
.radio-label {
  display: flex;
  align-items: center;
  gap: 8px;
  font-family: var(--font-body);
  font-size: 0.875rem;
  color: rgb(var(--color-ink));
  cursor: pointer;
}
.radio-row {
  display: flex;
  flex-wrap: wrap;
  gap: 20px;
}
.check-row input[type="checkbox"],
.radio-label input {
  accent-color: rgb(var(--color-accent));
}
.field-label-static {
  display: block;
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  text-transform: uppercase;
  letter-spacing: 0.1em;
  color: rgb(var(--color-mute));
  margin-bottom: 8px;
}

.questions-section {
  margin-top: 24px;
  padding-top: 24px;
  border-top: 1px solid rgb(var(--color-line));
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.q-head-meta {
  display: flex;
  align-items: center;
  gap: 10px;
}
.q-text {
  font-family: var(--font-body);
  font-size: 0.9375rem;
  color: rgb(var(--color-ink));
  line-height: 1.5;
  margin: 0 0 12px;
}
.q-options {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.q-option {
  font-family: var(--font-body);
  font-size: 0.8125rem;
  color: rgb(var(--color-ink));
  padding: 8px 12px;
  border: 1px solid rgb(var(--color-line));
  border-radius: var(--radius-control);
}
.q-option.correct {
  border-color: rgb(var(--color-complete));
  background: rgb(var(--color-complete) / 0.1);
  /* Teal on its own tint was 1.7 : 1. */
  color: color-mix(
    in srgb,
    rgb(var(--color-complete)) 45%,
    rgb(var(--color-ink))
  );
}
.option-input-row {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 10px;
}
.option-letter {
  width: 28px;
  height: 28px;
  border-radius: 999px;
  flex: none;
  display: grid;
  place-items: center;
  background: rgb(var(--color-ink) / 0.06);
  font-family: var(--font-mono);
  font-size: 0.75rem;
  color: rgb(var(--color-mute));
}
.option-text-input {
  flex: 1;
  border: 1px solid rgb(var(--color-line));
  border-radius: var(--radius-control);
  background: transparent;
  padding: 9px 12px;
  font-family: var(--font-body);
  font-size: 0.875rem;
  color: rgb(var(--color-ink));
  outline: none;
  transition: border-color 0.12s ease;
}
.option-text-input:focus {
  border-color: rgb(var(--color-ink));
}

.answer-warning {
  padding: 0.75rem 1rem;
  background: rgb(var(--color-warn) / 0.14);
  border-inline-start: 3px solid rgb(var(--color-warn));
  margin: 0.625rem 0 0;
  font-size: var(--ui-size-14);
}
.question-hint {
  color: rgb(var(--color-mute));
  font-size: var(--ui-size-14);
  margin: 0.25rem 0 0.625rem;
}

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
.qz-cover {
  height: 8rem;
  object-fit: cover;
  object-position: 50% 25%;
  max-width: none;
  margin: -1.25rem -1.25rem 1.25rem;
}
.boolean-answer {
  margin: 0;
  padding: 0;
  border: 0;
}
.boolean-answer legend {
  margin-bottom: 0.5rem;
  font-weight: 500;
}
.qz-head {
  display: grid;
  grid-template-columns: minmax(0, 1fr) max-content;
  align-items: start;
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
  justify-content: space-between;
  gap: 8px;
  margin-top: auto;
  padding-top: 14px;
  border-top: 1px solid rgb(var(--color-line));
}
.qz-card .mini-stats {
  flex-wrap: wrap;
  gap: 0.75rem 1rem;
  justify-content: space-between;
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
