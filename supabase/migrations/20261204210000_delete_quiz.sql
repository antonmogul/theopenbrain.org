-- OPENBRAIN-72 (D5): deleting a quiz is one step.
--
-- What was wrong (the OPENBRAIN-67 audit, 3 Dec 2026): the creator dashboard
-- deleted a quiz in three requests (its questions, its students' attempts,
-- the quiz). A failure after the first left a quiz with no questions, and
-- since 20261203700000 nobody may delete an attempt directly, so the second
-- request had become a silent no-op.
--
-- What this does: delete_quiz(p_quiz_id) removes the quiz, its questions,
-- its students' attempts and their answers in one transaction, for a creator
-- or the professor who owns the quiz (the same two who may delete the quizzes
-- row today), and returns what went:
--   { "id", "title", "questions": n, "attempts": n }
-- or null when there is no such quiz (someone else already deleted it).
-- Anyone else gets 42501, which PostgREST answers with 403.
--
-- The children are deleted by name, not left to the foreign keys' ON DELETE
-- CASCADE, so the function is right whatever the keys say and can count.
--
-- ORDER: deploy the app first or push this first, either works. Until the
-- function exists PostgREST answers 404 and the dashboard deletes the quizzes
-- row alone, in one request, which the foreign keys cascade (or refuse
-- whole). Nothing else changes: no table, policy or grant on a table.
--
-- Safe to run twice: CREATE OR REPLACE, and the grants are restated.

create or replace function public.delete_quiz(p_quiz_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_title text;
  v_questions integer;
  v_attempts integer;
begin
  -- Lock the quiz, so two people deleting it at once get one answer each.
  select q.title into v_title
  from quizzes q
  where q.id = p_quiz_id
  for update;
  if not found then
    return null;
  end if;

  if not (public.is_creator() or public.owns_quiz(p_quiz_id)) then
    raise exception 'Only a creator or the professor who owns a quiz can delete it'
      using errcode = '42501';
  end if;

  delete from quiz_answers a
  where a.attempt_id in (select t.id from quiz_attempts t where t.quiz_id = p_quiz_id)
     or a.question_id in (select qq.id from quiz_questions qq where qq.quiz_id = p_quiz_id);

  delete from quiz_attempts t where t.quiz_id = p_quiz_id;
  get diagnostics v_attempts = row_count;

  delete from quiz_questions qq where qq.quiz_id = p_quiz_id;
  get diagnostics v_questions = row_count;

  delete from quizzes q where q.id = p_quiz_id;

  return jsonb_build_object(
    'id', p_quiz_id,
    'title', v_title,
    'questions', v_questions,
    'attempts', v_attempts
  );
end;
$$;

comment on function public.delete_quiz(uuid) is
  'Deletes a quiz with its questions, attempts and answers in one transaction (creator, or the professor who owns it). OPENBRAIN-72.';

revoke all on function public.delete_quiz(uuid) from public;
revoke all on function public.delete_quiz(uuid) from anon;
grant execute on function public.delete_quiz(uuid) to authenticated;

-- ── self-check: fail the push rather than leave the function open ──────────
do $$
declare
  f record;
begin
  select p.prosecdef, p.proconfig
  into f
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'delete_quiz'
    and pg_get_function_identity_arguments(p.oid) = 'p_quiz_id uuid';
  if not found then
    raise exception 'delete_quiz(uuid) was not created';
  end if;
  if not f.prosecdef then
    raise exception 'delete_quiz must be SECURITY DEFINER: readers cannot delete attempts';
  end if;
  if f.proconfig is null or not ('search_path=public' = any (f.proconfig)) then
    raise exception 'delete_quiz must pin search_path';
  end if;
  if has_function_privilege('anon', 'public.delete_quiz(uuid)', 'execute') then
    raise exception 'anon must not be able to call delete_quiz';
  end if;
  if not has_function_privilege('authenticated', 'public.delete_quiz(uuid)', 'execute') then
    raise exception 'authenticated must be able to call delete_quiz';
  end if;
  -- It leans on these two for who may delete.
  if to_regprocedure('public.is_creator()') is null
     or to_regprocedure('public.owns_quiz(uuid)') is null then
    raise exception 'delete_quiz needs is_creator() and owns_quiz(uuid) (20261203700000)';
  end if;
end $$;
