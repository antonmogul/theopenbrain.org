-- Policy version 2026-12-22: the 2026-12-16 terms and privacy text plus Resend
-- named as a processor (professor decision emails). Also turns the sign-up age
-- gate on at 14. Existing accounts are untouched: nothing here writes to
-- consents or profiles, and the gate is only read at sign-up.
alter table public.signup_settings alter column policy_version set default '2026-12-22';
update public.signup_settings set policy_version = '2026-12-22', min_signup_age = 14;
