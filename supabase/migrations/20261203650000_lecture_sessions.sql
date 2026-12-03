-- OPENBRAIN-65 (58, 59): lectures and the notes students take on them.
--
-- A lecture is a dated session of a published deck: /lecture/<share_token>.
-- One deck can power several lectures, and a session shows its deck's
-- published slides. There is no copy per session: instead a deck is locked
-- from the day of its first lecture (20261203650100_decks_professors_and_lock.sql),
-- so what a past lecture shows can no longer change. To teach changed slides
-- the teacher duplicates the deck and gives the new lectures from the copy.
--
-- lecture_sessions  Managed by whoever manages the deck (manages_deck():
--                   creators, and the professor who made it). Rows are made
--                   only by create_lecture_session(); title and date can be
--                   edited, the deck and the token cannot. Deleting a deck
--                   deletes its sessions, which only an untaught deck allows.
--                   A held session (held_on today or earlier) is permanent:
--                   it cannot be deleted or moved to another day, only
--                   renamed. Students' notes belong to it, and it is what
--                   keeps its deck locked. Trigger lecture_sessions_guard
--                   refuses with `lecture_held`, in the SQL editor too.
-- lecture_notes     One note per reader, session and slide. Owner-only: the
--                   teacher cannot read them. Each note keeps its own chapter
--                   anchor (module, section, paragraph), copied from the
--                   slide's `source` by save_lecture_note(). Written only
--                   through that function; the owner can read and delete.
--
-- The page reads through SECURITY DEFINER functions, like get_shared_deck():
--   get_lecture(token)        anon and signed-in: the session, its slides
--                             (hidden ones and speaker notes dropped) and the
--                             caller's own notes. `stable`, so a GET.
--   my_lecture_notes(module)  signed-in: the caller's notes for one chapter,
--                             each with its lecture's title and date. `stable`.
--   save_lecture_note(...)    signed-in: upsert one note; empty text deletes it.
--
-- A lecture link works while its deck is published, and for good once the
-- lecture has been held (a taught deck may be unpublished or archived; the
-- lecture stays a record). Deleting a session deletes its notes, so only a
-- session that has not been held yet can be deleted.
--
-- "Today" is the book's home date, lecture_today() (Montreal): a lecture
-- dated tomorrow must not lock its deck the evening before because UTC has
-- already turned.
--
-- Idempotent. No BEGIN/COMMIT: `supabase db push` runs the file in one
-- transaction. The last block fails the push if anon could read a table or
-- write a note. Needs 20261007010000_decks.sql; push
-- 20261203650100_decks_professors_and_lock.sql straight after. Safe before or
-- after the deploy: old code never calls any of this.

