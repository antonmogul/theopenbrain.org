-- OPENBRAIN-70: quiz answers stay on the server.
--
-- What was wrong (found in the OPENBRAIN-67 audit, 3 Dec 2026):
--   * quiz_questions had "Anyone can read quiz questions" USING (true), so
--     the site's public key returned every question WITH correct_answer.
--   * "Creators and professors manage quiz questions" was FOR ALL, so any
--     professor could read and rewrite any quiz's questions.
--   * "Anyone can read published quizzes" checked that the quiz's chapter or
--     course was published, not the quiz's own is_published, so a quiz
--     marked hidden was readable through the API.
--   * "Creators and professors can manage quizzes" let any professor read
--     and rewrite every quiz.
--   * The page graded the quiz in the browser and wrote its own score:
--     "Students manage own quiz attempts" was FOR ALL.
--
-- What this does:
--   1. quiz_questions: nobody reads the table but creators and the
--      professor who owns the quiz. anon loses every privilege on it.
--   2. get_quiz(quiz) hands a reader a published quiz and its questions
--      without correct_answer and answer_keywords. quiz_question_counts()
--      gives the "8 questions" on quiz cards.
--   3. submit_quiz(quiz, answers) grades on the server, stores the attempt
--      and its answers for the signed-in reader, and returns the score with
--      per-question feedback. The correct answers leave the server only
--      here, after submission, and only when the quiz shows them.
--   4. quizzes: readable when is_published and its chapter or course is
--      published; creators read and write all, a professor their own.
--   5. quiz_attempts / quiz_answers: a reader reads their own and writes
--      neither. submit_quiz is the only way a score is recorded.
--
-- ORDER: deploy the app first, then push this. The app asks for get_quiz
-- and falls back to the old direct read while the function is missing, so
-- it works before and after. An app from before OPENBRAIN-70 cannot show a
-- quiz once this is pushed.
--
-- Safe to run twice: every policy this creates is dropped first and the
-- functions are CREATE OR REPLACE.

-- ── helpers ────────────────────────────────────────────────────────────────

-- A quiz a reader may take: marked visible, in a published chapter or course.
create or replace function public.quiz_is_open(p_quiz_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from quizzes q
    where q.id = p_quiz_id
      and q.is_published is true
      and (
        exists (
          select 1 from modules m
          where m.id = q.module_id and m.status = 'published'
        )
        or exists (
          select 1 from courses c
          where c.id = q.course_id and c.is_published is true
        )
      )
  );
$$;

