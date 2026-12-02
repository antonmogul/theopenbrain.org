-- OPENBRAIN-104: restore the 2023 Retina artwork; do not alter author prose or captions.
-- Deploy assets and the configurable flip-video reader before applying.
DO $repair$
BEGIN

DECLARE current_value jsonb;
BEGIN
  SELECT content#>'{blocks,1,src}' INTO current_value FROM paragraphs WHERE id='03f92733-17dd-46a2-9131-c3c64875dba1';
  IF NOT FOUND THEN RAISE EXCEPTION 'OPENBRAIN-104 missing paragraphs 03f92733-17dd-46a2-9131-c3c64875dba1'; END IF;
  IF current_value IS DISTINCT FROM $json$"/publicAssets/images/the-retina/originals/GABAergic.webp"$json$::jsonb THEN
  IF current_value IS DISTINCT FROM $json$"GABAergic"$json$::jsonb THEN
    RAISE EXCEPTION 'OPENBRAIN-104 paragraphs 03f92733-17dd-46a2-9131-c3c64875dba1 src drift';
  END IF;
  UPDATE paragraphs SET content=jsonb_set(COALESCE(content,'{}'::jsonb),'{blocks,1,src}',$json$"/publicAssets/images/the-retina/originals/GABAergic.webp"$json$::jsonb),updated_at=now() WHERE id='03f92733-17dd-46a2-9131-c3c64875dba1';
  END IF;
END;

DECLARE current_value jsonb;
BEGIN
  SELECT content#>'{blocks,1,src}' INTO current_value FROM paragraphs WHERE id='b9d2316d-f213-4d6d-a0ad-21aa85194e9a';
  IF NOT FOUND THEN RAISE EXCEPTION 'OPENBRAIN-104 missing paragraphs b9d2316d-f213-4d6d-a0ad-21aa85194e9a'; END IF;
  IF current_value IS DISTINCT FROM $json$"/publicAssets/images/the-retina/originals/ONOFFLamina.webp"$json$::jsonb THEN
  IF current_value IS DISTINCT FROM $json$"ONOFFLamina"$json$::jsonb THEN
    RAISE EXCEPTION 'OPENBRAIN-104 paragraphs b9d2316d-f213-4d6d-a0ad-21aa85194e9a src drift';
  END IF;
  UPDATE paragraphs SET content=jsonb_set(COALESCE(content,'{}'::jsonb),'{blocks,1,src}',$json$"/publicAssets/images/the-retina/originals/ONOFFLamina.webp"$json$::jsonb),updated_at=now() WHERE id='b9d2316d-f213-4d6d-a0ad-21aa85194e9a';
  END IF;
END;

DECLARE current_value jsonb;
BEGIN
  SELECT content#>'{blocks,1,src}' INTO current_value FROM paragraphs WHERE id='c8b845f1-30b8-45b8-8dce-dd8ec14d1ab7';
  IF NOT FOUND THEN RAISE EXCEPTION 'OPENBRAIN-104 missing paragraphs c8b845f1-30b8-45b8-8dce-dd8ec14d1ab7'; END IF;
  IF current_value IS DISTINCT FROM $json$"/publicAssets/images/the-retina/originals/schultze-rods-cones.webp"$json$::jsonb THEN
  IF current_value IS DISTINCT FROM $json$"RodBySchultze"$json$::jsonb THEN
    RAISE EXCEPTION 'OPENBRAIN-104 paragraphs c8b845f1-30b8-45b8-8dce-dd8ec14d1ab7 src drift';
  END IF;
  UPDATE paragraphs SET content=jsonb_set(COALESCE(content,'{}'::jsonb),'{blocks,1,src}',$json$"/publicAssets/images/the-retina/originals/schultze-rods-cones.webp"$json$::jsonb),updated_at=now() WHERE id='c8b845f1-30b8-45b8-8dce-dd8ec14d1ab7';
  END IF;
END;