create table if not exists public.lecture_sessions (
  id uuid primary key default gen_random_uuid(),
  deck_id uuid not null references public.decks (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  held_on date not null,
  share_token text not null unique
    default replace(gen_random_uuid()::text, '-', '')
    check (share_token ~ '^[0-9a-f]{32}$'),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists lecture_sessions_deck_idx
  on public.lecture_sessions (deck_id, held_on desc);

create table if not exists public.lecture_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  session_id uuid not null references public.lecture_sessions (id) on delete cascade,
  slide_id text not null check (slide_id ~ '^[a-z0-9][a-z0-9-]{0,63}$'),
  slide_label text check (slide_label is null or char_length(slide_label) <= 200),
  content text not null check (char_length(content) between 1 and 20000),
  -- The slide's place in the chapter when the note was written.
  module_slug text check (module_slug is null or char_length(module_slug) <= 200),
  section_slug text check (section_slug is null or char_length(section_slug) <= 200),
  paragraph_id uuid references public.paragraphs (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint lecture_notes_one_per_slide unique (user_id, session_id, slide_id)
);
create index if not exists lecture_notes_user_module_idx
  on public.lecture_notes (user_id, module_slug);
create index if not exists lecture_notes_session_idx
  on public.lecture_notes (session_id);

-- ── today, and who manages a deck ──────────────────────────────────────────
-- The date lectures are held by. One place, so the lock and the tests agree.
create or replace function public.lecture_today()
returns date
language sql
stable
set search_path = public
as $$
  select (now() at time zone 'America/Toronto')::date
$$;
revoke all on function public.lecture_today() from public, anon, authenticated;

-- A creator, or the professor who made the deck. SECURITY DEFINER so the
-- answer doesn't depend on what RLS on decks lets the caller read.
create or replace function public.manages_deck(p_deck_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_creator()
      or (public.has_any_role(array['professor'])
          and exists (select 1 from public.decks d
                       where d.id = p_deck_id and d.created_by = auth.uid()))
$$;
revoke all on function public.manages_deck(uuid) from public, anon, authenticated;
grant execute on function public.manages_deck(uuid) to authenticated;

-- The date of the deck's first lecture that has been held, or null. From
-- that day the deck is locked. Internal: the definer functions and the
-- decks trigger call it; deck_taught_on() is what the editor asks.
create or replace function public.deck_first_taught(p_deck_id uuid)
returns date
language sql
stable
security definer
set search_path = public
as $$
  select min(s.held_on) from public.lecture_sessions s
   where s.deck_id = p_deck_id and s.held_on <= public.lecture_today()
$$;
revoke all on function public.deck_first_taught(uuid) from public, anon, authenticated;

-- ── a held lecture is permanent ────────────────────────────────────────────
-- Deleting a held session would cascade away every student's notes on it,
-- and deleting or re-dating it would unlock a deck that has been taught. So
-- from its day on a session keeps its date and its deck and cannot be
-- deleted; its title can still be corrected. A session not yet held is free:
-- it can be renamed, moved (moving it to today or earlier holds it) and
-- deleted, by hand or with its untaught deck.
--
-- SECURITY DEFINER because lecture_today() is not granted to the API roles.
-- Like decks_guard it holds for every writer, the SQL editor included: to
-- remove a held lecture by hand, disable the trigger first.
create or replace function public.lecture_sessions_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.held_on > public.lecture_today() then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  if tg_op = 'DELETE'
     or new.held_on is distinct from old.held_on
     or new.deck_id is distinct from old.deck_id then
    raise exception 'lecture_held'
      using errcode = 'P0001',
            detail = format('Held on %s.', old.held_on),
            hint = 'A held lecture can''t be deleted or moved: students'' notes belong to it.';
  end if;
  return new;
end;
$$;
-- A trigger function is never called directly; nobody needs EXECUTE on it.
revoke all on function public.lecture_sessions_guard() from public, anon, authenticated;

drop trigger if exists lecture_sessions_guard on public.lecture_sessions;
create trigger lecture_sessions_guard before update or delete on public.lecture_sessions
  for each row execute function public.lecture_sessions_guard();

-- ── RLS ────────────────────────────────────────────────────────────────────
alter table public.lecture_sessions enable row level security;
alter table public.lecture_notes enable row level security;
-- Supabase's default privileges grant anon and authenticated everything on a
-- new table: take it all back, then give only what the page uses.
revoke all on public.lecture_sessions from anon, authenticated;
revoke all on public.lecture_notes from anon, authenticated;
grant select, delete on public.lecture_sessions to authenticated;
grant update (title, held_on) on public.lecture_sessions to authenticated;
grant select, delete on public.lecture_notes to authenticated;

drop policy if exists "lecture sessions: managers read" on public.lecture_sessions;
create policy "lecture sessions: managers read" on public.lecture_sessions
  for select to authenticated
  using (public.manages_deck(deck_id));
drop policy if exists "lecture sessions: managers update" on public.lecture_sessions;
create policy "lecture sessions: managers update" on public.lecture_sessions
  for update to authenticated
  using (public.manages_deck(deck_id))
  with check (public.manages_deck(deck_id));
drop policy if exists "lecture sessions: managers delete" on public.lecture_sessions;
create policy "lecture sessions: managers delete" on public.lecture_sessions
  for delete to authenticated
  using (public.manages_deck(deck_id));
-- No insert policy: create_lecture_session() is the only way in.

drop policy if exists "lecture notes: owner reads" on public.lecture_notes;
create policy "lecture notes: owner reads" on public.lecture_notes
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "lecture notes: owner deletes" on public.lecture_notes;
create policy "lecture notes: owner deletes" on public.lecture_notes
  for delete to authenticated using (user_id = auth.uid());
-- No insert or update policy: save_lecture_note() is the only way in.

-- ── teacher: a dated session of the deck ──────────────────────────────────
-- The deck must be published: a lecture shows the published slides. A locked
-- deck takes more sessions like any other.
create or replace function public.create_lecture_session(
  p_deck_id uuid, p_title text, p_held_on date)
returns public.lecture_sessions
language plpgsql
security definer
set search_path = public
as $$
declare
  d public.decks;
  s public.lecture_sessions;
begin
  if auth.uid() is null or not public.manages_deck(p_deck_id) then
    raise exception 'Only the deck''s owner or a creator can create a lecture'
      using errcode = '42501';
  end if;
  select * into d from public.decks where id = p_deck_id;
  if not found or d.status <> 'published' or d.published_slides is null then
    raise exception 'deck_not_published' using errcode = 'P0001';
  end if;
  insert into public.lecture_sessions (deck_id, title, held_on, created_by)
  values (
    p_deck_id,
    coalesce(nullif(btrim(p_title), ''), coalesce(d.published_title, d.title)),
    coalesce(p_held_on, public.lecture_today()),
    auth.uid())
  returning * into s;
  return s;
end;
$$;
revoke all on function public.create_lecture_session(uuid, text, date) from public, anon, authenticated;
grant execute on function public.create_lecture_session(uuid, text, date) to authenticated;

-- ── /lecture/<token> ──────────────────────────────────────────────────────
-- The session and its deck's published slides, or null (wrong token, deleted
-- session, or a deck unpublished before the lecture was held). Signed-in
-- callers also get their own notes on it; the deck's teacher keeps the
-- speaker notes.
create or replace function public.get_lecture(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', s.id,
    'title', s.title,
    'held_on', s.held_on,
    'deck_title', coalesce(d.published_title, d.title),
    'slides', public.deck_public_slides(d.published_slides, public.manages_deck(d.id)),
    'notes', coalesce((
      select jsonb_agg(jsonb_build_object(
               'slide_id', n.slide_id,
               'content', n.content,
               'updated_at', n.updated_at) order by n.created_at)
        from public.lecture_notes n
       where n.session_id = s.id
         and auth.uid() is not null
         and n.user_id = auth.uid()), '[]'::jsonb))
  from public.lecture_sessions s
  join public.decks d on d.id = s.deck_id
  where p_token ~ '^[0-9a-f]{32}$'
    and s.share_token = p_token
    and d.published_slides is not null
    and (d.status = 'published' or s.held_on <= public.lecture_today())
  limit 1
$$;
revoke all on function public.get_lecture(text) from public, anon, authenticated;
grant execute on function public.get_lecture(text) to anon, authenticated;

-- ── the reader: my lecture notes for one chapter ──────────────────────────
-- Each note with its lecture's title, date and link, and the slide's number
-- among the slides shown (null once the slide is gone). `p_module_slug` null
-- gives every chapter's.
create or replace function public.my_lecture_notes(p_module_slug text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', n.id,
           'session_id', n.session_id,
           'slide_id', n.slide_id,
           'slide_label', n.slide_label,
           'slide_number', (
             select t.o
               from jsonb_array_elements(
                      public.deck_public_slides(d.published_slides, false))
                    with ordinality as t (e, o)
              where t.e ->> 'id' = n.slide_id
              limit 1),
           'content', n.content,
           'module_slug', n.module_slug,
           'section_slug', n.section_slug,
           'paragraph_id', n.paragraph_id,
           'updated_at', n.updated_at,
           'lecture_title', s.title,
           'held_on', s.held_on,
           'share_token', s.share_token)
         order by s.held_on, s.created_at, n.created_at), '[]'::jsonb)
  from public.lecture_notes n
  join public.lecture_sessions s on s.id = n.session_id
  join public.decks d on d.id = s.deck_id
  where auth.uid() is not null
    and n.user_id = auth.uid()
    and (p_module_slug is null or n.module_slug = p_module_slug)