-- The professor who owns a quiz: they made it, or it belongs to their course.
-- (Creators are handled by is_creator() in the policies.)
create or replace function public.owns_quiz(p_quiz_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.has_any_role(array['professor'])
    and exists (
      select 1
      from quizzes q
      left join courses c on c.id = q.course_id
      where q.id = p_quiz_id
        and (q.created_by = auth.uid() or c.professor_id = auth.uid())
    );
$$;

revoke all on function public.quiz_is_open(uuid) from public;
revoke all on function public.owns_quiz(uuid) from public;
grant execute on function public.quiz_is_open(uuid) to anon, authenticated;
grant execute on function public.owns_quiz(uuid) to authenticated;

-- ── policies: start from nothing on the four tables ────────────────────────
-- Dropped by lookup, not by name, so a policy added by hand in the SQL
-- editor cannot survive and keep the answers readable.
do $$
declare
  p record;
begin
  for p in
    select policyname, tablename
    from pg_policies
    where schemaname = 'public'
      and tablename in ('quizzes', 'quiz_questions', 'quiz_attempts', 'quiz_answers')
  loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

alter table public.quizzes enable row level security;
alter table public.quiz_questions enable row level security;
alter table public.quiz_attempts enable row level security;
alter table public.quiz_answers enable row level security;

-- quizzes
create policy "Read open quizzes"
  on public.quizzes for select
  using (
    is_published is true
    and (
      exists (
        select 1 from public.modules m
        where m.id = quizzes.module_id and m.status = 'published'
      )
      or exists (
        select 1 from public.courses c
        where c.id = quizzes.course_id and c.is_published is true
      )
    )
  );

create policy "Creators manage quizzes"
  on public.quizzes for all
  to authenticated
  using (public.is_creator())
  with check (public.is_creator());

create policy "Professors manage their own quizzes"
  on public.quizzes for all
  to authenticated
  using (
    public.has_any_role(array['professor'])
    and (
      created_by = auth.uid()
      or exists (
        select 1 from public.courses c
        where c.id = quizzes.course_id and c.professor_id = auth.uid()
      )
    )
  )
  with check (
    public.has_any_role(array['professor'])
    and (
      created_by = auth.uid()
      or exists (
        select 1 from public.courses c
        where c.id = quizzes.course_id and c.professor_id = auth.uid()
      )
    )
  );

-- quiz_questions: no read for readers at all. They go through get_quiz.
create policy "Creators manage quiz questions"
  on public.quiz_questions for all
  to authenticated
  using (public.is_creator())
  with check (public.is_creator());

create policy "Professors manage their own quiz questions"
  on public.quiz_questions for all
  to authenticated
  using (public.owns_quiz(quiz_id))
  with check (public.owns_quiz(quiz_id));

revoke all on public.quiz_questions from anon;

-- quiz_attempts: read only. submit_quiz writes them.
create policy "Readers read their own quiz attempts"
  on public.quiz_attempts for select
  to authenticated
  using (auth.uid() = student_id or auth.uid() = user_id);

create policy "Creators read quiz attempts"
  on public.quiz_attempts for select
  to authenticated
  using (public.is_creator());

create policy "Professors read their students' quiz attempts"
  on public.quiz_attempts for select
  to authenticated
  using (
    exists (
      select 1
      from public.course_enrollments e
      join public.courses c on c.id = e.course_id
      where c.professor_id = auth.uid()
        and e.student_id = quiz_attempts.student_id
    )
  );

-- Nobody deletes an attempt directly. Deleting a quiz removes its attempts
-- and answers through the foreign keys' ON DELETE CASCADE.

-- quiz_answers: read only, a reader's own. They hold is_correct, which is
-- only ever written after the attempt is finished.
create policy "Readers read their own quiz answers"
  on public.quiz_answers for select
  to authenticated
  using (
    exists (
      select 1 from public.quiz_attempts a
      where a.id = quiz_answers.attempt_id
        and (a.student_id = auth.uid() or a.user_id = auth.uid())
    )
  );

revoke all on public.quiz_attempts from anon;
revoke all on public.quiz_answers from anon;

-- ── get_quiz: a quiz to take, without its answers ──────────────────────────
-- STABLE, so PostgREST serves it to a GET. Returns null for a quiz that is
-- missing, hidden or in an unpublished chapter: the page says "not found"
-- for all three. Options stored as objects keep only their id and text.
create or replace function public.get_quiz(p_quiz_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', q.id,
    'title', q.title,
    'description', q.description,
    'instructions', q.instructions,
    'module_id', q.module_id,
    'section_id', q.section_id,
    'course_id', q.course_id,
    'time_limit_minutes', q.time_limit_minutes,
    'passing_score', q.passing_score,
    'allow_multiple_attempts', q.allow_multiple_attempts,
    'show_correct_answers', q.show_correct_answers,
    'is_published', q.is_published,
    'quiz_questions', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', qq.id,
            'quiz_id', qq.quiz_id,
            'question_text', qq.question_text,
            'question_type', qq.question_type,
            'options', case
              when jsonb_typeof(qq.options) = 'array' then (
                select coalesce(jsonb_agg(
                  case
                    when jsonb_typeof(o.item) = 'object' then
                      jsonb_strip_nulls(jsonb_build_object(
                        'id', o.item -> 'id',
                        'text', o.item -> 'text'
                      ))
                    else o.item
                  end
                  order by o.position
                ), '[]'::jsonb)
                from jsonb_array_elements(qq.options)
                  with ordinality as o(item, position)
              )
              else null
            end,
            'points', qq.points,
            'order_index', qq.order_index
          )
          order by qq.order_index
        )
        from quiz_questions qq
        where qq.quiz_id = q.id
      ),
      '[]'::jsonb
    )
  )
  from quizzes q
  where q.id = p_quiz_id
    and public.quiz_is_open(q.id);
