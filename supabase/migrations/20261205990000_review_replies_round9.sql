-- Replies to round 9 review notes (Stuart 2–3 Dec, Maura 2 Dec), after #340–#349 (OPENBRAIN-78, 79).
-- Same guard as earlier reply migrations: only while still new, so a reply already given is kept.

update public.review_feedback
   set status = 'done', reply = 'The Cross-sectional anatomy paragraph again ends with the 2023 sentences about the fovea ("This is true for the entire retina except for the fovea …").', replied_at = now(), updated_at = now()
 where id = 'd1d45a28-e46a-4f9f-b534-b2e71283d7cc' and status in ('new');

update public.review_feedback
   set status = 'done', reply = 'The fovea picture now has the title "The fovea" and a legend; the 2023 chapter had none for it, so I drafted the wording from your own sentence. Please confirm it or rewrite it: "In the fovea the other retinal layers are pushed aside, so light reaches the cones without passing through them.".', replied_at = now(), updated_at = now()
 where id = 'dd04953d-d942-487e-8e48-933e0298e808' and status in ('new');

update public.review_feedback
   set status = 'done', reply = 'Checked: the fovea picture shows under that paragraph on a laptop and on a phone.', replied_at = now(), updated_at = now()
 where id = '6ecdcea4-f7c4-4b74-9887-c3c2430d7c17' and status in ('new');

update public.review_feedback
   set status = 'done', reply = 'The colour-vision box now opens with the portrait of John Dalton you linked (Wikimedia Commons, public domain), credited in its legend.', replied_at = now(), updated_at = now()
 where id = 'ff7feccc-399c-41d7-9733-650d9e1debfe' and status in ('new');

update public.review_feedback
   set status = 'done', reply = 'All six simulated-vision films now show the Swiss cow, taken from the 2023 set.', replied_at = now(), updated_at = now()
 where id = '72e97f49-ca79-478b-ba1f-2303ab62fc87' and status in ('new');

update public.review_feedback
   set status = 'done', reply = 'The 2023 acknowledgements paragraph is back above the references. One thing to check: it thanks the "Vision Health Research Network", while the funding line under the authors says "Vision Science Research Network".', replied_at = now(), updated_at = now()
 where id = '453ae8ca-7959-48a4-9dc1-304af1740dea' and status in ('new');

update public.review_feedback
   set status = 'done', reply = 'The new full-screen box, "See your fovea in action" (Box D), is in the chapter and live since 3 Dec; I checked it on the production site.', replied_at = now(), updated_at = now()
 where id = '04fb098d-80da-41e9-989c-9a350b1a035e' and status in ('new');

update public.review_feedback
   set status = 'done', reply = 'The pupil on the box''s title card now opens and closes in about 2.5 seconds a cycle; it was 0.7.', replied_at = now(), updated_at = now()
 where id = '43f42d0e-99bd-422d-b142-ba736befba2b' and status in ('new');

update public.review_feedback
   set status = 'done', reply = 'The retinitis pigmentosa film now stays to the end of its section instead of leaving after its own paragraph.', replied_at = now(), updated_at = now()
 where id = 'e4428afc-4c79-48fa-84a0-e7b5bce1966f' and status in ('new');

update public.review_feedback
   set status = 'done', reply = 'There is a quarter of a screen of space under section 9''s first paragraph, so the normal-vision film stays for about 500 to 580px of scrolling instead of 280 to 360 before Cataracts takes over.', replied_at = now(), updated_at = now()
 where id = 'b46d5653-9c83-477c-b14f-bcc9b7101e2e' and status in ('new');

update public.review_feedback
   set status = 'done', reply = 'The same quarter of a screen under section 7''s opening paragraph, so its picture stays for about 400 to 460px of scrolling instead of 180 to 240 before the eye-movements figure.', replied_at = now(), updated_at = now()
 where id = '01fe6210-e354-416d-a7b3-a505a8891319' and status in ('new');

update public.review_feedback
   set status = 'done', reply = 'Beside the Bipolar cells paragraph the cell-types figure now opens with "Bipolar cells" already chosen.', replied_at = now(), updated_at = now()
 where id = '00a2cbd9-bb11-4967-94e4-8618c0e0b8c1' and status in ('new');

update public.review_feedback
   set status = 'done', reply = 'Beside the Horizontal cells paragraph it opens with "Horizontal cells" chosen.', replied_at = now(), updated_at = now()
 where id = '738d8271-b5dd-40e2-bd99-3e4316d62829' and status in ('new');

update public.review_feedback
   set status = 'done', reply = 'The Counting photons chart now sits on the pane''s own background instead of in a white rectangle.', replied_at = now(), updated_at = now()
 where id = '3d0ae811-dd95-464c-b1c7-6c18e6a982c1' and status in ('new');

update public.review_feedback
   set status = 'done', reply = 'Fixed: where the cell-types figure hands over to Synaptic architecture, the little foot of the coloured line and the next arrow box were 32px apart; they now meet.', replied_at = now(), updated_at = now()
 where id = '86e3bdf5-0703-49dd-9d8f-30e3d3b17cbf' and status in ('new');

