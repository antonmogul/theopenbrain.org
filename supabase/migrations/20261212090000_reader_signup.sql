-- Policy version 2026-12-16: the Terms of Use (/terms) and Privacy Policy (/privacy) of that date.
create table public.signup_settings (
  singleton boolean primary key default true check (singleton),
  min_signup_age int check (min_signup_age between 1 and 120),
  policy_version text not null default '2026-12-16'
);
insert into public.signup_settings default values;

create table public.profile_details (
  user_id uuid primary key references auth.users on delete cascade,
  studies jsonb check (jsonb_typeof(studies) = 'object' and length(studies::text) <= 4096),
  institution_key text generated always as (lower(btrim(studies->>'institution', E' \t\r\n'))) stored,
  contact_done boolean not null default false,
  dismissed boolean not null default false
);
create table public.consents (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade,
  kind text not null,
  granted boolean not null,
  policy_version text not null,
  recorded_at timestamptz not null default clock_timestamp(),
  age_threshold int
);
create index on public.consents(user_id,kind,id desc);

alter table public.signup_settings enable row level security;
alter table public.profile_details enable row level security;
alter table public.consents enable row level security;
revoke all on public.signup_settings, public.profile_details, public.consents from public, anon, authenticated;
grant select on public.signup_settings to anon, authenticated;
grant update(min_signup_age) on public.signup_settings to authenticated;
grant select on public.profile_details, public.consents to authenticated;
create policy read_rules on public.signup_settings for select using (true);
create policy creator_age on public.signup_settings for update to authenticated
  using (public.is_creator()) with check (public.is_creator());
create policy own_details on public.profile_details for select to authenticated using (user_id = auth.uid());
create policy own_history on public.consents for select to authenticated using (user_id = auth.uid());

-- Runs in the same transaction as handle_new_user (which still assigns student).
create function public.record_signup() returns trigger language plpgsql security definer
set search_path = '' as $$
declare
  m jsonb := new.raw_user_meta_data;
  rules public.signup_settings;
begin
  select * into strict rules from public.signup_settings for share;
  if coalesce(btrim(m->>'full_name', E' \t\r\n'),'') = ''
    or m->>'policy_version' is distinct from rules.policy_version
    or m->'terms' is distinct from 'true'::jsonb
    or m->'privacy' is distinct from 'true'::jsonb
    or (rules.min_signup_age is not null and m->'age' is distinct from to_jsonb(rules.min_signup_age))
  then raise exception 'Check the account requirements and try again'; end if;

  insert into public.profile_details(user_id) values(new.id);
  insert into public.consents(user_id,kind,granted,policy_version,age_threshold)
    select new.id,k,true,rules.policy_version,case when k='age' then rules.min_signup_age end
    from unnest(array['terms','privacy','age']) k
    where k <> 'age' or rules.min_signup_age is not null;
  return new;
end $$;
create trigger record_signup after insert on auth.users
for each row execute function public.record_signup();

-- Existing readers can also edit preferences. Serialize concurrent saves per reader.
create function public.save_reader(step text, answers jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := auth.uid();
  version text;
begin
  if reader is null then raise exception 'Sign in first'; end if;
  insert into public.profile_details(user_id) values(reader) on conflict do nothing;
  perform 1 from public.profile_details where user_id=reader for update;
  case step
    when 'dismiss' then update public.profile_details set dismissed=true where user_id=reader;
    when 'studies' then
      update public.profile_details set studies=answers where user_id=reader;
    when 'contact' then
      select policy_version into strict version from public.signup_settings;
      if answers->>'policy_version' is distinct from version then raise exception 'Policy changed'; end if;
      insert into public.consents(user_id,kind,granted,policy_version)
        select reader,k,(answers->k)='true'::jsonb,version
        from unnest(array['chapters','feedback','interview','news']) k;
      update public.profile_details set contact_done=true where user_id=reader;
    else raise exception 'Unknown step';
  end case;
end $$;

create function public.institution_names(prefix text) returns table(name text)
language sql stable security definer set search_path = '' as $$
  select institution_key from public.profile_details
  where auth.uid() is not null and length(trim(prefix)) > 0
    and starts_with(institution_key,lower(trim(prefix)))
  group by institution_key having count(*) >= 3 order by 1 limit 10
$$;

create function public.reader_report() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_creator() then raise exception 'Creators only'; end if;
  return jsonb_build_object(
    'counts', (select jsonb_agg(c) from (
      select field,answer,count(*) as total from public.profile_details d
      cross join lateral (values ('Role',d.studies->>'role'),('Institution',d.institution_key),
                                 ('Country',d.studies->>'country')) a(field,answer)
      where nullif(answer,'') is not null group by field,answer order by field,total desc
    ) c),
    'contacts', (select jsonb_agg(c) from (
      select kind,u.email from (
        select distinct on (user_id,kind) user_id,kind,granted from public.consents
        where kind in ('chapters','feedback','interview','news') order by user_id,kind,id desc
      ) latest join auth.users u on u.id=user_id where granted order by kind,u.email
    ) c)
  );
end $$;
revoke all on function public.save_reader(text,jsonb), public.institution_names(text), public.reader_report() from public, anon;
grant execute on function public.save_reader(text,jsonb), public.institution_names(text), public.reader_report() to authenticated;