$$;

revoke all on function public.get_quiz(uuid) from public;
grant execute on function public.get_quiz(uuid) to anon, authenticated;

-- ── quiz_question_counts: "8 questions" on a quiz card ─────────────────────
-- Counts only for quizzes the caller may see, so a hidden quiz's size does
-- not leak either.
create or replace function public.quiz_question_counts(p_quiz_ids uuid[])
returns table (quiz_id uuid, question_count integer)
language sql
stable
security definer
set search_path = public
as $$
  select q.id, count(qq.id)::integer
  from quizzes q
  left join quiz_questions qq on qq.quiz_id = q.id
  where q.id = any (p_quiz_ids)
    and (
      public.quiz_is_open(q.id)
      or public.is_creator()
      or public.owns_quiz(q.id)
    )
  group by q.id;
$$;

revoke all on function public.quiz_question_counts(uuid[]) from public;
grant execute on function public.quiz_question_counts(uuid[]) to anon, authenticated;

-- ── submit_quiz: grade, store, and only then show the answers ──────────────
-- p_answers is { "<question id>": "<the answer as text>" }. Every question
-- of the quiz is graded; one that was not answered is wrong. Grading is what
-- the page did: the option's text must equal correct_answer, and a short
-- answer is compared without case or outer spaces. The score is the share
-- of questions answered correctly, 0–100, so total_points is 100 (the
-- dashboards divide score by total_points).
create or replace function public.submit_quiz(
  p_quiz_id uuid,
  p_answers jsonb,
  p_started_at timestamptz default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_quiz quizzes%rowtype;
  v_attempt uuid;
  v_total integer := 0;
  v_correct integer := 0;
  v_score integer := 0;
  v_passing integer;
  v_passed boolean;
  v_seconds integer;
  v_feedback jsonb := '[]'::jsonb;
  v_given text;
  v_right boolean;
  qq record;
begin
  if v_user is null then
    raise exception 'Sign in to take a quiz' using errcode = '42501';
  end if;

  select * into v_quiz from quizzes where id = p_quiz_id;
  if not found or not public.quiz_is_open(p_quiz_id) then
    raise exception 'quiz_not_available' using errcode = 'P0001';
  end if;

  if jsonb_typeof(coalesce(p_answers, '{}'::jsonb)) <> 'object' then
    raise exception 'answers must be an object of question id to answer'
      using errcode = '22023';
  end if;

  -- The start time comes from the page and only feeds "time taken": a time
  -- in the future or more than a day old is ignored.
  if p_started_at is not null
     and p_started_at <= now()
     and p_started_at > now() - interval '1 day' then
    v_seconds := floor(extract(epoch from now() - p_started_at))::integer;
  end if;

  insert into quiz_attempts (quiz_id, student_id, user_id, started_at, status)
  values (
    p_quiz_id,
    v_user,
    v_user,
    case when v_seconds is null then now() else p_started_at end,
    'in_progress'
  )
  returning id into v_attempt;

  for qq in
    select id, question_type, correct_answer, points
    from quiz_questions
    where quiz_id = p_quiz_id
    order by order_index
  loop
    v_total := v_total + 1;
    v_given := nullif(p_answers ->> qq.id::text, '');
    v_right := v_given is not null
      and qq.correct_answer is not null
      and case
        when qq.question_type = 'short_answer'
          then lower(btrim(v_given)) = lower(btrim(qq.correct_answer))
        else v_given = qq.correct_answer
      end;
    if v_right then
      v_correct := v_correct + 1;
    end if;

    insert into quiz_answers
      (attempt_id, question_id, answer_text, selected_answer, is_correct, points_earned)
    values (
      v_attempt,
      qq.id,
      v_given,
      v_given,
      v_right,
      case when v_right then coalesce(qq.points, 1) else 0 end
    );

    v_feedback := v_feedback || jsonb_build_array(
      jsonb_strip_nulls(jsonb_build_object(
        'question_id', qq.id,
        'is_correct', v_right,
        'correct_answer',
          case when v_quiz.show_correct_answers is not false
            then qq.correct_answer end
      ))
    );
  end loop;

  if v_total > 0 then
    v_score := round(v_correct * 100.0 / v_total)::integer;
  end if;
  v_passing := coalesce(v_quiz.passing_score, 70);
  v_passed := v_score >= v_passing;

  update quiz_attempts
  set status = 'completed',
      completed_at = now(),
      score = v_score,
      total_points = 100,
      earned_points = v_score,
      passed = v_passed,
      time_taken_seconds = v_seconds,
      time_spent_seconds = v_seconds
  where id = v_attempt;

  return jsonb_build_object(
    'attempt_id', v_attempt,
    'score', v_score,
    'passed', v_passed,
    'correct_count', v_correct,
    'total', v_total,
    'passing_score', v_passing,
    'time_taken_seconds', v_seconds,
    'answers_shown', v_quiz.show_correct_answers is not false,
    'feedback', v_feedback
  );
end;
$$;

revoke all on function public.submit_quiz(uuid, jsonb, timestamptz) from public;
revoke all on function public.submit_quiz(uuid, jsonb, timestamptz) from anon;
grant execute on function public.submit_quiz(uuid, jsonb, timestamptz) to authenticated;

-- PostgREST caches the schema: tell it about the new functions.
notify pgrst, 'reload schema';

-- ── self-check: fail the migration if the answers are still readable ───────
do $$
declare
  n int;
begin
  if has_table_privilege('anon', 'public.quiz_questions', 'SELECT') then
    raise exception 'quiz answers: anon can still read quiz_questions';
  end if;
  if has_column_privilege('anon', 'public.quiz_questions', 'correct_answer', 'SELECT') then
    raise exception 'quiz answers: anon can still read quiz_questions.correct_answer';
  end if;

  if not (select relrowsecurity from pg_class where oid = 'public.quiz_questions'::regclass) then
    raise exception 'quiz answers: row level security is off on quiz_questions';
  end if;

  -- The only policies on quiz_questions are the two above, both for signed-in
  -- owners; none may be open, and none may apply to anon or to everyone.
  select count(*) into n
  from pg_policies
  where schemaname = 'public'
    and tablename = 'quiz_questions'
    and (
      policyname not in (
        'Creators manage quiz questions',
        'Professors manage their own quiz questions'
      )
      or coalesce(qual, '') = 'true'
      or roles && array['public', 'anon']::name[]
    );
  if n > 0 then
    raise exception 'quiz answers: % unexpected or open policies on quiz_questions', n;
  end if;

  -- Nobody writes an attempt or an answer directly: only read policies
  -- exist on those two tables.
  select count(*) into n
  from pg_policies
  where schemaname = 'public'
    and tablename in ('quiz_attempts', 'quiz_answers')
    and cmd <> 'SELECT';
  if n > 0 then
    raise exception 'quiz answers: % write policies left on attempts or answers', n;
  end if;

  -- The read policy on quizzes asks for is_published.
  select count(*) into n
  from pg_policies
  where schemaname = 'public'
    and tablename = 'quizzes'
    and cmd = 'SELECT'
    and qual not ilike '%is_published%';
  if n > 0 then
    raise exception 'quiz answers: a quizzes read policy ignores is_published';
  end if;

  if has_function_privilege('anon', 'public.submit_quiz(uuid, jsonb, timestamptz)', 'EXECUTE') then
    raise exception 'quiz answers: anon can call submit_quiz';
  end if;

  -- get_quiz must not hand out an answer, whatever the quiz.
  if exists (
    select 1
    from quizzes q
    where public.get_quiz(q.id)::text ~ '"(correct_answer|answer_keywords)"'
  ) then
    raise exception 'quiz answers: get_quiz returns an answer';
  end if;
end $$;
