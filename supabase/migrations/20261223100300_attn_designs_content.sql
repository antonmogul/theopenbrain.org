-- OPENBRAIN-215: the Attention chapter's ready designs go in.
--
-- 1. The "Hemispatial neglect" and "Bottom up vs. Top down attention" blocks
--    said "Design: Malpeso Studio · Build: to come". The widgets are built
--    (uploads attn-hemispatial-neglect and attn-top-down-bottom-up), so the
--    credit keeps the design line and drops the promise. Once the uploads
--    are published the blocks show the widgets instead of "Coming soon".
-- 2. Figure 1 (animationAttentionV2Fig1, "The guru and princes by Nandalal
--    Bose") was a plain JPEG in the figure shell. It becomes a widget figure
--    (media_type 'widget', IllustrationWidget) that runs the upload
--    attn-guru-arrow: Maura's clean painting with the arrow that is nocked,
--    loosed and nocked again. The figure keeps its number (1), title and
--    caption. The JPEG moves from image_file_url / config.images (which made
--    the pane draw the figure shell) to config.poster, which the pane shows
--    if the widget cannot load. `placeholder` and `draft` go: the figure is
--    real now. The other Attention figures keep their `draft` flags.
--
-- PUSH THE THREE attn-* UPLOAD MIGRATIONS FIRST (20261223100000, 100100,
-- 100200): this raises if the Guru upload is not published yet, so the pane
-- never points at a widget that is missing. Idempotent, one transaction per
-- statement (no BEGIN/COMMIT).
do $ob215$
declare
  v_module uuid;
begin
  select id into v_module from public.modules where slug = 'attention-and-working-memory';
  if v_module is null then return; end if;

  update public.paragraphs p
     set content = jsonb_set(
           p.content,
           '{blocks}',
           (select jsonb_agg(
                     case
                       when b->>'widgetId' in ('upload:attn-hemispatial-neglect', 'upload:attn-top-down-bottom-up')
                        and b->>'credit' = 'Design: Malpeso Studio · Build: to come'
                       then jsonb_set(b, '{credit}', '"Design: Malpeso Studio"'::jsonb)
                       else b
                     end
                     order by ord)
              from jsonb_array_elements(p.content->'blocks') with ordinality as t(b, ord))
         )
    from public.sections s
   where s.id = p.section_id
     and s.module_id = v_module
     and jsonb_typeof(p.content->'blocks') = 'array'
     and exists (
       select 1 from jsonb_array_elements(p.content->'blocks') b
        where b->>'widgetId' in ('upload:attn-hemispatial-neglect', 'upload:attn-top-down-bottom-up')
          and b->>'credit' = 'Design: Malpeso Studio · Build: to come'
     );

  if not exists (
    select 1 from public.widget_uploads where slug = 'attn-guru-arrow' and status = 'published'
  ) then
    raise exception 'OPENBRAIN-215: publish the attn-guru-arrow upload (20261223100200) before pointing Figure 1 at it';
  end if;

  update public.animations a
     set media_type = 'widget',
         component_name = 'IllustrationWidget',
         image_file_url = null,
         config = (coalesce(a.config, '{}'::jsonb) - 'placeholder' - 'draft' - 'images' - 'diagramType' - 'note')
                  || jsonb_build_object(
                       'widgetId', 'upload:attn-guru-arrow',
                       'poster', '/publicAssets/images/attention/fig01-guru-and-princes-nandalal-bose.jpeg',
                       'posterAlt', 'A painting: a guru and five princes, one aiming a bow at a bird in a tree.'
                     ),
         updated_at = now()
   where a.animation_key = 'animationAttentionV2Fig1'
     and (a.media_type is distinct from 'widget'
          or a.config->>'widgetId' is distinct from 'upload:attn-guru-arrow');
end
$ob215$;