DECLARE current_value jsonb;
BEGIN
  SELECT content#>'{blocks,1,src}' INTO current_value FROM paragraphs WHERE id='f1367906-547e-4bf2-886e-6e8a04cd0902';
  IF NOT FOUND THEN RAISE EXCEPTION 'OPENBRAIN-104 missing paragraphs f1367906-547e-4bf2-886e-6e8a04cd0902'; END IF;
  IF current_value IS DISTINCT FROM $json$"/publicAssets/images/the-retina/originals/testSpotLuminance.webp"$json$::jsonb THEN
  IF current_value IS DISTINCT FROM $json$"testSpotLuminance"$json$::jsonb THEN
    RAISE EXCEPTION 'OPENBRAIN-104 paragraphs f1367906-547e-4bf2-886e-6e8a04cd0902 src drift';
  END IF;
  UPDATE paragraphs SET content=jsonb_set(COALESCE(content,'{}'::jsonb),'{blocks,1,src}',$json$"/publicAssets/images/the-retina/originals/testSpotLuminance.webp"$json$::jsonb),updated_at=now() WHERE id='f1367906-547e-4bf2-886e-6e8a04cd0902';
  END IF;
END;

DECLARE current_value jsonb;
BEGIN
  SELECT content#>'{blocks,1,src}' INTO current_value FROM paragraphs WHERE id='85132323-78dc-4bc7-9851-9bd36c8a59c7';
  IF NOT FOUND THEN RAISE EXCEPTION 'OPENBRAIN-104 missing paragraphs 85132323-78dc-4bc7-9851-9bd36c8a59c7'; END IF;
  IF current_value IS DISTINCT FROM $json$"/publicAssets/images/the-retina/originals/ramonYCajal.webp"$json$::jsonb THEN
  IF current_value IS DISTINCT FROM $json$"ramonYCajal"$json$::jsonb THEN
    RAISE EXCEPTION 'OPENBRAIN-104 paragraphs 85132323-78dc-4bc7-9851-9bd36c8a59c7 src drift';
  END IF;
  UPDATE paragraphs SET content=jsonb_set(COALESCE(content,'{}'::jsonb),'{blocks,1,src}',$json$"/publicAssets/images/the-retina/originals/ramonYCajal.webp"$json$::jsonb),updated_at=now() WHERE id='85132323-78dc-4bc7-9851-9bd36c8a59c7';
  END IF;
END;

DECLARE images jsonb;
BEGIN
  SELECT COALESCE(jsonb_agg(b->'src'),'[]'::jsonb) INTO images FROM paragraphs p CROSS JOIN LATERAL jsonb_array_elements(p.content->'blocks') b WHERE p.id='b0173343-657f-409f-b4bc-c4518baaefdd' AND b->>'type'='image';
  IF images!=$json$["/publicAssets/images/the-retina/originals/fovea.webp"]$json$::jsonb THEN
  IF images!='[]'::jsonb THEN RAISE EXCEPTION 'OPENBRAIN-104 fovea image drift'; END IF;
  UPDATE paragraphs SET content=jsonb_set(content,'{blocks}',(content->'blocks') || $json$[{"type":"image","src":"/publicAssets/images/the-retina/originals/fovea.webp","alt":"Cross-section of the retina showing the foveal pit and the displaced inner retinal layers","closed":false}]$json$::jsonb),updated_at=now() WHERE id='b0173343-657f-409f-b4bc-c4518baaefdd';
  IF NOT FOUND THEN RAISE EXCEPTION 'OPENBRAIN-104 missing fovea paragraph'; END IF;
  END IF;
END;

