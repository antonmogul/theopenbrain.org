-- OPENBRAIN-78: Stuart's Retina notes of 2-3 Dec (round 9), text and figures.
-- Deploy the reader and its assets first (the Dalton portrait, the five cow
-- videos, the slower pupil loop), then apply. Every step is guarded on the
-- one value it changes, so a re-run changes nothing and an author's later
-- edit is kept.
do $ob78$
declare
  fovea_paragraph constant uuid := 'b0173343-657f-409f-b4bc-c4518baaefdd';
  dalton_paragraph constant uuid := '1dd1d2ae-f64f-4d19-8ead-f1a343bcae09';
  pupil_box constant uuid := 'ba809667-6a09-5748-8376-d897571dcea4';
  originals constant text := '/publicAssets/images/the-retina/originals/';
  -- d1d45a28: the end of the paragraph, as the 2023 chapter had it.
  fovea_tail constant text := ' This is true for the entire retina except for the fovea – a cone-dense region in the center of the macula that subserves our high visual acuity vision. Within the fovea, the rest of the retina is ‘pushed aside’, such that light does not have to pass through any retinal layers (or any vasculature) before reaching the cones.';
  fovea_before constant text := 'or inverted manner.';
  -- dd04953d: the 2023 chapter had no legend for this image; drafted from
  -- the sentence above.
  fovea_legend constant text := 'In the fovea the other retinal layers are pushed aside, so light reaches the cones without passing through them.';
  -- 453ae8ca: the 2023 chapter's acknowledgements.
  thanks constant text := 'AK and ST acknowledge support from the Canada Research Chairs program and the Sloan Research Fellowships program. We thank the Tanenbaum Open Science Institute (TOSI) and the Vision Health Research Network for financial support for the generation of the online chapter. We thank Gautam Awatramani for providing helpful feedback on the text. We thank Tom Baden, John Dowling, and Maureen and Jay Neitz for providing videos.';
  prose text;
  blocks jsonb;
  fovea_at int;
  dalton uuid;
  linked uuid;
  cow record;
  current_video text;
  stored jsonb;
begin
  -- d1d45a28 and dd04953d: the fovea paragraph and its picture.
  select content #>> '{blocks,0,content}', content -> 'blocks'
    into prose, blocks
    from public.paragraphs where id = fovea_paragraph for update;
  if not found then
    raise exception 'OPENBRAIN-78 missing paragraph %', fovea_paragraph;
  end if;
  if position('pushed aside' in prose) = 0 then
    if right(prose, length(fovea_before)) <> fovea_before then
      raise exception 'OPENBRAIN-78 fovea paragraph drift';
    end if;
    update public.paragraphs
      set content = jsonb_set(content, '{blocks,0,content}', to_jsonb(prose || fovea_tail)),
          updated_at = now()
      where id = fovea_paragraph;
  end if;
  select i - 1 into fovea_at
    from jsonb_array_elements(blocks) with ordinality as b(block, i)
    where block ->> 'type' = 'image' and block ->> 'src' like '%/fovea.webp'
    order by i limit 1;
  if fovea_at is not null and coalesce(blocks -> fovea_at ->> 'caption', '') = '' then
    update public.paragraphs
      set content = jsonb_set(
            content,
            array['blocks', fovea_at::text],
            (content -> 'blocks' -> fovea_at)
              || jsonb_build_object('caption', fovea_legend)
              || case when coalesce(blocks -> fovea_at ->> 'title', '') = ''
                   then jsonb_build_object('title', 'The fovea')
                   else '{}'::jsonb end),
          updated_at = now()
      where id = fovea_paragraph;
  end if;

  -- ff7feccc: John Dalton beside the opening of the colour-vision box.
  insert into public.animations
    (animation_key, title, media_type, image_file_url, interaction_type,
     component_name, config, scientific_domain, load_priority)
  values
    ('animationRetinaJohnDalton', 'John Dalton', 'image',
     '/publicAssets/images/the-retina/boxes/dalton-john-desk.webp',
     'static_image', 'IllustrationPlaceholder',
     jsonb_build_object(
       'images', jsonb_build_array(jsonb_build_object(
         'src', '/publicAssets/images/the-retina/boxes/dalton-john-desk.webp',
         'alt', 'Engraved portrait of John Dalton seated at a desk')),
       'caption', 'John Dalton (1766–1844). Engraving by William Henry Worthington after a painting by Joseph Allen, from Henry Roscoe’s John Dalton and the Rise of Modern Chemistry (1895). Source: Wikimedia Commons, public domain.',
       'diagramType', 'photo',
       'placeholder', true),
     'history', 'low')
  on conflict (animation_key) do nothing;
  select id into dalton from public.animations
    where animation_key = 'animationRetinaJohnDalton';
  select animation_id into linked from public.paragraphs
    where id = dalton_paragraph for update;
  if not found then
    raise exception 'OPENBRAIN-78 missing paragraph %', dalton_paragraph;
  end if;
  if linked is null then
    update public.paragraphs
      set animation_id = dalton, has_animation = true,
          animation_trigger = 'auto', updated_at = now()
      where id = dalton_paragraph;
  end if;

  -- 72e97f49: the Swiss cow in every simulated-vision film (Glaucoma has
  -- had it since OPENBRAIN-104). A film an author has already chosen stays.
  for cow in
    select * from (values
      ('animationNormalVision', 'normal-vision-cow.mp4'),
      ('animationCataracts', 'cataracts-cow.mp4'),
      ('animationDiabeticRetinopathy', 'diabetic-retinopathy-cow.mp4'),
      ('animationAgeRelatedMacularDegeneration', 'macular-degeneration-cow.mp4'),
      ('animationRetinitisPigmentosa', 'retinitis-pigmentosa-cow.mp4')
    ) as films(animation_key, file)
  loop
    update public.animations
      set config = jsonb_set(coalesce(config, '{}'::jsonb), '{videoSrc}', to_jsonb(originals || cow.file)),
          updated_at = now()
      where animation_key = cow.animation_key
        and coalesce(config ->> 'videoSrc', '') = '';
    if not exists (select 1 from public.animations where animation_key = cow.animation_key) then
      raise exception 'OPENBRAIN-78 missing figure %', cow.animation_key;
    end if;
  end loop;

  -- 43f42d0e: the pupil loop on the box's title card, slower again
  -- (0.71 s to about 2.5 s a cycle).
  select box_card #>> '{image,video}' into current_video
    from public.sections where id = pupil_box for update;
  if not found then
    raise exception 'OPENBRAIN-78 missing section %', pupil_box;
  end if;
  if current_video = originals || 'eye-dilate-slow.mp4' then
    update public.sections
      set box_card = jsonb_set(box_card, '{image,video}', to_jsonb(originals || 'eye-dilate-slower.mp4')),
          updated_at = now()
      where id = pupil_box;
  elsif current_video is distinct from originals || 'eye-dilate-slower.mp4' then
    raise exception 'OPENBRAIN-78 pupil loop drift';
  end if;

  -- 453ae8ca: acknowledgements, above the references. Written only while
  -- the chapter has none.
  select credits -> 'acknowledgements' into stored
    from public.modules where slug = 'the-retina' for update;
  if not found then
    raise exception 'OPENBRAIN-78 missing module the-retina';
  end if;
  if stored is null or stored = 'null'::jsonb or stored = '[]'::jsonb then
    update public.modules
      set credits = jsonb_set(coalesce(credits, '{}'::jsonb), '{acknowledgements}', jsonb_build_array(thanks)),
          updated_at = now()
      where slug = 'the-retina';
  end if;
end
$ob78$;
