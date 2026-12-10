-- OPENBRAIN-209: retina-visual-cycle; guard the reviewed upload, preserve metadata.
DO $migration$
DECLARE
  current_html text;
  patched text;
BEGIN
  SELECT html INTO current_html FROM widget_uploads WHERE slug = 'retina-visual-cycle' FOR UPDATE;
  IF md5(current_html) = 'c9a2b33ecb8e07d101c376abd3870ff7' THEN RETURN; END IF;
  IF current_html IS NULL OR md5(current_html) <> '91fae5fe0064c3a77ab5f5f9a4ef4978' THEN
    RAISE EXCEPTION 'retina-visual-cycle changed since reviewed';
  END IF;
  patched := replace(current_html, '</head>', $phone$
<!-- Open Brain book (OPENBRAIN-209): phone controls and artwork space; desktop unchanged. -->
<style>
@media (max-width: 470px) and (max-device-width: 767px) {
  .tob-legend ul { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 5px; }
  .tob-legend li:nth-child(5) { order: 1; grid-column: 1 / -1; }
  .tob-legend { padding: 6px 10px 8px; }
  .tob-legend .tob-chip { padding: 5px 6px; gap: 5px; min-height: 34px; font-size: 11px; }
  .tob-legend .tob-chip svg { width: 18px; height: 18px; }
  .tob-canvas { padding-block: 4px; }
}
</style>
<!-- End OPENBRAIN-209 -->
$phone$ || '</head>');
  IF md5(patched) <> 'c9a2b33ecb8e07d101c376abd3870ff7' THEN RAISE EXCEPTION 'Phone patch mismatch'; END IF;
  UPDATE widget_uploads SET html = patched, updated_at = now() WHERE slug = 'retina-visual-cycle';
END $migration$;