DECLARE current_value jsonb;
BEGIN
  SELECT content#>'{blocks,1,src}' INTO current_value FROM paragraphs WHERE id='42828df2-c097-4ecc-9a06-978899b5ccad';
  IF NOT FOUND THEN RAISE EXCEPTION 'OPENBRAIN-104 missing paragraphs 42828df2-c097-4ecc-9a06-978899b5ccad'; END IF;
  IF current_value IS DISTINCT FROM $json$"/publicAssets/images/the-retina/originals/waveLength.webp"$json$::jsonb THEN
  IF current_value IS DISTINCT FROM $json$"waveLength"$json$::jsonb THEN
    RAISE EXCEPTION 'OPENBRAIN-104 paragraphs 42828df2-c097-4ecc-9a06-978899b5ccad src drift';
  END IF;
  UPDATE paragraphs SET content=jsonb_set(COALESCE(content,'{}'::jsonb),'{blocks,1,src}',$json$"/publicAssets/images/the-retina/originals/waveLength.webp"$json$::jsonb),updated_at=now() WHERE id='42828df2-c097-4ecc-9a06-978899b5ccad';
  END IF;
END;

DECLARE current_value jsonb;
BEGIN
  SELECT content#>'{blocks,1,src}' INTO current_value FROM paragraphs WHERE id='0b0abadc-4e4c-44a8-b1a8-c146e1549324';
  IF NOT FOUND THEN RAISE EXCEPTION 'OPENBRAIN-104 missing paragraphs 0b0abadc-4e4c-44a8-b1a8-c146e1549324'; END IF;
  IF current_value IS DISTINCT FROM $json$"/publicAssets/images/the-retina/originals/bipolarCellTerminal.webp"$json$::jsonb THEN
  IF current_value IS DISTINCT FROM $json$"bipolarCellTerminal"$json$::jsonb THEN
    RAISE EXCEPTION 'OPENBRAIN-104 paragraphs 0b0abadc-4e4c-44a8-b1a8-c146e1549324 src drift';
  END IF;
  UPDATE paragraphs SET content=jsonb_set(COALESCE(content,'{}'::jsonb),'{blocks,1,src}',$json$"/publicAssets/images/the-retina/originals/bipolarCellTerminal.webp"$json$::jsonb),updated_at=now() WHERE id='0b0abadc-4e4c-44a8-b1a8-c146e1549324';
  END IF;
END;

DECLARE current_value jsonb;
BEGIN
  SELECT content#>'{blocks,1,src}' INTO current_value FROM paragraphs WHERE id='82e3b741-f487-483d-961b-83710b62557e';
  IF NOT FOUND THEN RAISE EXCEPTION 'OPENBRAIN-104 missing paragraphs 82e3b741-f487-483d-961b-83710b62557e'; END IF;
  IF current_value IS DISTINCT FROM $json$"/publicAssets/images/the-retina/originals/retinoRecipientRegions.webp"$json$::jsonb THEN
  IF current_value IS DISTINCT FROM $json$"retinoRecipientRegions"$json$::jsonb THEN
    RAISE EXCEPTION 'OPENBRAIN-104 paragraphs 82e3b741-f487-483d-961b-83710b62557e src drift';
  END IF;
  UPDATE paragraphs SET content=jsonb_set(COALESCE(content,'{}'::jsonb),'{blocks,1,src}',$json$"/publicAssets/images/the-retina/originals/retinoRecipientRegions.webp"$json$::jsonb),updated_at=now() WHERE id='82e3b741-f487-483d-961b-83710b62557e';
  END IF;
END;

DECLARE current_value jsonb;
BEGIN
  SELECT content#>'{blocks,1,fit}' INTO current_value FROM paragraphs WHERE id='c8b845f1-30b8-45b8-8dce-dd8ec14d1ab7';
  IF NOT FOUND THEN RAISE EXCEPTION 'OPENBRAIN-104 missing paragraphs c8b845f1-30b8-45b8-8dce-dd8ec14d1ab7'; END IF;
  IF current_value IS DISTINCT FROM $json$"screen"$json$::jsonb THEN
  IF current_value IS DISTINCT FROM NULL THEN
    RAISE EXCEPTION 'OPENBRAIN-104 paragraphs c8b845f1-30b8-45b8-8dce-dd8ec14d1ab7 fit drift';
  END IF;
  UPDATE paragraphs SET content=jsonb_set(COALESCE(content,'{}'::jsonb),'{blocks,1,fit}',$json$"screen"$json$::jsonb),updated_at=now() WHERE id='c8b845f1-30b8-45b8-8dce-dd8ec14d1ab7';
  END IF;
