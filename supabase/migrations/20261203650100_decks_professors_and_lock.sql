-- OPENBRAIN-65: decks open to professors, and a deck is locked once taught.
--
-- 1. Professors. Until now decks were creators-only (20261007010000_decks.sql).
--    A professor now reads and writes the decks they made (decks.created_by),
--    their revisions, and can publish them and discard changes. Creators still
--    see and change every deck. Showing a deck at /deck stays creators-only:
--    set_pinned_deck() is untouched and the guard below refuses a direct PATCH.
--    Image upload is storage policy and is not changed here: creators only.
--    A student has no policy, so cannot read or create a deck.
--
-- 2. The lock. A lecture is a record of what was taught, and a session shows
--    its deck's published slides, so from the day of a deck's first lecture
--    (lecture_sessions.held_on today or earlier, lecture_today()) the deck's
--    content can no longer change: not its slides, title, version or published
--    snapshot, and it cannot be deleted. publish_deck() and
--    discard_deck_changes() refuse with `deck_locked`, and a trigger refuses
--    every other route (a PATCH, a DELETE, the SQL editor). Still allowed:
--    archiving and restoring, unpublishing, a new share link, /deck, and more
--    lecture sessions. To change the content the teacher duplicates the deck
--    (a duplicate has no sessions) and gives the next lectures from the copy.
--    The lock is for good: a held session cannot be deleted or re-dated
--    (lecture_sessions_guard, 20261203650000_lecture_sessions.sql), so a
--    taught deck stays taught.
--
--    deck_taught_on(deck) is what the editor asks to open a locked deck
--    read-only: the date of the first held lecture, or null.
--
-- Idempotent. No BEGIN/COMMIT. Needs 20261203650000_lecture_sessions.sql
-- (manages_deck(), deck_first_taught()). Safe before or after the deploy: the
-- old editor never meets a locked deck, because lectures cannot be made
-- without the new one.

-- ── 1. professors' own decks ───────────────────────────────────────────────
drop policy if exists "decks: creators read" on public.decks;
drop policy if exists "decks: creators write" on public.decks;
drop policy if exists "decks: owners read" on public.decks;
create policy "decks: owners read" on public.decks
  for select to authenticated
  using (public.is_creator()
         or (public.has_any_role(array['professor']) and created_by = auth.uid()));
drop policy if exists "decks: owners write" on public.decks;
create policy "decks: owners write" on public.decks
  for all to authenticated
  using (public.is_creator()
         or (public.has_any_role(array['professor']) and created_by = auth.uid()))
  with check (public.is_creator()
              or (public.has_any_role(array['professor']) and created_by = auth.uid()));

drop policy if exists "deck revisions: creators read" on public.deck_revisions;
drop policy if exists "deck revisions: creators insert" on public.deck_revisions;
drop policy if exists "deck revisions: creators delete" on public.deck_revisions;
drop policy if exists "deck revisions: managers read" on public.deck_revisions;
create policy "deck revisions: managers read" on public.deck_revisions
  for select to authenticated using (public.manages_deck(deck_id));
drop policy if exists "deck revisions: managers insert" on public.deck_revisions;
create policy "deck revisions: managers insert" on public.deck_revisions
  for insert to authenticated with check (public.manages_deck(deck_id));
drop policy if exists "deck revisions: managers delete" on public.deck_revisions;
create policy "deck revisions: managers delete" on public.deck_revisions
  for delete to authenticated using (public.manages_deck(deck_id));
-- Still no update policy: revisions are immutable.

-- ── 2. the lock ────────────────────────────────────────────────────────────
-- The first held lecture's date for a deck the caller manages, else null.
create or replace function public.deck_taught_on(p_deck_id uuid)
returns date
language sql
stable
security definer
set search_path = public
as $$
  select case when public.manages_deck(p_deck_id)
              then public.deck_first_taught(p_deck_id) end
$$;
revoke all on function public.deck_taught_on(uuid) from public, anon, authenticated;
grant execute on function public.deck_taught_on(uuid) to authenticated;

-- Every write to decks passes here. SECURITY DEFINER so the lock is read from
-- lecture_sessions whatever the writer may see.
create or replace function public.decks_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare taught date;
begin
  -- /deck is the creators' page. The SQL editor and migrations have no
  -- auth.uid() and pass (the seeded funding deck is pinned that way).
  if tg_op <> 'DELETE' and new.pinned
     and (tg_op = 'INSERT' or not old.pinned)
     and auth.uid() is not null and not public.is_creator() then
    raise exception 'Only creators can change /deck' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' then
    return new;
  end if;

  taught := public.deck_first_taught(old.id);
  if taught is null then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  if tg_op = 'DELETE'
     or new.slides is distinct from old.slides
     or new.title is distinct from old.title
     or new.version is distinct from old.version
     or new.published_slides is distinct from old.published_slides
     or new.published_title is distinct from old.published_title
     or new.published_version is distinct from old.published_version then
    raise exception 'deck_locked'
      using errcode = 'P0001',
            detail = format('Taught on %s.', taught),
            hint = 'Duplicate the deck to make changes.';
  end if;
  return new;
end;
$$;
-- A trigger function is never called directly; nobody needs EXECUTE on it.
revoke all on function public.decks_guard() from public, anon, authenticated;

