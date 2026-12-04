-- OPENBRAIN-78: Stuart's Retina notes of 2-3 Dec (round 9), how long three
-- things stay in the figure pane. Stored as the placements' own flags
-- (paragraphs.content.animationFlags), each written only while the paragraph
-- has no value for it, so a re-run changes nothing and an author's later
-- choice is kept. Push before or after the deploy: the reader before it
-- understands the hold and ignores the quarter-screen room.
do $ob78$
declare
  item record;
  flags jsonb;
begin
  for item in
    select * from (values
      -- e4428afc: the Retinitis pigmentosa film stays to the end of its
      -- section, until section 10's picture comes on.
      ('25c06831-36f4-463e-bc44-1e315a7ba388'::uuid, 'hold', '"next"'::jsonb),
      -- b46d5653: a quarter of a screen of room under the first paragraph
      -- of section 9, so the normal vision film plays longer.
      ('8b3cb725-e2ec-40ec-84da-9fcbfdaf7bfb'::uuid, 'room', '0.25'::jsonb),
      -- 01fe6210: the same under section 7's opening paragraph (it has no
      -- figure), so the section's picture stays a touch longer.
      ('d7a851b1-578c-4c8b-bd25-100f0aa5ddb7'::uuid, 'room', '0.25'::jsonb)
    ) as placements(id, flag, value)
  loop
    select case when jsonb_typeof(content -> 'animationFlags') = 'object'
                then content -> 'animationFlags' else '{}'::jsonb end
      into flags
      from public.paragraphs where id = item.id for update;
    if not found then
      raise exception 'OPENBRAIN-78 missing paragraph %', item.id;
    end if;
    if coalesce(flags -> item.flag, 'null'::jsonb) = 'null'::jsonb then
      update public.paragraphs
        set content = jsonb_set(
              coalesce(content, '{}'::jsonb),
              '{animationFlags}',
              flags || jsonb_build_object(item.flag, item.value)),
            updated_at = now()
        where id = item.id;
    end if;
  end loop;
end
$ob78$;
