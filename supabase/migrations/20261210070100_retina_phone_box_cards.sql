-- OPENBRAIN-207: card settings only; no paragraph moves or text rewrites.
-- New keys are set only when absent. Preserve subsequent author choices,
-- every other card key, and boxes in other chapters. Replay is a no-op.
-- Deploy the host first so darken and phoneHint are understood. No new assets.
update public.sections s
   set box_card = jsonb_set(s.box_card, '{darken}', 'false'::jsonb),
       updated_at = now()
 where s.slug = 'box-colour-vision'
   and s.module_id in (select id from public.modules where slug = 'the-retina')
   and jsonb_typeof(s.box_card) = 'object'
   and not (s.box_card ? 'darken');

update public.sections s
   set box_card = jsonb_set(s.box_card, '{phoneHint}',
         to_jsonb('For this test, hold your phone at arm’s length in landscape.'::text)),
       updated_at = now()
 where s.slug = 'box-blind-spot'
   and s.module_id in (select id from public.modules where slug = 'the-retina')
   and jsonb_typeof(s.box_card) = 'object'
   and not (s.box_card ? 'phoneHint');
