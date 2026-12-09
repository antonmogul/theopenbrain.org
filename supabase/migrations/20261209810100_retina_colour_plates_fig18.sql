-- OPENBRAIN-81: two Retina pictures from Stuart (emails of 4 and 6 Dec 2026).
--
--   1. The Colour vision breakout box opens on his new Ishihara-style plates
--      (same 1400 x 980 canvas and layout as the 2023 eyeDots.svg) with the
--      alt text he asked for.
--   2. Fig 18, the colour-opponency after-image, is his new still: the same
--      four discs and fixation cross, in colours whose after-images flip
--      better on a computer screen. The record keeps its number, title,
--      legend and placement; only the file changes.
--
-- Both files have NEW addresses (/publicAssets is cached for a day, so a
-- picture replaced at its old address would stay old for returning readers),
-- and both are the emailed files byte for byte:
--   ishihara-style-plates.svg  sha256 8bb9f313...cf97, 509,764 bytes
--   colour-opponency.png       sha256 786bbce5...a2cf,  64,740 bytes
--
-- Guarded on the keys it changes: each row moves only while it still names
-- the old file, so a picture a creator has changed since is kept and a
-- replay does nothing. No BEGIN/COMMIT.
--
-- PUSH AFTER THE DEPLOY of the same pull request: the new files must be
-- served before a row names them. Until the push the reader shows the old
-- pictures, whose files stay in the repository.

do $ob81$
declare
  chapter_id uuid;
  old_cover constant text := '/publicAssets/images/eyeDots.svg';
  new_cover constant text :=
    '/publicAssets/images/the-retina/boxes/ishihara-style-plates.svg';
  new_alt constant text :=
    'Ishihara-style colour-blindness plates (illustration, not a diagnostic test)';
  old_figure constant text :=
    '/publicAssets/images/illuImages/animationColorOpponency.png';
  new_figure constant text :=
    '/publicAssets/images/the-retina/figures/colour-opponency.png';
  affected integer;
begin
  select id into chapter_id from public.modules where slug = 'the-retina';
  if chapter_id is null then
    raise notice 'OPENBRAIN-81 pictures: no the-retina module, skipped';
    return;
  end if;

  update public.sections s
     set box_card = jsonb_set(
           jsonb_set(s.box_card, '{image,src}', to_jsonb(new_cover)),
           '{image,alt}', to_jsonb(new_alt)),
         updated_at = now()
   where s.module_id = chapter_id
     and s.slug = 'box-colour-vision'
     and s.box_card #>> '{image,src}' = old_cover;
  get diagnostics affected = row_count;
  raise notice 'OPENBRAIN-81 pictures: % of 1 box covers replaced (a changed cover is kept)', affected;

  update public.animations a
     set image_file_url = new_figure,
         file_size_bytes = 64740,
         updated_at = now()
   where a.animation_key = 'animationColorOpponency'
     and a.image_file_url = old_figure
     and exists (
       select 1
         from public.paragraphs p
         join public.sections s on s.id = p.section_id
        where p.animation_id = a.id
          and s.module_id = chapter_id);
  get diagnostics affected = row_count;
  raise notice 'OPENBRAIN-81 pictures: % of 1 figures replaced (a changed or unlinked figure is kept)', affected;
end
$ob81$;
