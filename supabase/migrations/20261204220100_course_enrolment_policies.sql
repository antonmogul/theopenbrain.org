-- OPENBRAIN-73: enrolment works again, and a professor can put chapters in a
-- course.
--
-- A PERMISSION CHANGE. Read before pushing.
--
-- What production has today (read from the schema, 3 Dec 2026):
--   course_enrollments  row level security ON, and NO policy at all.
--                       Nobody can read, add or remove a row through the
--                       API: a student who presses "Enrol" is refused, a
--                       professor's student list and counts are always
--                       empty, and a student's "My courses" is always empty.
--   course_modules      one SELECT policy ("Enrolled students can view
--                       course modules": a student enrolled in the course,
--                       or the professor who owns it). No INSERT, UPDATE or
--                       DELETE policy, so "Add to course" in the professor's
--                       library is refused.
--
-- What this migration allows, to signed-in users only:
--
--   course_enrollments
--     a student   reads their own rows; adds a row for THEMSELVES
--                 (student_id = auth.uid()) in a PUBLISHED course; deletes
--                 their own row (leaves the course).
--     a professor reads and deletes the rows of a course they own.
--     a creator   reads and deletes any row.
--     nobody      updates a row: there is no UPDATE policy, so no column of
--                 an enrolment can be changed through the API by anyone.
--     anon        nothing.
--
--   course_modules
--     the SELECT policy is recreated word for word. It is not open to anon:
--     both of its branches compare with auth.uid(), which is null for anon,
--     so anon reads no row of any course, published or not.
--     a professor adds, changes and removes the chapters of a course they own.
--     a creator   does the same for any course, and (new) reads the rows:
--                 an UPDATE or DELETE only reaches rows its user can read.
--
-- "Owns" means what the courses table's own policy means: the course's
-- professor_id is the caller and the caller's role is professor. It is
-- asked through owns_course(), a SECURITY DEFINER function like owns_quiz(),
-- so these policies never depend on (or recurse into) another table's
-- policies.
--
-- Policies on the two tables are dropped by lookup, not by name, so a policy
-- added by hand in the SQL editor cannot survive beside these.
--
-- Not changed: the tables' grants, the courses table and its policies, and
-- every function that reads enrolments (the quiz policies, delete_course).
--
-- The app before and after: nothing in the app needs this migration to load.
-- Before it, enrolling, the student lists and "Add to course" are refused or
-- empty, as they are today; after it they work. One thing stays as it is:
-- useStudentCourses.updateLastAccessed() PATCHes last_accessed_at, which
-- changes no row with no UPDATE policy (it changes none today either).
--
-- Idempotent: running it twice leaves the same functions and policies.