drop trigger if exists decks_guard on public.decks;
create trigger decks_guard before insert or update or delete on public.decks
  for each row execute function public.decks_guard();

-- ── publish and discard: the deck's manager, and never a taught deck ───────
-- As in 20261007010000_decks.sql, with two changes: a professor may act on
-- their own deck, and a locked deck is refused by name before anything is
-- written (the trigger would refuse it too).
create or replace function public.publish_deck(p_id uuid, p_version integer)
returns public.decks
language plpgsql
security invoker
set search_path = public
as $$
declare
  d public.decks;
  taught date;
begin
  if not public.manages_deck(p_id) then
    raise exception 'Only the deck''s owner or a creator can publish it'
      using errcode = '42501';
  end if;
  taught := public.deck_taught_on(p_id);
  if taught is not null then
    raise exception 'deck_locked'
      using errcode = 'P0001',
            detail = format('Taught on %s.', taught),
            hint = 'Duplicate the deck to make changes.';
  end if;
  update public.decks
     set status = 'published',
         published_slides = slides,
         published_title = title,
         published_version = version,
         published_at = now(),
         published_by = auth.uid()
   where id = p_id and version = p_version
  returning * into d;
  if not found then
    raise exception 'deck_conflict' using errcode = 'P0001';
  end if;
  insert into public.deck_revisions (deck_id, version, title, slides, schema_version, note)
  values (d.id, d.version, d.title, d.slides, d.schema_version, 'Published');
  return d;
end;
$$;
revoke all on function public.publish_deck(uuid, integer) from public, anon, authenticated;
grant execute on function public.publish_deck(uuid, integer) to authenticated;

create or replace function public.discard_deck_changes(p_id uuid, p_version integer)
returns public.decks
language plpgsql
security invoker
set search_path = public
as $$
declare
  d public.decks;
  taught date;
begin
  if not public.manages_deck(p_id) then
    raise exception 'Only the deck''s owner or a creator can discard its changes'
      using errcode = '42501';
  end if;
  taught := public.deck_taught_on(p_id);
  if taught is not null then
    raise exception 'deck_locked'
      using errcode = 'P0001',
            detail = format('Taught on %s.', taught),
            hint = 'Duplicate the deck to make changes.';
  end if;
  -- Both right-hand sides read the old version, so both columns become n+1.
  update public.decks
     set slides = published_slides,
         title = coalesce(published_title, title),
         version = version + 1,
         published_version = version + 1
   where id = p_id and version = p_version and published_slides is not null
  returning * into d;
  if not found then
    raise exception 'deck_conflict' using errcode = 'P0001';
  end if;
  return d;
end;
$$;
revoke all on function public.discard_deck_changes(uuid, integer) from public, anon, authenticated;
grant execute on function public.discard_deck_changes(uuid, integer) to authenticated;

-- ── self-check ─────────────────────────────────────────────────────────────
do $$
declare bad integer;
begin
  select count(*) into bad from pg_policies
   where schemaname = 'public' and tablename in ('decks', 'deck_revisions')
     and ('anon'::name = any (roles) or 'public'::name = any (roles));
  if bad > 0 then raise exception 'decks: % policies reach anon/public', bad; end if;
  select count(*) into bad from pg_policies
   where schemaname = 'public' and tablename = 'decks'
     and (coalesce(qual, '') !~ 'is_creator' or coalesce(qual, '') !~ 'created_by = auth.uid\(\)')
     and (coalesce(with_check, '') !~ 'is_creator'
          or coalesce(with_check, '') !~ 'created_by = auth.uid\(\)');
  if bad > 0 then
    raise exception 'decks: % policies are not "creator, or the professor who made it"', bad;
  end if;
  select count(*) into bad from pg_policies
   where schemaname = 'public' and tablename = 'deck_revisions'
     and coalesce(qual, '') !~ 'manages_deck' and coalesce(with_check, '') !~ 'manages_deck';
  if bad > 0 then raise exception 'decks: % revision policies without manages_deck()', bad; end if;
  if (select count(*) from pg_policies
       where schemaname = 'public' and tablename = 'decks') <> 2 then
    raise exception 'decks: expected exactly the two owner policies';
  end if;
  if not exists (select 1 from pg_trigger
                  where tgrelid = 'public.decks'::regclass and tgname = 'decks_guard'
                    and not tgisinternal and tgenabled <> 'D') then
    raise exception 'decks: the lock trigger is missing';
  end if;
  if exists (select 1 from pg_proc where oid = 'public.publish_deck(uuid, integer)'::regprocedure and prosecdef)
     or exists (select 1 from pg_proc where oid = 'public.discard_deck_changes(uuid, integer)'::regprocedure and prosecdef)
     or exists (select 1 from pg_proc where oid = 'public.set_pinned_deck(uuid)'::regprocedure and prosecdef) then
    raise exception 'decks: write functions must be security invoker';
  end if;
  if has_function_privilege('anon', 'public.deck_taught_on(uuid)', 'execute')
     or has_function_privilege('anon', 'public.publish_deck(uuid, integer)', 'execute')
     or has_function_privilege('anon', 'public.discard_deck_changes(uuid, integer)', 'execute') then
    raise exception 'decks: anon can execute a signed-in function';
  end if;
end $$;
