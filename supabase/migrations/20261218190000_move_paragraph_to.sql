-- One explicit drag / position choice = one transaction and one Undo.
-- p_ids and p_versions are the inclusive range in its current reading order.
-- p_id is the first or last row and moves to the other end. Keep stable ids,
-- existing order_index gaps and all content (including readers' annotations).
-- Install before enabling long moves. The old neighbour RPCs still work.
create or replace function public.move_paragraph_to(
  p_id uuid, p_ids uuid[], p_versions timestamptz[]
)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  n integer := cardinality(p_ids);
  sid uuid;
  current_ids uuid[];
  current_versions timestamptz[];
  slots integer[];
  peers boolean;
  parked integer;
  step integer;
  i integer;
  result jsonb;
begin
  if public.is_creator() is not true then
    raise exception 'Only creators can move blocks' using errcode = '42501';
  end if;
  if n is null or n < 2 or cardinality(p_versions) is distinct from n
     or p_id is null or (p_id is distinct from p_ids[1] and p_id is distinct from p_ids[n]) then
    raise exception 'move_stale';
  end if;

  select section_id into sid from public.paragraphs where id = p_id;
  -- Block fresh foreign-key references during the check. Take row locks
  -- in the same id order as move_paragraph, including rows that could
  -- otherwise move into a gap in the requested range.
  perform 1 from public.sections where id = sid for update;
  if not found then raise exception 'move_stale'; end if;
  perform 1 from public.paragraphs where section_id = sid order by id for update;

  select array_agg(id order by order_index),
         array_agg(updated_at order by order_index),
         array_agg(order_index order by order_index),
         not bool_or(coalesce(is_subsection_header, false))
           and count(distinct coalesce(subsection_level, 0)) = 1
    into current_ids, current_versions, slots, peers
    from public.paragraphs
    where section_id = sid
      and order_index between
        (select order_index from public.paragraphs where section_id = sid and id = p_ids[1])
        and
        (select order_index from public.paragraphs where section_id = sid and id = p_ids[n]);

  if current_ids is distinct from p_ids or current_versions is distinct from p_versions
     or peers is not true then
    raise exception 'move_stale';
  end if;

  -- The order key is unique and immediate. Make one hole, then fill it
  -- in sequence. A refused update or a trigger failure rolls back all rows.
  select max(order_index) + 1 into parked from public.paragraphs where section_id = sid;
  update public.paragraphs set order_index = parked, updated_at = now() where id = p_id;
  if not found then raise exception 'move_stale'; end if;
  step := case when p_id = p_ids[1] then 1 else -1 end;
  i := case when step = 1 then 1 else n end;
  while i + step between 1 and n loop
    update public.paragraphs set order_index = slots[i], updated_at = now()
      where id = p_ids[i + step];
    if not found then raise exception 'move_stale'; end if;
    i := i + step;
  end loop;
  update public.paragraphs set order_index = slots[i], updated_at = now() where id = p_id;
  if not found then raise exception 'move_stale'; end if;

  -- Return only what moved, as one value so PostgREST cannot truncate a
  -- long section at the configured maximum rows per response.
  select jsonb_agg(jsonb_build_object(
      'id', id, 'order_index', order_index, 'updated_at', updated_at
    ) order by order_index)
    into result from public.paragraphs where section_id = sid and id = any(p_ids);
  if jsonb_array_length(result) is distinct from n then raise exception 'move_stale'; end if;
  return result;
end;
$$;

revoke all on function public.move_paragraph_to(uuid, uuid[], timestamptz[]) from public, anon;
grant execute on function public.move_paragraph_to(uuid, uuid[], timestamptz[]) to authenticated, service_role;
