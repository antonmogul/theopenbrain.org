-- Replies to round 10 review notes (Stuart 7–8 Dec, Maura 8 Dec), after #351–#358 (OPENBRAIN-81, 82, 83).
-- Same guard as earlier reply migrations: only while still new, so a reply already given is kept.

update public.review_feedback
   set status = 'done', reply = 'RetINaBox now fills the full width of its box on your MacBook (1470 × 642 where it was 1060 × 622), scrolling over it no longer slides it up inside its own frame, and the page holds it in place for about half as long again before the box moves on.', replied_at = now(), updated_at = now()
 where id = '1d0f2a41-62d1-48e1-b55b-edf7f003cfb1' and status in ('new');

update public.review_feedback
   set status = 'done', reply = 'The fovea picture is now Fig 5 and every later figure has moved up; Direction selectivity had also lost its number and is now Fig 20, so the chapter runs from Fig 1 to Fig 36 with none unnumbered.', replied_at = now(), updated_at = now()
 where id = '276706c2-bba2-4252-b455-3449c557d675' and status in ('new');

update public.review_feedback
   set status = 'done', reply = '"FIG 01" now takes the chapter''s colour everywhere a figure is labelled, in a shade of it that stays readable on each background, and the caption and "Legend" keep the colours they had.', replied_at = now(), updated_at = now()
 where id = '03d8b254-9ccf-41ed-8675-b61fc307ab19' and status in ('new');

update public.review_feedback
   set status = 'done', reply = '"FIG 01", the caption and "Legend" are now the same text size everywhere the row appears, including breakout boxes and the full-screen view.', replied_at = now(), updated_at = now()
 where id = 'f1863915-f058-4fac-8a06-be2a9ed733e1' and status in ('new');

update public.review_feedback
   set status = 'done', reply = 'The full-screen icon beside "FIG 01" is gone for still images and galleries, in breakout boxes and in the text too: click or tap the picture to open it full screen; videos, animations and interactive figures keep their icon because a click there already does something.', replied_at = now(), updated_at = now()
 where id = '5f7ff1be-039c-4196-bed8-26c6770657e2' and status in ('new');
