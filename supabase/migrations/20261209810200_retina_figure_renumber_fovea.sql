-- OPENBRAIN-81 (Stuart's note 276706c2, 7 Dec 2026): "i guess this fig
-- should get a number, and all fig numbers below adjusted accordingly".
--
-- The figure he pointed at is the fovea picture in the text of "Organization
-- and cell types in the retina", which round 9 (20261205780100) gave a title
-- and a legend but no number. The audit found one more figure with no
-- number: the Direction selectivity widget, which moved from a band in the
-- text into the figure pane after the last renumbering (20261124079900).
-- Both get a number in reading order, so the chapter's figures run 1-36
-- (they ran 1-34 with two gaps):
--
--   Fig 5   the fovea (new); the old 5-18 become 6-19
--   Fig 20  Direction selectivity (new); the old 19-34 become 21-36
--
-- Reading order is OPENBRAIN-79's (20261124079200): a record counts at its
-- first placement, and a paragraph that carries both a record and a picture
-- shows the record first. Figures inside breakout boxes are not in the
-- series (John Dalton's portrait). The Retina cites no figure by number in
-- its prose, legends or figure records (audited 9 Dec 2026 with anonymous
-- GETs), so no text changes.
--
-- Two guarded updates, both replayable:
--   1. animations.config.figureNumber moves from today's number to the new
--      one, only while it still holds exactly today's number; Direction
--      selectivity gets 20 only while it has none. A number a creator
--      changed is kept. The record must be linked from the Retina and from
--      no other chapter, as in OPENBRAIN-67 and 79. Records 1-4 keep their
--      numbers and are not listed.
--   2. Each picture in the text (paragraphs.content.blocks[], type "image",
--      matched by its src inside the Retina's own sections, boxes left out)
--      moves the same way; the fovea gets 5 only while its number is missing,
--      JSON null or empty. Every other key of the block, the other blocks
--      and the rest of content are kept.
--
-- Data only: the reader already draws a number on a picture in the text and
-- on a widget in the pane. Push before or after the deploy. No BEGIN/COMMIT.

do $ob81$
declare
  chapter_id uuid;
  affected integer;
begin
  select id into chapter_id from public.modules where slug = 'the-retina';
  if chapter_id is null then
    raise notice 'OPENBRAIN-81 renumber: no the-retina module, skipped';
    return;
  end if;

  update public.animations a
     set config = jsonb_set(coalesce(a.config, '{}'::jsonb), '{figureNumber}',
                            to_jsonb(fig.new_number)),
         updated_at = now()
    from (values
      ('animationLatteralOrganization', 5, 6),
      ('widget-upload:retina-synaptic-architecture', 7, 8),
      ('widget-upload:retina-photoreceptors', 8, 9),
      ('animationRetinaCountingPhotons', 10, 11),
      ('animationRetinalCellTypes3', 11, 12),
      ('animationRetinalCellTypes2', 12, 13),
      ('widget-upload:retina-on-off-bipolar-cells', 14, 15),
      ('animationRetinalCircuitsTransition', 16, 17),
      ('widget-upload:retina-center-surround', 17, 18),
      ('animationColorOpponency', 18, 19),
      ('widget-upload:retina-direction-selectivity', null, 20),
      ('widget-upload:retina-object-motion-sensitivity', 20, 22),
      ('widget-upload:retina-rod-vs-cone-circuits', 21, 23),
      ('widget-upload:retina-light-sensitive-ganglion-cells', 22, 24),
      ('animationEyeMovements', 24, 26),
      ('animationRetinaDevelopment', 26, 28),
      ('animationWavesOfActivity', 27, 29),
      ('animationNormalVision', 28, 30),
      ('animationCataracts', 29, 31),
      ('animationGlaucoma', 30, 32),
      ('animationDiabeticRetinopathy', 31, 33),
      ('animationAgeRelatedMacularDegeneration', 32, 34),
      ('animationRetinitisPigmentosa', 33, 35)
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
  raise notice 'OPENBRAIN-81 renumber: % of 23 records renumbered (changed, unlinked or shared records skipped)', affected;

  with img(src, old_number, new_number) as (values
      ('/publicAssets/images/the-retina/originals/fovea.webp', null::int, 5),
      ('/publicAssets/images/the-retina/originals/schultze-rods-cones.webp', 6, 7),
      ('/publicAssets/images/the-retina/originals/waveLength.webp', 9, 10),
      ('/publicAssets/images/the-retina/originals/ONOFFLamina.webp', 13, 14),
      ('/publicAssets/images/the-retina/originals/bipolarCellTerminal.webp', 15, 16),
      ('/publicAssets/images/the-retina/originals/GABAergic.webp', 19, 21),
      ('/publicAssets/images/the-retina/originals/retinoRecipientRegions.webp', 23, 25),
      ('/publicAssets/images/the-retina/originals/testSpotLuminance.webp', 25, 27),
      ('/publicAssets/images/the-retina/originals/ramonYCajal.webp', 34, 36)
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
  raise notice 'OPENBRAIN-81 renumber: % of 9 picture paragraphs renumbered (changed or missing pictures skipped)', affected;
end
$ob81$;
