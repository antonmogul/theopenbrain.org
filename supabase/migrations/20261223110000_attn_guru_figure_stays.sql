-- OPENBRAIN-215: Figure 1 of Attention became a widget (the Guru's arrow) in
-- 20261223100300. A still image stays in the pane until the next figure by
-- default; a widget leaves with its paragraph, and this one's paragraph is its
-- one-line caption, so the figure was on screen for about 50px of scroll.
-- "Stays: Until the next figure", as the still it replaced. An author's own
-- choice is kept.
update public.paragraphs p
   set content = jsonb_set(p.content, '{animationFlags}',
         coalesce(p.content -> 'animationFlags', '{}'::jsonb) || '{"hold":"next"}'::jsonb),
       updated_at = now()
  from public.sections s, public.modules m, public.animations a
 where p.section_id = s.id and s.module_id = m.id
   and m.slug = 'attention-and-working-memory'
   and p.animation_id = a.id
   and a.animation_key = 'animationAttentionV2Fig1'
   and a.media_type = 'widget'
   and not (coalesce(p.content -> 'animationFlags', '{}'::jsonb) ? 'hold');
