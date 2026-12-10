-- OPENBRAIN-209. Deploy the phoneFit host option before applying this opt-in.
-- Guard only the widget identity/part/option; keep concurrent box copy edits.
DO $migration$
DECLARE target record; current_content jsonb; blocks jsonb; block jsonb;
BEGIN
  FOR target IN SELECT * FROM (VALUES
    -- Paragraph-to-part pairs read from production on 10 Dec 2026 (read only).
    ('4fd08f62-00c0-4ebe-8000-000000000001'::uuid, 'spectrum'),
    ('eb0dd480-b908-5a0f-94f5-1c3e94dbb8b5'::uuid, 'cones'),
    ('c212b84b-8998-5168-8b3f-89e158feca14'::uuid, 'lights'),
    ('64fe1ece-e499-52aa-ab0b-f8099203029a'::uuid, 'channel')
  ) AS targets(id, part)
  LOOP
    SELECT content INTO current_content FROM paragraphs WHERE id = target.id FOR UPDATE;
    SELECT value INTO block FROM jsonb_array_elements(current_content->'blocks')
      WHERE value->>'widgetId' = 'upload:retina-color-vision' AND value->>'part' = target.part;
    IF block IS NULL OR block->>'type' IS DISTINCT FROM 'widget'
      OR (block ? 'phoneFit' AND block->>'phoneFit' IS DISTINCT FROM 'native') THEN
      RAISE EXCEPTION 'Colour phone placement changed since reviewed: %', target.id;
    END IF;
    IF block->>'phoneFit' = 'native' THEN CONTINUE; END IF;
    SELECT jsonb_agg(CASE WHEN value->>'widgetId' = 'upload:retina-color-vision'
      AND value->>'part' = target.part THEN value || '{"phoneFit":"native"}'::jsonb
      ELSE value END ORDER BY ord) INTO blocks
      FROM jsonb_array_elements(current_content->'blocks') WITH ORDINALITY AS b(value, ord);
    UPDATE paragraphs SET content = jsonb_set(current_content, '{blocks}', blocks), updated_at = now()
      WHERE id = target.id;
  END LOOP;
END $migration$;
