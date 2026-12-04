-- OPENBRAIN-73 (P5): delete a course in one step.
--
-- What was wrong (the OPENBRAIN-67 audit, P5): the professor dashboard
-- deleted a course with three requests in a row (its enrolments, its chapter
-- list, the course) behind a browser confirm that did not say what went
-- with it. A failure in the middle left a course with no students or no
-- chapters, and the page could not say how much had gone.
--
-- What this does: delete_course(course) removes the course in one
-- transaction and says what went with it. Only the professor who owns the
-- course may call it, which is the rule the "Professors manage own courses"
-- policy already holds: no one gains or loses access here.
--
-- What goes with a course, through the foreign keys that already exist
-- (ON DELETE CASCADE): its enrolments, its chapter list (the chapters stay
-- in the book), its quizzes with their questions and every student's
-- attempts and answers, its flashcards, and reading progress recorded for
-- the course. The dashboard's dialog says so before it calls this.
--
-- ORDER: safe before or after the deploy. The app asks for delete_course
-- and, while the function is missing (404), deletes the course row itself,
-- which takes the same rows with it through the same foreign keys. Code
-- from before OPENBRAIN-73 never calls it.
--
-- Safe to run twice: CREATE OR REPLACE, and the grants are restated.

create or replace function public.delete_course(p_course_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_course courses%rowtype;
  v_students integer;
  v_chapters integer;
  v_quizzes integer;
  v_attempts integer;
begin
  if v_user is null then
    raise exception 'Sign in to delete a course' using errcode = '42501';
  end if;

  -- Someone else's course and a course that is gone read the same, so the
  -- function says nothing about courses the caller does not own.
  select * into v_course
  from courses
  where id = p_course_id
    and professor_id = v_user
  for update;
  if not found or not public.has_any_role(array['professor']) then
    raise exception 'course_not_found'
      using errcode = 'P0001',
            hint = 'The course is gone, or it belongs to another professor.';
  end if;

  select count(*)::integer into v_students
  from course_enrollments where course_id = p_course_id;
  select count(*)::integer into v_chapters
  from course_modules where course_id = p_course_id;
  select count(*)::integer into v_quizzes
  from quizzes where course_id = p_course_id;
  select count(*)::integer into v_attempts
  from quiz_attempts a
  join quizzes q on q.id = a.quiz_id
  where q.course_id = p_course_id;

  -- The two lists first, by name, so the function does not depend on the
  -- foreign keys keeping their ON DELETE CASCADE; the row last.
  delete from course_enrollments where course_id = p_course_id;
  delete from course_modules where course_id = p_course_id;
  delete from courses where id = p_course_id;

  return jsonb_build_object(
    'course_id', v_course.id,
    'title', v_course.title,
    'students', v_students,
    'chapters', v_chapters,
    'quizzes', v_quizzes,
    'attempts', v_attempts
  );
end;
$$;

revoke all on function public.delete_course(uuid) from public;
revoke all on function public.delete_course(uuid) from anon;
grant execute on function public.delete_course(uuid) to authenticated;

-- PostgREST caches the schema: tell it about the new function.
notify pgrst, 'reload schema';

-- ── self-check: fail the migration if the function is open or unsafe ───────
do $$
declare
  f record;
begin
  select p.prosecdef, p.proconfig, p.provolatile
  into f
  from pg_proc p
  where p.oid = 'public.delete_course(uuid)'::regprocedure;

  if not f.prosecdef then
    raise exception 'delete_course: not SECURITY DEFINER';
  end if;
  if f.proconfig is null
     or not exists (
       select 1 from unnest(f.proconfig) c where c = 'search_path=public'
     ) then
    raise exception 'delete_course: search_path is not pinned to public';
  end if;
  if f.provolatile <> 'v' then
    raise exception 'delete_course: must be VOLATILE, so PostgREST only serves it to a POST';
  end if;
  if has_function_privilege('anon', 'public.delete_course(uuid)', 'EXECUTE') then
    raise exception 'delete_course: anon can call it';
  end if;
  if not has_function_privilege('authenticated', 'public.delete_course(uuid)', 'EXECUTE') then
    raise exception 'delete_course: signed-in users cannot call it';
  end if;
  -- The owner check is in the body; a version without it must not ship.
  if position('professor_id = v_user' in pg_get_functiondef('public.delete_course(uuid)'::regprocedure)) = 0 then
    raise exception 'delete_course: the owner check is missing';
  end if;
end $$;
