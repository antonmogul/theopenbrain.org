-- OPENBRAIN-208: Stuart's 10 December phone placements and exact email copy.
-- Deploy the inlineAfter/inlineHidden reader first. Desktop animation_id,
-- trigger, hold, number, prose and every breakout box remain untouched.
-- Each choice is guarded on only its own key; creator overrides are kept.
do $ob208$
declare
  chapter uuid;
  choice record;
begin
  select id into chapter from public.modules where slug = 'the-retina';
  if chapter is null then return; end if;
  for choice in select * from (values
    ('bfb594df-a813-4762-8dfa-8c81d470d38a', 'widget-upload:retina-rod-vs-cone-circuits', '53ba8f11-4513-4f89-bb14-2246ecafcd18'),
    ('901b315e-65f7-457d-8526-0b537fae86e4', 'widget-upload:retina-light-sensitive-ganglion-cells', '34fee795-e864-4e1d-ad85-9d08ca8f11a6'),
    ('fd564629-be00-4f8a-b218-0a5437b594d4', 'animationWavesOfActivity', '9ddc1c79-a97d-48c2-b5e9-ecf1a6dfe9c0'),
    ('fef36b77-19b7-4ca5-869d-81a46186661a', 'animationCataracts', 'f2fcf14e-914a-44ae-96ba-7c1eefe69659'),
    ('fe833e48-bcc5-4af3-921c-1d62d42dccc9', 'animationGlaucoma', 'b2b947fe-ddd1-4e32-89e4-11e66566bc6c'),
    ('7d7d821e-03de-4336-bad8-827f063f0ebd', 'animationDiabeticRetinopathy', '6826b459-418c-44cb-91f2-d12df25e030b'),
    ('e69745f5-41b1-402a-910a-1bc574c2e99a', 'animationAgeRelatedMacularDegeneration', '5d07c4f3-da8c-499b-9d59-c5821fbe5691'),
    ('25c06831-36f4-463e-bc44-1e315a7ba388', 'animationRetinitisPigmentosa', 'c1452029-5f88-4072-af0b-5a8287b88596')
  ) as choices(trigger_id, figure_key, after_id)
  loop
    update public.paragraphs p
       set content = jsonb_set(coalesce(p.content, '{}'::jsonb), '{animationFlags}',
         coalesce(p.content -> 'animationFlags', '{}'::jsonb)
           || jsonb_build_object('inlineAfter', choice.after_id)), updated_at = now()
      from public.sections s, public.animations a
     where p.id = choice.trigger_id::uuid and p.section_id = s.id
       and s.module_id = chapter and s.slug not like 'box-%'
       and p.animation_id = a.id and a.animation_key = choice.figure_key
       and not (coalesce(p.content -> 'animationFlags', '{}'::jsonb) ? 'inlineAfter')
       and exists (select 1 from public.paragraphs target
                    where target.id = choice.after_id::uuid and target.section_id = s.id
                      and target.animation_id is null and target.order_index > p.order_index);
  end loop;

  update public.paragraphs p
     set content = jsonb_set(coalesce(p.content, '{}'::jsonb), '{animationFlags}',
       coalesce(p.content -> 'animationFlags', '{}'::jsonb)
         || '{"inlineHidden":true}'::jsonb), updated_at = now()
    from public.sections s, public.animations a
   where p.id = '08333789-23e1-4864-bb75-de07fc3447d4' and p.section_id = s.id
     and s.module_id = chapter and s.slug not like 'box-%'
     and p.animation_id = a.id and a.animation_key = 'animationRetinalCircuitsTransition'
     and not (coalesce(p.content -> 'animationFlags', '{}'::jsonb) ? 'inlineHidden');

  -- Change this one legend only while it is still the previous supplied copy.
  update public.paragraphs p
     set content = jsonb_set(p.content, '{blocks}', (
       select jsonb_agg(case when b ->> 'type' = 'image'
         and b ->> 'src' = '/publicAssets/images/the-retina/originals/fovea.webp'
         and b ->> 'caption' = 'In the fovea the other retinal layers are pushed aside, so light reaches the cones without passing through them.'
         then jsonb_set(b, '{caption}', to_jsonb('In the fovea, all neuron types other than cone photoreceptors are pushed aside, so that light directly reaches cones without passing through other retinal layers.'::text))
         else b end order by n)
       from jsonb_array_elements(p.content -> 'blocks') with ordinality as blocks(b, n)
     )), updated_at = now()
    from public.sections s
   where p.id = 'b0173343-657f-409f-b4bc-c4518baaefdd' and p.section_id = s.id
     and s.module_id = chapter and s.slug not like 'box-%'
     and exists (select 1 from jsonb_array_elements(p.content -> 'blocks') b
       where b ->> 'src' = '/publicAssets/images/the-retina/originals/fovea.webp'
         and b ->> 'caption' = 'In the fovea the other retinal layers are pushed aside, so light reaches the cones without passing through them.');

  -- Preserve the rest of the author's credits, including the funder's logo/link.
  update public.modules
     set credits = replace(credits::text, 'Vision Health Research Network',
                           'Vision Science Research Network')::jsonb, updated_at = now()
   where id = chapter and credits::text like '%Vision Health Research Network%';
end
$ob208$;
