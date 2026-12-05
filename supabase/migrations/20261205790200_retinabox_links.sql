-- OPENBRAIN-79: RetINaBox's document tabs and links in the book.
-- The book's frame cannot show a PDF on the page (the widget's content security
-- policy allows no frames) and opens nothing itself (its sandbox has no
-- allow-popups), so the Lesson plans and Teaching slides tabs sat on "Loading"
-- and their two buttons did nothing. The host now opens a pressed https link in
-- a new tab (the bridge's `open` message, OB.open). This block makes the two
-- tabs say at once that the PDF opens in a new tab, and takes the link off the
-- header logo, which names the book the reader is already in.
--
-- The block acts only where the host has OB.open, so it is safe to push before
-- or after the deploy; the buttons work once both are live.
--
-- The guarded append leaves exactly src/widgets/uploads/retina-retinabox.html.
-- Its byte equality is checked by retinaBoxLinks.sql.test.js.
do $upload$
begin
  if exists (select 1 from public.widget_uploads where slug = 'retina-retinabox'
    and md5(html) not in ('e2767dd6a3d55b78baab37012ad2412d', '26ed7fbfe59f4032a75ce1967b204100')) then
    raise exception 'OPENBRAIN-79: retina-retinabox changed since reviewed; reconcile author HTML before retry';
  end if;
  update public.widget_uploads set html = replace(html, '</head>', $ob79links$<!-- Open Brain book (OPENBRAIN-79): the book's frame shows no PDF on the page, so the two document tabs say so at once and their buttons open through the book (OB.open); the header logo is not a link inside the book it names. -->
<style>
html[data-ob-links] .rb-frame { height: auto; min-height: 0; }
html[data-ob-links] .rb-frame .note { position: static; padding: 2.5rem 1.5rem; font-size: .85rem; color: var(--black); }
html[data-ob-links] .rb-ob { cursor: default; }
</style>
<script>
if (window.OB && typeof window.OB.open === "function") document.addEventListener("DOMContentLoaded", function () {
  document.documentElement.setAttribute("data-ob-links", "");
  [["lp-frame", "lesson plans"], ["sl-frame", "teaching slides"]].forEach(function (d) {
    var box = document.getElementById(d[0]), note = box && box.querySelector(".note");
    if (!note) return;
    box.dataset.mounted = "1";
    note.textContent = "The " + d[1] + " are a PDF, which this page cannot show inside the book. \u201cOpen in new tab\u201d opens it beside the book.";
  });
  var logo = document.querySelector("a.rb-ob");
  if (logo) logo.removeAttribute("href");
});
</script>
</head>$ob79links$), updated_at = now()
  where slug = 'retina-retinabox' and md5(html) = 'e2767dd6a3d55b78baab37012ad2412d';
end $upload$;