END;

DECLARE current_value jsonb;
BEGIN
  SELECT config#>'{images}' INTO current_value FROM animations WHERE id='3d26f62a-03c1-4757-9551-2ca856e1c47c';
  IF NOT FOUND THEN RAISE EXCEPTION 'OPENBRAIN-104 missing animations 3d26f62a-03c1-4757-9551-2ca856e1c47c'; END IF;
  IF current_value IS DISTINCT FROM $json$[{"src":"/publicAssets/images/the-retina/originals/photoreceptors_illu.webp","alt":"Rod outer-segment current–voltage relationships in darkness, half-saturating light and saturating light"}]$json$::jsonb THEN
  IF current_value IS DISTINCT FROM NULL THEN
    RAISE EXCEPTION 'OPENBRAIN-104 animations 3d26f62a-03c1-4757-9551-2ca856e1c47c images drift';
  END IF;
  UPDATE animations SET config=jsonb_set(COALESCE(config,'{}'::jsonb),'{images}',$json$[{"src":"/publicAssets/images/the-retina/originals/photoreceptors_illu.webp","alt":"Rod outer-segment current–voltage relationships in darkness, half-saturating light and saturating light"}]$json$::jsonb),updated_at=now() WHERE id='3d26f62a-03c1-4757-9551-2ca856e1c47c';
  END IF;
END;

DECLARE current_value jsonb;
BEGIN
  SELECT config#>'{videoSrc}' INTO current_value FROM animations WHERE id='04b0d60a-8191-492a-8bf6-a1caffac0159';
  IF NOT FOUND THEN RAISE EXCEPTION 'OPENBRAIN-104 missing animations 04b0d60a-8191-492a-8bf6-a1caffac0159'; END IF;
  IF current_value IS DISTINCT FROM $json$"/publicAssets/images/the-retina/originals/glaucoma-cow.mp4"$json$::jsonb THEN
  IF current_value IS DISTINCT FROM NULL THEN
    RAISE EXCEPTION 'OPENBRAIN-104 animations 04b0d60a-8191-492a-8bf6-a1caffac0159 videoSrc drift';
  END IF;
  UPDATE animations SET config=jsonb_set(COALESCE(config,'{}'::jsonb),'{videoSrc}',$json$"/publicAssets/images/the-retina/originals/glaucoma-cow.mp4"$json$::jsonb),updated_at=now() WHERE id='04b0d60a-8191-492a-8bf6-a1caffac0159';
  END IF;
END;

DECLARE current_value jsonb;
BEGIN
  SELECT box_card#>'{image,video}' INTO current_value FROM sections WHERE id='ba809667-6a09-5748-8376-d897571dcea4';
  IF NOT FOUND THEN RAISE EXCEPTION 'OPENBRAIN-104 missing sections ba809667-6a09-5748-8376-d897571dcea4'; END IF;
  IF current_value IS DISTINCT FROM $json$"/publicAssets/images/the-retina/originals/eye-dilate-slow.mp4"$json$::jsonb THEN
  IF current_value IS DISTINCT FROM $json$"/publicAssets/images/the-retina/boxes/eye-dilate.mp4"$json$::jsonb THEN
    RAISE EXCEPTION 'OPENBRAIN-104 sections ba809667-6a09-5748-8376-d897571dcea4 video drift';
  END IF;
  UPDATE sections SET box_card=jsonb_set(COALESCE(box_card,'{}'::jsonb),'{image,video}',$json$"/publicAssets/images/the-retina/originals/eye-dilate-slow.mp4"$json$::jsonb),updated_at=now() WHERE id='ba809667-6a09-5748-8376-d897571dcea4';
  END IF;
END;

END
$repair$;