$$;
revoke all on function public.my_lecture_notes(text) from public, anon, authenticated;
grant execute on function public.my_lecture_notes(text) to authenticated;

-- ── a student's note on one slide ─────────────────────────────────────────
-- Upserts the caller's note and returns it; empty text deletes it and
-- returns null. The chapter anchor is read from the slide itself, never from
-- the request, and a paragraph that no longer exists is left out.
create or replace function public.save_lecture_note(
  p_token text, p_slide_id text, p_content text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  sid uuid;
  v_slides jsonb;
  slide jsonb;
  src jsonb;
  para uuid;
  body text := coalesce(p_content, '');
  n public.lecture_notes;
begin
  if uid is null then
    raise exception 'Sign in to take notes' using errcode = '42501';
  end if;
  select s.id, d.published_slides into sid, v_slides
    from public.lecture_sessions s
    join public.decks d on d.id = s.deck_id
   where p_token ~ '^[0-9a-f]{32}$' and s.share_token = p_token
     and d.published_slides is not null
     and (d.status = 'published' or s.held_on <= public.lecture_today());
  if sid is null then
    raise exception 'lecture_not_found' using errcode = 'P0001';
  end if;
  select e into slide
    from jsonb_array_elements(public.deck_public_slides(v_slides, false)) as t (e)
   where e ->> 'id' = p_slide_id
   limit 1;
  if slide is null then
    raise exception 'slide_not_found' using errcode = 'P0001';
  end if;

  if btrim(body) = '' then
    delete from public.lecture_notes
     where user_id = uid and session_id = sid and slide_id = p_slide_id;
    return null;
  end if;
  if char_length(body) > 20000 then
    raise exception 'note_too_long' using errcode = 'P0001';
  end if;

  src := case when jsonb_typeof(slide -> 'source') = 'object'
              then slide -> 'source' else '{}'::jsonb end;
  if src ->> 'paragraphId'
       ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
    select p.id into para from public.paragraphs p
     where p.id = (src ->> 'paragraphId')::uuid;
  end if;

  insert into public.lecture_notes
    (user_id, session_id, slide_id, slide_label, content,
     module_slug, section_slug, paragraph_id)
  values
    (uid, sid, p_slide_id, left(slide ->> 'label', 200), body,
     left(nullif(src ->> 'moduleSlug', ''), 200),
     left(nullif(src ->> 'sectionSlug', ''), 200),
     para)
  on conflict on constraint lecture_notes_one_per_slide do update
    set content = excluded.content,
        slide_label = excluded.slide_label,
        module_slug = excluded.module_slug,
        section_slug = excluded.section_slug,
        paragraph_id = excluded.paragraph_id,
        updated_at = now()
  returning * into n;

  return jsonb_build_object(
    'id', n.id,
    'slide_id', n.slide_id,
    'content', n.content,
    'module_slug', n.module_slug,
    'section_slug', n.section_slug,
    'paragraph_id', n.paragraph_id,
    'updated_at', n.updated_at);
end;
$$;
revoke all on function public.save_lecture_note(text, text, text) from public, anon, authenticated;
grant execute on function public.save_lecture_note(text, text, text) to authenticated;

-- ── self-check ─────────────────────────────────────────────────────────────
do $$
declare bad integer;
begin
  if not (select relrowsecurity from pg_class where oid = 'public.lecture_sessions'::regclass)
     or not (select relrowsecurity from pg_class where oid = 'public.lecture_notes'::regclass) then
    raise exception 'lectures: RLS is not enabled';
  end if;
  select count(*) into bad from pg_policies
   where schemaname = 'public' and tablename in ('lecture_sessions', 'lecture_notes')
     and ('anon'::name = any (roles) or 'public'::name = any (roles));
  if bad > 0 then raise exception 'lectures: % policies reach anon/public', bad; end if;
  select count(*) into bad from pg_policies
   where schemaname = 'public' and tablename = 'lecture_notes'
     and coalesce(qual, '') !~ 'user_id = auth.uid\(\)';
  if bad > 0 then raise exception 'lectures: % note policies are not owner-only', bad; end if;
  if has_table_privilege('anon', 'public.lecture_sessions', 'select')
     or has_table_privilege('anon', 'public.lecture_notes', 'select')
     or has_table_privilege('authenticated', 'public.lecture_notes', 'insert')
     or has_table_privilege('authenticated', 'public.lecture_notes', 'update')
     or has_table_privilege('authenticated', 'public.lecture_sessions', 'insert') then
    raise exception 'lectures: a table is open to a role that must go through the functions';
  end if;
  if not exists (select 1 from pg_trigger
                  where tgrelid = 'public.lecture_sessions'::regclass
                    and tgname = 'lecture_sessions_guard'
                    and not tgisinternal and tgenabled <> 'D') then
    raise exception 'lectures: the held-lecture trigger is missing';
  end if;
  if not has_function_privilege('anon', 'public.get_lecture(text)', 'execute') then
    raise exception 'lectures: anon cannot open a lecture link';
  end if;
  if has_function_privilege('anon', 'public.save_lecture_note(text, text, text)', 'execute')
     or has_function_privilege('anon', 'public.my_lecture_notes(text)', 'execute')
     or has_function_privilege('anon', 'public.create_lecture_session(uuid, text, date)', 'execute')
     or has_function_privilege('anon', 'public.manages_deck(uuid)', 'execute')
     or has_function_privilege('authenticated', 'public.deck_first_taught(uuid)', 'execute') then
    raise exception 'lectures: anon can execute a signed-in function';
  end if;
end $$;
