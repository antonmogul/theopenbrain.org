-- OPENBRAIN-78 (3d0ae811): Fig 10, Counting photons, is a chart on a white
-- ground, which showed as a white block on the Retina's paper pane (Stuart,
-- 2 Dec: "background of fig should match background of left side"). The
-- figure shell already knows how to set such a picture on the pane's ground
-- (config.paperBlend, as the development loop has had since OPENBRAIN-79),
-- so this is one flag. Written only while the record has no value for it;
-- push before or after the deploy.
do $ob78$
begin
  update public.animations
    set config = coalesce(config, '{}'::jsonb) || '{"paperBlend": true}'::jsonb,
        updated_at = now()
    where animation_key = 'animationRetinaCountingPhotons'
      and not coalesce(config, '{}'::jsonb) ? 'paperBlend';
  if not exists (
    select 1 from public.animations
    where animation_key = 'animationRetinaCountingPhotons'
  ) then
    raise exception 'OPENBRAIN-78 missing figure animationRetinaCountingPhotons';
  end if;
end
$ob78$;
