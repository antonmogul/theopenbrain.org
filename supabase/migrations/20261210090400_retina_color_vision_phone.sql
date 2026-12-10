-- OPENBRAIN-209: retina-color-vision; guard the reviewed upload, preserve metadata.
DO $migration$
DECLARE
  current_html text;
  patched text;
BEGIN
  SELECT html INTO current_html FROM widget_uploads WHERE slug = 'retina-color-vision' FOR UPDATE;
  IF md5(current_html) = '07574831b223fb830d5d171e30fa4b13' THEN RETURN; END IF;
  IF current_html IS NULL OR md5(current_html) <> '55d59f9f29b5e1e4aaa67197a503d456' THEN
    RAISE EXCEPTION 'retina-color-vision changed since reviewed';
  END IF;
  patched := replace(current_html, '</head>', $phone$
<!-- Open Brain book (OPENBRAIN-209): phone controls and artwork space; desktop unchanged. -->
<style>
@media (max-width: 470px) and (max-device-width: 767px) {
  html, body { overscroll-behavior-x: none; }
  input[type=range] { touch-action: none; height: 32px; }
  .ob-color { padding: 8px 10px 12px; --gap: 10px; }
  .ob-sec { padding-top: 8px; margin-top: 8px; }
  .ob-h2 { font-size: 18px; }
  .ob-lede { font-size: 13px; line-height: 1.4; margin-bottom: 8px; }
  .ob-panel { padding: 9px; }
  .ob-wl, .ob-mix { gap: 8px; }
  #waveCv { max-height: 70px; object-fit: contain; }
  #coneCv { max-height: 82px; object-fit: contain; }
  #mixCv { max-height: 100px; object-fit: contain; }
  .ob-swatch { height: 34px; }
  .ob-mixout { height: 36px; margin-bottom: 6px; }
  .ob-chip { height: 34px; }
  .ob-ctl { margin-bottom: 5px; }
  .ob-lab { margin-bottom: 3px; }
  .ob-note { font-size: 12px; line-height: 1.4; margin-top: 6px; }
  .ob-cmp { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 8px; }
  .ob-fig { margin: 0; min-width: 0; }
  .ob-fig figcaption { font-size: 9px; letter-spacing: 0; }
  .ob-toolbar { gap: 8px; margin-bottom: 8px; }
  .ob-toolgrp { min-width: 0; flex-basis: 100%; }
  .ob-btnrow { gap: 4px; }
  .ob-btn { padding: 6px; letter-spacing: 0; min-height: 32px; }
  .ob-toolbar { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
  .ob-toolbar .ob-btnrow { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .ob-toolbar .ob-btn { font-size: 10px; padding: 3px; }
  .ob-toolbar .ob-toolgrp:last-child { grid-column: 1 / -1; }
  .ob-cmp canvas { max-height: 140px; object-fit: contain; }
}
</style>
<!-- End OPENBRAIN-209 -->
$phone$ || '</head>');
  IF md5(patched) <> '07574831b223fb830d5d171e30fa4b13' THEN RAISE EXCEPTION 'Phone patch mismatch'; END IF;
  UPDATE widget_uploads SET html = patched, updated_at = now() WHERE slug = 'retina-color-vision';
END $migration$;