update public.review_feedback
   set status = 'done', reply = 'Fixed the same way at the circuits figure (83px apart before), and checked the whole chapter at four screen sizes: every foot now meets its arrow.', replied_at = now(), updated_at = now()
 where id = '7796741d-b561-4bd1-b7f3-3418e248ae18' and status in ('new');

update public.review_feedback
   set status = 'done', reply = 'The change from the dragon to the eye now has its arrow box on the midline.', replied_at = now(), updated_at = now()
 where id = 'd060c113-61e9-4e8f-a3cc-2d906d57e7be' and status in ('new');

update public.review_feedback
   set status = 'done', reply = 'Same fix: the two scroll-played section openings (the eye, the retinal cell types) had no arrow, and now do.', replied_at = now(), updated_at = now()
 where id = '2ac1ea68-1351-45e6-a382-4cd324752cc3' and status in ('new');

update public.review_feedback
   set status = 'done', reply = 'Found it: the "cross" was the foot of the previous figure''s coloured line, sitting on the divider exactly where the section number appears and showing until the number had faded in over it. The line now stops above the number, and the number comes in solid and in place, so nothing shows through.', replied_at = now(), updated_at = now()
 where id = '11b246fc-4e28-4ea1-977c-284f264a5d67' and status in ('new');

update public.review_feedback
   set status = 'done', reply = 'Each of the colour-vision box''s full-screen parts now holds still for a quarter of a screen of scrolling once it fills the view, with the track slowing in and picking up out of it.', replied_at = now(), updated_at = now()
 where id = 'da97beb9-6d81-4173-9952-ac630a32a503' and status in ('new');

update public.review_feedback
   set status = 'done', reply = 'The text in that box now starts 64px in from the left edge at 1920 (it was 0), the same gutter the other boxes have.', replied_at = now(), updated_at = now()
 where id = '10428272-f1e9-4c37-a0d1-c4dca2d87fad' and status in ('new');

update public.review_feedback
   set status = 'done', reply = 'The Signal Monitor was soft because the book draws RetINaBox at 95% on a 1920 × 947 screen and its canvas had no pixels to spare; a shrunk widget now draws its canvases at twice the size, so the labels are sharp.', replied_at = now(), updated_at = now()
 where id = 'd7cfbe85-f492-46c5-8f4e-c55688bc8739' and status in ('new');

update public.review_feedback
   set status = 'done', reply = '"Open in new tab" and "View on GitHub" now open in a new tab, and the two tabs say at once that the PDF opens there, because the book cannot show a PDF inside a widget.', replied_at = now(), updated_at = now()
 where id = '490970d4-cf0a-48e7-8896-67dbebf50a9d' and status in ('new');

update public.review_feedback
   set status = 'done', reply = 'The live map was already right, 23 and 25 mirror exactly; your browser was still holding the 1 Dec file for a day, so the map is now asked for by its version and a changed one always arrives.', replied_at = now(), updated_at = now()
 where id = 'd1de73dc-f6c6-4421-9d58-d6a062a26ca3' and status in ('new');

update public.review_feedback
   set status = 'done', reply = 'The live map was already right, 23 and 25 mirror exactly; your browser was still holding the 1 Dec file for a day, so the map is now asked for by its version and a changed one always arrives.', replied_at = now(), updated_at = now()
 where id = '1aa165a7-465d-4476-8da7-fd27dbca0ff4' and status in ('new');

update public.review_feedback
   set status = 'done', reply = 'The live map was already right, 23 and 25 mirror exactly; your browser was still holding the 1 Dec file for a day, so the map is now asked for by its version and a changed one always arrives.', replied_at = now(), updated_at = now()
 where id = 'b8f417f8-b9d6-4aba-8443-cfb38a7c8c05' and status in ('new');

update public.review_feedback
   set status = 'done', reply = 'The live map was already right, 23 and 25 mirror exactly; your browser was still holding the 1 Dec file for a day, so the map is now asked for by its version and a changed one always arrives.', replied_at = now(), updated_at = now()
 where id = 'e39627df-a709-40bc-86b2-e6652b816957' and status in ('new');

update public.review_feedback
   set status = 'done', reply = 'The Loewi figure''s play buttons are white circles again with the triangle centred on the disc as on the chapter''s other play buttons.', replied_at = now(), updated_at = now()
 where id = '6040783d-91da-4066-9484-a9514e0a6790' and status in ('new');

update public.review_feedback
   set status = 'done', reply = 'The play mark on a video''s poster and on its thumbnail is now in the top left corner.', replied_at = now(), updated_at = now()
 where id = 'cea2648a-17f7-467c-9e7f-6ab90ce192c0' and status in ('new');

update public.review_feedback
   set status = 'done', reply = 'On the chapter cover the logo now shrinks into the top bar gradually between 80px and 320px of scrolling, following the scroll both ways, where it used to flip at 56px; with reduced motion it stays still and swaps once at 320px.', replied_at = now(), updated_at = now()
 where id = '89824590-dcbc-4f23-8345-4341da0220cc' and status in ('new');