-- ── who owns a course ───────────────────────────────────────────────────────
create or replace function public.owns_course(p_course_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.has_any_role(array['professor'])
    and exists (
      select 1
      from courses c
      where c.id = p_course_id
        and c.professor_id = auth.uid()
    );
$$;

revoke all on function public.owns_course(uuid) from public, anon;
grant execute on function public.owns_course(uuid) to authenticated;

-- ── policies: start from nothing on the two tables ──────────────────────────
do $$
declare
  p record;
begin
  for p in
    select policyname, tablename
    from pg_policies
    where schemaname = 'public'
      and tablename in ('course_enrollments', 'course_modules')
  loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

alter table public.course_enrollments enable row level security;
alter table public.course_modules enable row level security;

-- ── course_enrollments ──────────────────────────────────────────────────────
create policy "Students read their own enrolments"
  on public.course_enrollments for select
  to authenticated
  using (student_id = auth.uid());

-- Only for themselves, only in a published course. The course is read under
-- the caller's own access to courses, where published courses are readable.
create policy "Students enrol themselves in published courses"
  on public.course_enrollments for insert
  to authenticated
  with check (
    student_id = auth.uid()
    and exists (
      select 1
      from public.courses c
      where c.id = course_enrollments.course_id
        and c.is_published is true
    )
  );

create policy "Students leave their own courses"
  on public.course_enrollments for delete
  to authenticated
  using (student_id = auth.uid());

create policy "Professors read their courses' enrolments"
  on public.course_enrollments for select
  to authenticated
  using (public.owns_course(course_id));

create policy "Professors remove students from their courses"
  on public.course_enrollments for delete
  to authenticated
  using (public.owns_course(course_id));

create policy "Creators read enrolments"
  on public.course_enrollments for select
  to authenticated
  using (public.is_creator());

create policy "Creators remove enrolments"
  on public.course_enrollments for delete
  to authenticated
  using (public.is_creator());

-- No UPDATE policy, on purpose: an enrolment is made or removed, never edited.

-- ── course_modules ──────────────────────────────────────────────────────────
-- As it was in 20250101000000_initial_schema.sql, word for word.
create policy "Enrolled students can view course modules"
  on public.course_modules for select
  using (
    exists (
      select 1 from course_enrollments
      where course_enrollments.course_id = course_modules.course_id
      and course_enrollments.student_id = auth.uid()
    )
    or
    exists (
      select 1 from courses
      join profiles on profiles.id = courses.professor_id
      where courses.id = course_modules.course_id
      and profiles.id = auth.uid()
      and profiles.role = 'professor'
    )
  );

create policy "Professors add chapters to their courses"
  on public.course_modules for insert
  to authenticated
  with check (public.owns_course(course_id));

create policy "Professors change their courses' chapters"
  on public.course_modules for update
  to authenticated
  using (public.owns_course(course_id))
  with check (public.owns_course(course_id));

create policy "Professors remove chapters from their courses"
  on public.course_modules for delete
  to authenticated
  using (public.owns_course(course_id));

-- FOR ALL includes SELECT: a creator has to read a row to change or remove it.
create policy "Creators manage course chapters"
  on public.course_modules for all
  to authenticated
  using (public.is_creator())
  with check (public.is_creator());

notify pgrst, 'reload schema';

-- ── self-check: fail the push if it did not land as described ───────────────
do $$
declare
  f record;
  v_check text;
  n integer;
begin
  select p.prosecdef, p.proconfig, p.provolatile
  into f
  from pg_proc p
  where p.oid = 'public.owns_course(uuid)'::regprocedure;
  if not f.prosecdef then
    raise exception 'owns_course: not SECURITY DEFINER';
  end if;
  if f.proconfig is null
     or not exists (
       select 1 from unnest(f.proconfig) c where c = 'search_path=public'
     ) then
    raise exception 'owns_course: search_path is not pinned to public';
  end if;
  if has_function_privilege('anon', 'public.owns_course(uuid)', 'EXECUTE') then
    raise exception 'owns_course: anon can call it';
  end if;
  if not has_function_privilege('authenticated', 'public.owns_course(uuid)', 'EXECUTE') then
    raise exception 'owns_course: signed-in users cannot call it';
  end if;
  if position('professor_id = auth.uid()' in pg_get_functiondef('public.owns_course(uuid)'::regprocedure)) = 0 then
    raise exception 'owns_course: the owner check is missing';
  end if;

  if exists (
    select 1 from pg_class c
    where c.oid in ('public.course_enrollments'::regclass, 'public.course_modules'::regclass)
      and not c.relrowsecurity
  ) then
    raise exception 'course policies: row level security is off on one of the tables';
  end if;

  -- course_enrollments: exactly the seven policies above, none of them an
  -- UPDATE or a FOR ALL, none of them for anon or public.
  select count(*) into n
  from pg_policies
  where schemaname = 'public' and tablename = 'course_enrollments';
  if n <> 7 then
    raise exception 'course_enrollments: expected 7 policies, found %', n;
  end if;
  if exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'course_enrollments'
      and cmd in ('UPDATE', 'ALL')
  ) then
    raise exception 'course_enrollments: a policy allows UPDATE';
  end if;
  if exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'course_enrollments'
      and roles <> array['authenticated']::name[]
  ) then
    raise exception 'course_enrollments: a policy is open to someone other than signed-in users';
  end if;

  -- The one INSERT policy: only for oneself, only in a published course.
  select count(*) into n
  from pg_policies
  where schemaname = 'public' and tablename = 'course_enrollments'
    and cmd = 'INSERT';
  if n <> 1 then
    raise exception 'course_enrollments: expected 1 INSERT policy, found %', n;
  end if;
  select with_check into v_check
  from pg_policies
  where schemaname = 'public' and tablename = 'course_enrollments'
    and cmd = 'INSERT';
  if position('student_id = auth.uid()' in v_check) = 0 then
    raise exception 'course_enrollments: the INSERT policy does not tie the row to its student';
  end if;
  if position('is_published' in v_check) = 0 then
    raise exception 'course_enrollments: the INSERT policy does not ask for a published course';
  end if;

  -- course_modules: the old SELECT policy plus the four above.
  select count(*) into n
  from pg_policies
  where schemaname = 'public' and tablename = 'course_modules';
  if n <> 5 then
    raise exception 'course_modules: expected 5 policies, found %', n;
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'course_modules'
      and policyname = 'Enrolled students can view course modules'
      and cmd = 'SELECT'
  ) then
    raise exception 'course_modules: the SELECT policy is missing';
  end if;
  -- Every write policy asks owns_course() or is_creator(), in both halves.
  if exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'course_modules'
      and cmd <> 'SELECT'
      and (
        coalesce(qual, with_check) !~ '(owns_course|is_creator)\('
        or coalesce(with_check, qual) !~ '(owns_course|is_creator)\('
        or roles <> array['authenticated']::name[]
      )
  ) then
    raise exception 'course_modules: a write policy is not limited to the owner or a creator';
  end if;
end $$;
