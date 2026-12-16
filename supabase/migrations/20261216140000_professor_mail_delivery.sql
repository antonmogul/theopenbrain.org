-- Professor decision emails (OPENBRAIN-76). decide_professor queues one row in
-- professor_mail per decision; the professor-mail Edge Function sends them.
-- A row is claimed before it is sent (claimed_at), so two runs never take the
-- same row; a run that dies leaves its claim, which lapses after 10 minutes.
-- After 5 attempts a row stays unsent with its last error for a creator to see.
-- The function is asked to run on every new decision (pg_net, below) and by the
-- creators' Professors panel when it opens, which also retries failures.
begin;

alter table public.professor_mail
  add column claimed_at timestamptz,
  add column attempts integer not null default 0,
  add column last_error text,
  add column queued_at timestamptz not null default now();

create function public.claim_professor_mail(batch integer default 20)
returns table(invite_id uuid, recipient text, decision text, full_name text)
language sql security definer set search_path = '' as $$
  update public.professor_mail m
     set claimed_at = now(), attempts = m.attempts + 1
    from (
      select q.invite_id from public.professor_mail q
       where q.sent_at is null and q.attempts < 5
         and (q.claimed_at is null or q.claimed_at < now() - interval '10 minutes')
       order by q.queued_at
       limit least(greatest(batch, 1), 50)
       for update skip locked
    ) next
   where m.invite_id = next.invite_id
  returning m.invite_id, m.recipient, m.decision,
    (select p.full_name from public.professor_requests r
       join public.profiles p on p.id = r.user_id
      where r.invite_id = m.invite_id)
$$;

create function public.finish_professor_mail(invitation uuid, failure text default null)
returns void language sql security definer set search_path = '' as $$
  update public.professor_mail
     set sent_at = case when failure is null then now() end,
         claimed_at = case when failure is null then claimed_at end,
         last_error = left(failure, 500)
   where invite_id = invitation and sent_at is null
$$;

revoke all on function public.claim_professor_mail(integer),
  public.finish_professor_mail(uuid, text) from public, anon, authenticated;
grant execute on function public.claim_professor_mail(integer),
  public.finish_professor_mail(uuid, text) to service_role;

-- Ask the Edge Function to send as soon as a decision is queued. pg_net is
-- asynchronous, so the decision commits without waiting for the mail, and a
-- failure here never undoes a decision. Where pg_net is absent (tests) this
-- does nothing.
do $$ begin
  create extension if not exists pg_net with schema extensions;
exception when others then
  raise notice 'pg_net unavailable: professor mail waits for the panel to send it';
end $$;

create function public.send_professor_mail() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if to_regproc('net.http_post') is not null then
    execute $q$select net.http_post(
      url := 'https://ocenwbkdzmxhsvwlornp.supabase.co/functions/v1/professor-mail',
      body := '{}'::jsonb,
      headers := '{"Content-Type":"application/json"}'::jsonb,
      timeout_milliseconds := 10000)$q$;
  end if;
  return null;
exception when others then
  raise warning 'professor mail request failed: %', sqlerrm;
  return null;
end $$;
create trigger send_professor_mail after insert on public.professor_mail
  for each statement execute function public.send_professor_mail();

commit;
