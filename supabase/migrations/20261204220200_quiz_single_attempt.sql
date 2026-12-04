-- OPENBRAIN-73: a quiz that may be taken once is taken once.
--
-- quizzes.allow_multiple_attempts has been stored since the first schema and
-- never enforced: a student could hand the same quiz in as often as they
-- liked, whatever the professor chose. From this migration submit_quiz()
-- refuses, with `quiz_already_taken`, a reader who already has a completed
-- attempt at a quiz whose allow_multiple_attempts is false. Nothing is
-- written for a refused submission.
--
-- This is `create or replace` of submit_quiz() ONLY. The function below is
-- the one from 20261203700000_quiz_answers_server_side.sql, character for
-- character, with one block added between the two OPENBRAIN-73 marks
-- (src/__tests__/quizSingleAttempt.test.js holds the two files to that).
-- Same signature, same grading, same result, same grants. No table, policy
-- or other function is touched.
--
-- Who it changes anything for: only readers of a quiz whose
-- allow_multiple_attempts is false who try again. True and null (the
-- column's default is true) behave as before. Attempts left "in_progress"
-- by the page before OPENBRAIN-70 do not count: only a completed attempt.
-- Creators and professors are held to it like anyone else when they take a
-- quiz themselves.
--
-- Before pushing, look at which quizzes are set to one attempt:
--   select id, title, allow_multiple_attempts from quizzes;
-- The professor's quiz form used to save "Max attempts: 1" as false without
-- saying so, so a quiz may be single-attempt by accident. The form in the
-- same pull request shows the setting as a tick box.
--
-- Safe before or after the app deploy. The page checks for an earlier
-- attempt itself and shows the earlier score instead of "Start"; an old
-- page that does submit a second time gets the refusal and shows its
-- ordinary "your answers weren't sent" line.
--
-- Idempotent: create or replace, and grants that are already there.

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

  -- OPENBRAIN-73 ▼ one attempt when the quiz says so.
  -- allow_multiple_attempts = false: a reader who has a completed attempt
  -- is refused, before anything is written. Null and true mean "as often
  -- as you like", which is the column's default. The lock makes two
  -- submissions sent at once by the same reader take turns, so both cannot
  -- pass the check; it is released when the transaction ends.
  if v_quiz.allow_multiple_attempts is false then
    perform pg_advisory_xact_lock(
      hashtextextended(v_user::text || ':' || p_quiz_id::text, 0)
    );
    if exists (
      select 1
      from quiz_attempts a
      where a.quiz_id = p_quiz_id
        and (a.student_id = v_user or a.user_id = v_user)
        and a.status = 'completed'
    ) then
      raise exception 'quiz_already_taken'
        using errcode = 'P0001',
              hint = 'This quiz can be taken once, and this reader has already taken it.';
    end if;
  end if;
  -- OPENBRAIN-73 ▲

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

revoke all on function public.submit_quiz(uuid, jsonb, timestamptz) from public;
revoke all on function public.submit_quiz(uuid, jsonb, timestamptz) from anon;
grant execute on function public.submit_quiz(uuid, jsonb, timestamptz) to authenticated;

notify pgrst, 'reload schema';

-- ── self-check: fail the push if it did not land as described ───────────────
do $$
declare
  f record;
  v_body text;
begin
  select p.prosecdef, p.proconfig, p.provolatile
  into f
  from pg_proc p
  where p.oid = 'public.submit_quiz(uuid, jsonb, timestamptz)'::regprocedure;

  if not f.prosecdef then
    raise exception 'submit_quiz: not SECURITY DEFINER';
  end if;
  if f.proconfig is null
     or not exists (
       select 1 from unnest(f.proconfig) c where c = 'search_path=public'
     ) then
    raise exception 'submit_quiz: search_path is not pinned to public';
  end if;
  if f.provolatile <> 'v' then
    raise exception 'submit_quiz: must be VOLATILE, so PostgREST only serves it to a POST';
  end if;
  if has_function_privilege('anon', 'public.submit_quiz(uuid, jsonb, timestamptz)', 'EXECUTE') then
    raise exception 'submit_quiz: anon can call it';
  end if;
  if not has_function_privilege('authenticated', 'public.submit_quiz(uuid, jsonb, timestamptz)', 'EXECUTE') then
    raise exception 'submit_quiz: signed-in users cannot call it';
  end if;

  v_body := pg_get_functiondef('public.submit_quiz(uuid, jsonb, timestamptz)'::regprocedure);
  if position('quiz_already_taken' in v_body) = 0 then
    raise exception 'submit_quiz: the single-attempt refusal is missing';
  end if;
  -- What 20261203700000 put there must still be there.
  if position('quiz_is_open(p_quiz_id)' in v_body) = 0
     or position('quiz_not_available' in v_body) = 0 then
    raise exception 'submit_quiz: the hidden-quiz check is missing';
  end if;
  if position('show_correct_answers is not false' in v_body) = 0 then
    raise exception 'submit_quiz: the rule that hides correct answers is missing';
  end if;
  if (select count(*) from pg_proc where proname = 'submit_quiz' and pronamespace = 'public'::regnamespace) <> 1 then
    raise exception 'submit_quiz: more than one function has this name';
  end if;
end $$;
