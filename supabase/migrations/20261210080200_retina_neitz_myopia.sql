-- OPENBRAIN-208 / 88d9f1f1: restore Maureen and Jay Neitz's original film.
-- Source: repo commit 90d22380, public/publicAssets/video/breakSections/neitz-myopia.mp4.
-- New addresses avoid the publicAssets day-long cache. DEPLOY the files and
-- local figure-player support first. No box rows or existing prose are moved.
-- The story-of-the-eye section ends at the Refractive errors anchor today;
-- a new figure-only paragraph follows the boxes, with desktop reading room.
-- New Fig 4; old 4-36 become 5-37. Guarded per-key, as in 20261209810200.
do $ob208neitz$
declare
  chapter_id uuid;
  eye_id uuid;
  affected integer;
  film_id constant uuid := '02080000-0000-4000-8000-000000000002';
  placement_id constant uuid := '02080000-0000-4000-8000-000000000003';
begin
  select id into chapter_id from public.modules where slug = 'the-retina';
  if chapter_id is null then return; end if;
  select id into eye_id from public.sections
    where module_id = chapter_id and slug = 'story-of-the-eye';
  if eye_id is null or not exists (
    select 1 from public.sections b join public.paragraphs p on p.id = b.anchor_paragraph_id
    where b.module_id = chapter_id and b.slug = 'box-refractive-errors'
      and b.parent_section_id = eye_id and p.section_id = eye_id
      and p.id = '8db9c849-1cbf-4217-a4cd-d0da1597705e' and p.order_index = 1
  ) then raise exception 'OPENBRAIN-208: refractive-errors placement drift'; end if;
  if exists (select 1 from public.paragraphs where section_id = eye_id
              and order_index >= 2 and id <> placement_id)
     or exists (select 1 from public.paragraphs where id = placement_id
                 and (section_id <> eye_id or order_index <> 2 or animation_id is distinct from film_id))
     or exists (select 1 from public.animations where animation_key = 'animationNeitzMyopia' and id <> film_id)
     or exists (select 1 from public.animations where id = film_id and animation_key <> 'animationNeitzMyopia')
  then raise exception 'OPENBRAIN-208: Neitz destination changed; preserve the author edit'; end if;

  insert into public.animations
    (id, animation_key, title, media_type, interaction_type, video_file_url, component_name, config, file_size_bytes)
  values (film_id, 'animationNeitzMyopia', 'Maureen and Jay Neitz', 'video', 'static_image', '/publicAssets/videos/retina/neitz-myopia.mp4',
    'IllustrationPlaceholder', '{"placeholder":true,"figureNumber":4,"caption":"Possible causes and cures for myopia","images":[{"src":"/publicAssets/videos/retina/neitz-myopia.webp","video":"/publicAssets/videos/retina/neitz-myopia.mp4","play":"player","posterPlay":"chapter","alt":"Maureen and Jay Neitz: Possible causes and cures for myopia"}]}', 19730120)
  on conflict (id) do nothing;
  insert into public.paragraphs
    (id, section_id, order_index, content, has_animation, animation_id, animation_trigger, is_subsection_header, subsection_level)
  values (placement_id, eye_id, 2, '{"blocks":[],"animationFlags":{"room":1,"hold":"next"}}',
    true, film_id, 'auto', false, 0)
  on conflict (id) do nothing;

  update public.animations a
     set config = jsonb_set(coalesce(a.config, '{}'::jsonb), '{figureNumber}',
                            to_jsonb(fig.new_number)),
         updated_at = now()
    from (values
      ('widget-upload:retina-retinal-cell-types', 4, 5),
      ('animationLatteralOrganization', 6, 7),
      ('widget-upload:retina-synaptic-architecture', 8, 9),
      ('widget-upload:retina-photoreceptors', 9, 10),
      ('animationRetinaCountingPhotons', 11, 12),
      ('animationRetinalCellTypes3', 12, 13),
      ('animationRetinalCellTypes2', 13, 14),
      ('widget-upload:retina-on-off-bipolar-cells', 15, 16),
      ('animationRetinalCircuitsTransition', 17, 18),
      ('widget-upload:retina-center-surround', 18, 19),
      ('animationColorOpponency', 19, 20),
      ('widget-upload:retina-direction-selectivity', 20, 21),
      ('widget-upload:retina-object-motion-sensitivity', 22, 23),
      ('widget-upload:retina-rod-vs-cone-circuits', 23, 24),
      ('widget-upload:retina-light-sensitive-ganglion-cells', 24, 25),
      ('animationEyeMovements', 26, 27),
      ('animationRetinaDevelopment', 28, 29),
      ('animationWavesOfActivity', 29, 30),
      ('animationNormalVision', 30, 31),
      ('animationCataracts', 31, 32),
      ('animationGlaucoma', 32, 33),
      ('animationDiabeticRetinopathy', 33, 34),
      ('animationAgeRelatedMacularDegeneration', 34, 35),
      ('animationRetinitisPigmentosa', 35, 36)
    ) as fig(animation_key, old_number, new_number)
   where a.animation_key = fig.animation_key
     and case
           when fig.old_number is null
             then coalesce(a.config->>'figureNumber', '') = ''
           else jsonb_typeof(a.config->'figureNumber') = 'number'
            and (a.config->>'figureNumber') = fig.old_number::text
         end
     and exists (
       select 1 from public.sections s
        where s.module_id = chapter_id
          and (s.animation_id = a.id or exists (
            select 1 from public.paragraphs p
             where p.section_id = s.id and p.animation_id = a.id)))
     and not exists (
       select 1 from public.sections s
        where s.module_id is distinct from chapter_id
          and (s.animation_id = a.id or exists (
            select 1 from public.paragraphs p
             where p.section_id = s.id and p.animation_id = a.id)));
  get diagnostics affected = row_count;
  raise notice 'OPENBRAIN-208 renumber: % of 24 records renumbered (changed, unlinked or shared records skipped)', affected;

  with img(src, old_number, new_number) as (values
      ('/publicAssets/images/the-retina/originals/fovea.webp', 5, 6),
      ('/publicAssets/images/the-retina/originals/schultze-rods-cones.webp', 7, 8),
      ('/publicAssets/images/the-retina/originals/waveLength.webp', 10, 11),
      ('/publicAssets/images/the-retina/originals/ONOFFLamina.webp', 14, 15),
      ('/publicAssets/images/the-retina/originals/bipolarCellTerminal.webp', 16, 17),
      ('/publicAssets/images/the-retina/originals/GABAergic.webp', 21, 22),
      ('/publicAssets/images/the-retina/originals/retinoRecipientRegions.webp', 25, 26),
      ('/publicAssets/images/the-retina/originals/testSpotLuminance.webp', 27, 28),
      ('/publicAssets/images/the-retina/originals/ramonYCajal.webp', 36, 37)
  ),
  marked as (
    select p.id, b.ord, b.block, i.new_number,
           i.src is not null
           and case
                 when i.old_number is null
                   then coalesce(b.block->>'figureNumber', '') = ''
                 else jsonb_typeof(b.block->'figureNumber') = 'number'
                  and (b.block->>'figureNumber') = i.old_number::text
               end as moves
      from public.paragraphs p
      join public.sections s
        on s.id = p.section_id
       and s.module_id = chapter_id
       and s.slug not like 'box-%'
      cross join lateral jsonb_array_elements(p.content->'blocks')
           with ordinality as b(block, ord)
      left join img i
        on b.block->>'type' = 'image' and b.block->>'src' = i.src
     where jsonb_typeof(p.content->'blocks') = 'array'
  ),
  rebuilt as (
    select id,
           jsonb_agg(
             case when moves
                  then block || jsonb_build_object('figureNumber', new_number)
                  else block end
             order by ord
           ) as blocks
      from marked
     group by id
    having bool_or(moves)
  )
  update public.paragraphs p
     set content = jsonb_set(p.content, '{blocks}', r.blocks),
         updated_at = now()
    from rebuilt r
   where p.id = r.id;
  get diagnostics affected = row_count;
  raise notice 'OPENBRAIN-208 renumber: % of 9 picture paragraphs renumbered (changed or missing pictures skipped)', affected;
end
$ob208neitz$;
