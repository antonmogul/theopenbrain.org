-- OPENBRAIN-209: retina-photoreceptors; guard the reviewed upload, preserve metadata.
DO $migration$
DECLARE
  current_html text;
  patched text;
BEGIN
  SELECT html INTO current_html FROM widget_uploads WHERE slug = 'retina-photoreceptors' FOR UPDATE;
  IF md5(current_html) = '5e386a53bf4dbb64f00e6eb189efb77f' THEN RETURN; END IF;
  IF current_html IS NULL OR md5(current_html) <> '351f11573e858c2393d8c660c7ab41fd' THEN
    RAISE EXCEPTION 'retina-photoreceptors changed since reviewed';
  END IF;
  patched := replace(current_html, '</head>', $phone$
<!-- Open Brain book (OPENBRAIN-209): phone controls and artwork space; desktop unchanged. -->
<style>
@media (max-width: 470px) and (max-device-width: 767px) {
  html.tob-picker-single .tob-picks { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); width: 100%; gap: 4px; padding: 2px 10px 6px; }
  html.tob-picker-single .tob-picks::before { grid-column: 1 / -1; padding: 0; }
  html.tob-picker-single .tob-picks button { min-height: 36px; padding: 3px 5px; font-size: 11px; line-height: 14px; letter-spacing: 0; }
  html.tob-picker-single .tob-picks button span { white-space: normal; }
  html.tob-picker-single .tob-canvas { padding: 0 4px 4px; }
}
</style>
<!-- End OPENBRAIN-209 -->
$phone$ || '</head>');
  IF md5(patched) <> '5e386a53bf4dbb64f00e6eb189efb77f' THEN RAISE EXCEPTION 'Phone patch mismatch'; END IF;
  UPDATE widget_uploads SET html = patched, updated_at = now() WHERE slug = 'retina-photoreceptors';
END $migration$;
