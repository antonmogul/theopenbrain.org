-- OPENBRAIN-79: RetinaBox in the book (Stuart, 2 Dec).
-- "In the lessons plans and teaching slides tabs, the pdfs don't seem to load,
-- and the 'open in new tab' button doesn't seem to work, nor the 'view on
-- github' button": in the book the PDF viewer is a card whose link opens the
-- PDF in a new tab (the book's sandboxed frame may not frame it). The links
-- need the host change in the same PR (WidgetFrame's sandbox allows new
-- tabs); before that deploy they do nothing, as the tab's buttons do today.
-- "Text resolution seems oddly low in this signal monitor section": inside
-- the book the frame reports at least 2x, so the canvases are drawn at 2x and
-- stay sharp when the book shrinks the frame to fit its box.
-- One marked "Open Brain book" block before </head>; only uploaded HTML
-- changes; publication state and author metadata are kept. The expected hash
-- is the published file; an author edit aborts. Safe before or after deploy.
do $ob79_retinabox_docs$
declare current_html text; block text := $ob79_retinabox$<!-- Open Brain book (OPENBRAIN-79): in the book the lesson plans and slides open in a new tab (the book's frame may not hold another frame, and browsers will not show a PDF inside a sandboxed one, so the viewer is a card with the link); and the canvases are drawn at least 2x, because the book shrinks the frame to fit its box and a 1x Signal Monitor came out soft. -->
<style>
html[data-ob-docs] .rb-frame { height: auto; min-height: 0; }
html[data-ob-docs] .rb-frame .note { position: static; display: block; padding: 2rem 1.5rem; pointer-events: auto; font-size: .85rem; line-height: 1.5; color: var(--black); }
html[data-ob-docs] .rb-frame .note a { display: inline-block; margin-top: .8rem; padding: .5rem 1rem; border-radius: 5px; background: var(--blue); color: #fff; font-size: .85rem; text-decoration: none; }
html[data-ob-docs] .rb-frame .note a:focus-visible { outline: 2px solid var(--black); outline-offset: 2px; }
html[data-ob-docs] .rb-dochint { display: none; }
</style>
<script>
if (window.OB) (function () {
  var d = Object.getOwnPropertyDescriptor(window, "devicePixelRatio") || Object.getOwnPropertyDescriptor(Window.prototype, "devicePixelRatio");
  if (!d || !d.get) return;
  try { Object.defineProperty(window, "devicePixelRatio", { configurable: true, get: function () { return Math.max(2, d.get.call(window) || 1); } }); } catch (e) {}
})();
if (window.OB) document.addEventListener("DOMContentLoaded", function () {
  document.documentElement.setAttribute("data-ob-docs", "");
  [["lp-frame", "lp-new", "lesson plans"], ["sl-frame", "sl-new", "teaching slides"]].forEach(function (d) {
    var box = document.getElementById(d[0]), src = document.getElementById(d[1]);
    if (!box || !src) return;
    box.dataset.mounted = "1"; // the widget's viewer never frames the PDF here
    box.innerHTML = '<p class="note">The ' + d[2] + ' are a PDF. It opens in a new tab, where you can keep it beside the GUI.<br><a target="_blank" rel="noopener">Open the ' + d[2] + ' (PDF)</a></p>';
    var a = box.querySelector("a");
    var follow = function () { if (src.href) a.href = src.href; };
    follow();
    new MutationObserver(follow).observe(src, { attributes: true, attributeFilter: ["href"] });
  });
});
</script>
$ob79_retinabox$;
begin
  select html into current_html from public.widget_uploads
    where slug = 'retina-retinabox' for update;
  if not found then
    raise exception 'retina-retinabox: upload missing';
  end if;
  if md5(current_html) = '38279d2ffabace7b101fb974bf2f1107' then return; end if;
  if md5(current_html) <> 'e2767dd6a3d55b78baab37012ad2412d' then
    raise exception 'retina-retinabox changed since review; not applying OPENBRAIN-79';
  end if;
  update public.widget_uploads
     set html = replace(current_html, '</head>', block || '</head>'),
         updated_at = now()
   where slug = 'retina-retinabox';
  if (select md5(html) from public.widget_uploads where slug = 'retina-retinabox') <> '38279d2ffabace7b101fb974bf2f1107' then
    raise exception 'retina-retinabox: result differs from the reviewed file';
  end if;
end
$ob79_retinabox_docs$;
