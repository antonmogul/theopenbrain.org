-- OPENBRAIN-71 (E4): a move in the chapter editor is one transaction.
--
-- What was wrong (the OPENBRAIN-67 audit, 3 Dec 2026): moving a block or a
-- section up or down swaps two order_index values, and (section_id,
-- order_index) / (module_id, order_index) are UNIQUE, so the editor parked
-- one row and then wrote the two places: three requests against a live
-- chapter. A failure in the middle left a paragraph parked at the end of its
-- section for readers. #296 made the editor put the order back when a step
-- fails; this makes the half-done state impossible.
--
-- What this adds:
--   move_paragraph(p_id, p_other_id, p_updated_at, p_other_updated_at)
--   move_section  (p_id, p_other_id, p_updated_at, p_other_updated_at)
-- Each swaps the places of two neighbours and returns the two rows as they
-- are now. Each refuses, with 'move_stale', when either row is not the
-- version the editor holds (updated_at, as the editor's conditional save
-- does), when the two are no longer neighbours, or when one is gone or in
-- another section / chapter. Nothing is written when it refuses, and nothing
-- stays written when a step fails: the function is one statement to
-- PostgREST, so one transaction.
--
-- SECURITY INVOKER: the caller's own rights apply, so the "Creators write
-- paragraphs / sections" policies still decide, and the function says so by
-- name before touching a row. No table, policy or grant on a table changes.
--
-- ORDER: either. The editor asks for the function and falls back to its
-- three-request move while the function answers 404, so the app works before
-- and after the push; code from before OPENBRAIN-71 never calls it.
--
-- Safe to run twice: CREATE OR REPLACE, and the grants are restated.

-- ── blocks ─────────────────────────────────────────────────────────────────
create or replace function public.move_paragraph(
  p_id uuid,
  p_other_id uuid,
  p_updated_at timestamptz,
  p_other_updated_at timestamptz
)
returns setof public.paragraphs
language plpgsql
security invoker
set search_path = public
as $$
declare
  a public.paragraphs;
  b public.paragraphs;
  r public.paragraphs;
  parked integer;
  n integer;
begin
  if not public.is_creator() then
    raise exception 'Only creators can move blocks' using errcode = '42501';
  end if;

  -- Both rows are locked, always in id order, so two moves that share a row
  -- wait for each other instead of deadlocking.
  for r in
    select * from paragraphs
    where id in (p_id, p_other_id)
    order by id
    for update
  loop
    if r.id = p_id then a := r; else b := r; end if;
  end loop;

  if a.id is null
     or b.id is null
     or a.section_id <> b.section_id
     or a.updated_at is distinct from p_updated_at
     or b.updated_at is distinct from p_other_updated_at
     or exists (
       select 1 from paragraphs x
       where x.section_id = a.section_id
         and x.order_index > least(a.order_index, b.order_index)
         and x.order_index < greatest(a.order_index, b.order_index)
     )
  then
    raise exception 'move_stale' using errcode = 'P0001';
  end if;

  -- (section_id, order_index) is UNIQUE and checked row by row, so one row
  -- steps aside first. Inside the transaction no reader ever sees it there.
  select coalesce(max(order_index), 0) + 1 into parked
  from paragraphs where section_id = a.section_id;

  update paragraphs set order_index = parked, updated_at = now() where id = a.id;
  get diagnostics n = row_count;
  if n <> 1 then
    raise exception 'The database did not allow this move' using errcode = '42501';
  end if;
  update paragraphs set order_index = a.order_index, updated_at = now() where id = b.id;
  get diagnostics n = row_count;
  if n <> 1 then
    raise exception 'The database did not allow this move' using errcode = '42501';
  end if;
  update paragraphs set order_index = b.order_index, updated_at = now() where id = a.id;

  return query
    select * from paragraphs where id in (a.id, b.id) order by order_index;
end;
$$;

-- ── sections ───────────────────────────────────────────────────────────────
create or replace function public.move_section(
  p_id uuid,
  p_other_id uuid,
  p_updated_at timestamptz,
  p_other_updated_at timestamptz
)
returns setof public.sections
language plpgsql
security invoker
set search_path = public
as $$
declare
  a public.sections;
  b public.sections;
  r public.sections;
  parked integer;
  n integer;
begin
  if not public.is_creator() then
    raise exception 'Only creators can move sections' using errcode = '42501';
  end if;

  for r in
    select * from sections
    where id in (p_id, p_other_id)
    order by id
    for update
  loop
    if r.id = p_id then a := r; else b := r; end if;
  end loop;

  if a.id is null
     or b.id is null
     or a.module_id <> b.module_id
     or a.updated_at is distinct from p_updated_at
     or b.updated_at is distinct from p_other_updated_at
     or exists (
       select 1 from sections x
       where x.module_id = a.module_id
         and x.order_index > least(a.order_index, b.order_index)
         and x.order_index < greatest(a.order_index, b.order_index)
     )
  then
    raise exception 'move_stale' using errcode = 'P0001';
  end if;

  select coalesce(max(order_index), 0) + 1 into parked
  from sections where module_id = a.module_id;

  update sections set order_index = parked, updated_at = now() where id = a.id;
  get diagnostics n = row_count;
  if n <> 1 then
    raise exception 'The database did not allow this move' using errcode = '42501';
  end if;
  update sections set order_index = a.order_index, updated_at = now() where id = b.id;
  get diagnostics n = row_count;
  if n <> 1 then
    raise exception 'The database did not allow this move' using errcode = '42501';
  end if;
  update sections set order_index = b.order_index, updated_at = now() where id = a.id;

  return query
    select * from sections where id in (a.id, b.id) order by order_index;
end;
$$;

-- Signed-in callers only; the function itself lets only creators through.
revoke all on function public.move_paragraph(uuid, uuid, timestamptz, timestamptz) from public, anon;
revoke all on function public.move_section(uuid, uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.move_paragraph(uuid, uuid, timestamptz, timestamptz) to authenticated, service_role;
grant execute on function public.move_section(uuid, uuid, timestamptz, timestamptz) to authenticated, service_role;

-- ── self-check ─────────────────────────────────────────────────────────────
do $$
declare
  fn text;
begin
  foreach fn in array array[
    'public.move_paragraph(uuid, uuid, timestamptz, timestamptz)',
    'public.move_section(uuid, uuid, timestamptz, timestamptz)'
  ] loop
    -- The caller's rights must apply: a DEFINER function would write past
    -- the creators-only policies.
    if (select prosecdef from pg_proc where oid = fn::regprocedure) then
      raise exception 'atomic moves: % is SECURITY DEFINER', fn;
    end if;
    if has_function_privilege('anon', fn, 'EXECUTE') then
      raise exception 'atomic moves: anon can call %', fn;
    end if;
    if not has_function_privilege('authenticated', fn, 'EXECUTE') then
      raise exception 'atomic moves: a signed-in creator cannot call %', fn;
    end if;
  end loop;

  -- The functions lean on the tables' own protection.
  if not (select relrowsecurity from pg_class where oid = 'public.paragraphs'::regclass)
     or not (select relrowsecurity from pg_class where oid = 'public.sections'::regclass) then
    raise exception 'atomic moves: row level security is off on paragraphs or sections';
  end if;
end $$;
