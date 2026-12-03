-- OPENBRAIN-57: deploy BreakSection upload support and image before applying.
-- Insert only; preserve existing uploads and author-owned sections on replay.
DO $box$ DECLARE chapter uuid; BEGIN
SELECT id INTO chapter FROM modules WHERE slug='the-retina';
IF chapter IS NULL THEN RETURN; END IF;
INSERT INTO widget_uploads(slug,title,html,ramp,status)
SELECT 'retina-extinction-grid','See your fovea in action',$widget$<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Extinction grid: see your central vision in action</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:wght@400;600&display=swap" rel="stylesheet">
<style>
  /* The Open Brain widget kit (design.md): the book sets the --ob-* tokens; the fallbacks make the file work on its own. */
  :root {
    --accent: var(--ob-accent, #39d8ba);
    --on-accent: var(--ob-on-accent, #1c1c1c);
    --plate: var(--ob-plate, #1c1c1c);
    --on: var(--ob-on-plate, #ffffff);
    --mute: var(--ob-on-plate-mute, rgba(255,255,255,.62));
    --line: var(--ob-line-plate, rgba(255,255,255,.18));
    --sans: var(--ob-font-sans, "IBM Plex Sans", system-ui, sans-serif);
    --mono: var(--ob-font-mono, "IBM Plex Mono", ui-monospace, monospace);
    --radius: var(--ob-radius, 0);
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; height: 100%; background: #000; overflow: hidden; }
  body { font-family: var(--sans); color: var(--on);
         -webkit-user-select: none; user-select: none; touch-action: manipulation; }
  canvas { position: fixed; inset: 0; width: 100vw; height: 100vh; height: 100dvh; display: block; }

  #panel { position: fixed; left: 50%; bottom: 16px; transform: translateX(-50%);
           width: min(calc(100vw - 24px), 560px); padding: 12px 16px 16px;
           background: var(--plate); border: 1px solid var(--line); border-radius: var(--radius);
           transition: opacity .3s ease-out; }
  #panel.hidden { opacity: 0; pointer-events: none; }
  .field { display: grid; grid-template-columns: 6.5em 1fr 3.6em; align-items: center; gap: 12px; }
  .field label { font: 500 12px/1.3 var(--mono); letter-spacing: .08em; text-transform: uppercase; color: var(--mute); }
  .field output { font: 500 13px/1.3 var(--mono); font-variant-numeric: tabular-nums; text-align: right; color: var(--on); }
  input[type=range] { width: 100%; min-width: 0; min-height: 44px; margin: 0; accent-color: var(--accent); }
  .btns { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
  button { min-height: 44px; padding: 8px 14px; border: 1px solid var(--line); border-radius: var(--radius);
           background: transparent; color: var(--on); cursor: pointer;
           font: 500 12px/1.2 var(--mono); letter-spacing: .07em; text-transform: uppercase; white-space: nowrap; }
  button:hover { border-color: var(--on); }
  button[aria-pressed="true"] { background: var(--on); color: var(--plate); border-color: var(--on); }
  button:focus-visible, input:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  #show { position: fixed; right: 12px; bottom: 16px; background: var(--plate); }
  #show.hidden { display: none; }
  @media (max-width: 420px) { .btns button { flex: 1 1 calc(50% - 4px); padding: 8px 6px; } }
</style>
<!-- Open Brain book (OPENBRAIN-57): honor reduced motion for the controls panel. -->
<style>
@media (prefers-reduced-motion: reduce) { #panel { transition: none; } }
</style>
</head>
<body>
<canvas id="c" role="img" aria-label="Diagonal grid of grey lines with a small dot at every intersection. Dots away from where you look seem to vanish."></canvas>

<div id="panel">
  <div class="field"><label for="scale">Grid size</label>
    <input id="scale" type="range" min="0.6" max="1.8" step="0.05" value="1"><output id="scaleOut" for="scale"></output></div>
  <div class="field"><label for="dot">Dot size</label>
    <input id="dot" type="range" min="0.7" max="2.2" step="0.05" value="1.35"><output id="dotOut" for="dot"></output></div>
  <div class="btns">
    <button id="lines" aria-pressed="false">Hide lines</button>
    <button id="invert" aria-pressed="false">Invert contrast</button>
    <button id="reset">Reset</button>
    <button id="hide">Hide controls</button>
  </div>
</div>
<button id="show" class="hidden" aria-label="Show controls">Controls</button>

<script>
(function () {
  var cv = document.getElementById('c'), ctx = cv.getContext('2d');
  var $ = function (id) { return document.getElementById(id); };
  var scaleEl = $('scale'), dotEl = $('dot'), linesBtn = $('lines');
  var linesHidden = false, inverted = false;

  // Stimulus geometry in degrees of visual angle.
  var PITCH_DEG = 1.45;   // distance between neighbouring parallel lines
  var LINE_DEG  = 0.17;   // line width
  var RING_FRAC = 0.22;   // dark outline, as a fraction of the dot radius

  // CSS pixels per degree at a normal viewing distance.
  // Desktop/laptop: 96 CSS px per inch at ~60 cm  -> ~40 px/deg.
  // Phone: ~160 CSS px per inch at ~32 cm         -> ~35 px/deg.
  // Tablet: ~132 CSS px per inch at ~40 cm        -> ~36 px/deg.
  function pxPerDeg() {
    var coarse = window.matchMedia && matchMedia('(pointer: coarse)').matches;
    var small = Math.min(window.innerWidth, window.innerHeight) < 600;
    if (coarse && small) return 35;
    if (coarse) return 36;
    return 40;
  }

  function draw() {
    var dpr = Math.max(1, window.devicePixelRatio || 1);
    var w = window.innerWidth, h = window.innerHeight;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var BG = inverted ? '#fff' : '#000', FG = inverted ? '#000' : '#fff';
    ctx.fillStyle = BG; ctx.fillRect(0, 0, w, h);
    document.body.style.background = BG;

    var ppd = pxPerDeg() * parseFloat(scaleEl.value);
    var p = PITCH_DEG * ppd;                       // perpendicular spacing, px
    var lw = Math.max(1.5, LINE_DEG * ppd);        // line width, px
    var r = Math.max(1.2, lw * parseFloat(dotEl.value) / 2);  // dot radius, px
    var cx = w / 2, cy = h / 2, s = Math.SQRT1_2;
    var reach = Math.ceil((w + h) / (2 * p * Math.SQRT2) * 2) + 2;
    var L = w + h;                                 // half-length of each line

    if (!linesHidden) {
      ctx.strokeStyle = '#7f7f7f'; ctx.lineWidth = lw; ctx.lineCap = 'butt';
      ctx.beginPath();
      for (var n = -reach; n <= reach; n++) {
        var ox = cx + n * p * s, oy = cy + n * p * s;   // offset along (1,1)/sqrt2
        ctx.moveTo(ox - L * s, oy + L * s); ctx.lineTo(ox + L * s, oy - L * s);
        var qx = cx + n * p * s, qy = cy - n * p * s;   // offset along (1,-1)/sqrt2
        ctx.moveTo(qx - L * s, qy - L * s); ctx.lineTo(qx + L * s, qy + L * s);
      }
      ctx.stroke();
    }

    // A dot at every intersection: (n + m, n - m) * p / sqrt2 from the centre.
    var ring = r * (1 + RING_FRAC);
    for (var a = -reach; a <= reach; a++) {
      for (var b = -reach; b <= reach; b++) {
        var x = cx + (a + b) * p * s, y = cy + (a - b) * p * s;
        if (x < -ring || x > w + ring || y < -ring || y > h + ring) continue;
        ctx.fillStyle = BG; ctx.beginPath(); ctx.arc(x, y, ring, 0, 6.2832); ctx.fill();
        ctx.fillStyle = FG; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fill();
      }
    }
    $('scaleOut').textContent = Math.round(parseFloat(scaleEl.value) * 100) + '%';
    $('dotOut').textContent = parseFloat(dotEl.value).toFixed(2) + '×';
  }

  scaleEl.addEventListener('input', draw);
  dotEl.addEventListener('input', draw);
  window.addEventListener('resize', draw);
  if (window.matchMedia) {
    try { matchMedia('(resolution: 1dppx)').addEventListener('change', draw); } catch (e) {}
  }

  linesBtn.addEventListener('click', function () {
    linesHidden = !linesHidden;
    linesBtn.setAttribute('aria-pressed', String(linesHidden));
    draw();
  });
  $('invert').addEventListener('click', function () {
    inverted = !inverted;
    $('invert').setAttribute('aria-pressed', String(inverted));
    draw();
  });
  $('reset').addEventListener('click', function () {
    scaleEl.value = 1; dotEl.value = 1.35; draw();
  });
  function setPanel(visible) {
    $('panel').classList.toggle('hidden', !visible);
    $('show').classList.toggle('hidden', visible);
  }
  $('hide').addEventListener('click', function () { setPanel(false); });
  $('show').addEventListener('click', function () { setPanel(true); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' || e.key === 'h') setPanel($('panel').classList.contains('hidden'));
    if (e.key === 'l') linesBtn.click();
    if (e.key === 'i') $('invert').click();
  });

  draw();
})();
</script>
</body>
</html>
$widget$,'perc','published'
WHERE NOT EXISTS (SELECT 1 FROM widget_uploads WHERE slug='retina-extinction-grid');
IF NOT EXISTS (SELECT 1 FROM sections WHERE module_id=chapter AND slug='box-fovea') THEN
IF NOT EXISTS (SELECT 1 FROM paragraphs WHERE id='c8b845f1-30b8-45b8-8dce-dd8ec14d1ab7' AND section_id='af170006-e4c6-441a-af6b-37cb9200f4da' AND content->'blocks' @> '[{"type":"image","figureNumber":6}]'::jsonb) THEN
RAISE EXCEPTION 'OPENBRAIN-57 Figure 6 anchor changed'; END IF;
INSERT INTO sections(id,module_id,slug,title,parent_section_id,anchor_paragraph_id,order_index,rail,box_treatment,box_card)
VALUES('00570000-0000-4000-8000-000000000001',chapter,'box-fovea','See your fovea in action','af170006-e4c6-441a-af6b-37cb9200f4da','c8b845f1-30b8-45b8-8dce-dd8ec14d1ab7',107,true,'dark','{"enabled": true, "image": {"src": "/publicAssets/images/the-retina/boxes/extinction-grid.webp", "alt": "Extinction grid with a dot at every intersection"}, "quote": ""}'::jsonb);
INSERT INTO paragraphs(id,section_id,order_index,content) VALUES('00570000-0000-4000-8000-000000000002','00570000-0000-4000-8000-000000000001',0,'{"blocks": [{"type": "break_section", "title": "See your fovea in action", "explanationParagraphs": ["There is a dot at every intersection of this grid, but you can only see the ones near where you are looking. Move your eyes and the visible dots move with them.", "Fine detail is available only in a small window around the point of gaze. This central vision is served by the fovea, the central 5\u00b0 or so of the retina, within the larger macula (about 18\u00b0), and by the large share of visual cortex devoted to central vision. Elsewhere, the dots are too small to resolve against the lines, and your brain fills in an unbroken grid.", "Adjust the grid size to suit your screen and viewing distance. Change the dot size to see how the region in which dots are visible grows and shrinks. You can also invert the contrast, or hide the lines to confirm that the dots are there all along.", "Adapted from the extinction illusion of Ninio and Stevens (2000), <em>Perception</em> 29, 1209\u20131217."], "widgetId": "upload:retina-extinction-grid", "railPart": true}]}'::jsonb);
END IF;
END $box$;
