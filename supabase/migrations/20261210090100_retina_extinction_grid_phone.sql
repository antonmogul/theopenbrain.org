-- OPENBRAIN-209: retina-extinction-grid; guard the reviewed upload, preserve metadata.
DO $migration$
DECLARE
  current_html text;
  patched text;
BEGIN
  SELECT html INTO current_html FROM widget_uploads WHERE slug = 'retina-extinction-grid' FOR UPDATE;
  IF md5(current_html) = '162fb493db01afc4ac275213096c3fb2' THEN RETURN; END IF;
  IF current_html IS NULL OR md5(current_html) <> '33fef25f3967b8bfbca674676f268ac7' THEN
    RAISE EXCEPTION 'retina-extinction-grid changed since reviewed';
  END IF;
  patched := replace(current_html, '</head>', $phone$
<!-- Open Brain book (OPENBRAIN-209): phone controls and artwork space; desktop unchanged. -->
<script>
document.addEventListener('DOMContentLoaded', function () {
  if (!matchMedia('(max-width: 470px) and (max-device-width: 767px)').matches) return;
  function defaults() {
    document.getElementById('scale').value = '0.8';
    document.getElementById('dot').value = '1.10';
    document.getElementById('scale').dispatchEvent(new Event('input'));
  }
  defaults();
  document.getElementById('reset').addEventListener('click', defaults);
});
</script>
<!-- End OPENBRAIN-209 -->
$phone$ || '</head>');
  IF md5(patched) <> '162fb493db01afc4ac275213096c3fb2' THEN RAISE EXCEPTION 'Phone patch mismatch'; END IF;
  UPDATE widget_uploads SET html = patched, updated_at = now() WHERE slug = 'retina-extinction-grid';
END $migration$;
