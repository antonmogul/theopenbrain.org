-- OPENBRAIN-105 / f74f3255: replace only the Bipolar cells section placeholder.
-- Deploy the asset first. No figures, paragraphs or review notes change.
-- Guard the replaced art keys; preserve unrelated CMS metadata and author edits.
do $bipolar_art$
declare
  target record;
  current_keys jsonb;
  before_keys constant jsonb := '{"src":"/publicAssets/images/the-retina/sections/placeholder-bipolar-cells-diversify-photoreceptor-signals.webp","alt":"Placeholder image for Bipolar cells diversify photoreceptor signals; temporary chapter-colour artwork","position":"50% 50%","placeholder":true}'::jsonb;
  after_keys constant jsonb := '{"src":"/publicAssets/images/the-retina/sections/bipolar-dacey-2022.webp","alt":"Retinal bipolar cells, Dacey 2022","position":"50% 50%","placeholder":null}'::jsonb;
begin
  for target in
    select s.id, s.art from public.sections s join public.modules m on m.id=s.module_id
    where m.slug='the-retina' and m.status in ('published','draft')
      and s.slug='bipolar-cells-diversify-photoreceptor-signals'
    for update of s
  loop
    current_keys := jsonb_build_object('src',target.art->'src','alt',target.art->'alt',
      'position',target.art->'position','placeholder',target.art->'placeholder');
    if current_keys = before_keys then
      update public.sections set art=(art - 'placeholder') || (after_keys - 'placeholder'),
        updated_at=now() where id=target.id;
    elsif current_keys is distinct from after_keys then
      raise exception 'OPENBRAIN-105: bipolar section art drift; preserve the author edit and reconcile first';
    end if;
  end loop;
end
$bipolar_art$;
