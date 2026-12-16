begin;
create table public.professor_invites (
 id uuid primary key default gen_random_uuid(), token_hash bytea unique not null,
 created_by uuid default auth.uid() references auth.users on delete set null,
 email text, note text, expires_at timestamptz not null default now()+interval '30 days',
 used_at timestamptz, used_by uuid references auth.users on delete set null
);
create table public.professor_requests (
 invite_id uuid primary key references public.professor_invites,
 user_id uuid not null references auth.users on delete cascade,
 status text not null default 'pending' check(status in ('pending','approved','declined')),
 decided_by uuid references auth.users on delete set null, decided_at timestamptz, reason text
);
create unique index one_pending_professor on public.professor_requests(user_id) where status='pending';
create table public.professor_mail (
 invite_id uuid primary key references public.professor_requests on delete cascade,
 recipient text not null, decision text not null, sent_at timestamptz
);
alter table public.professor_invites enable row level security;
alter table public.professor_requests enable row level security;
alter table public.professor_mail enable row level security;
revoke all on public.professor_invites, public.professor_requests, public.professor_mail from public, anon, authenticated;
grant select on public.professor_invites, public.professor_requests to authenticated;
grant select,update(sent_at) on public.professor_mail to service_role;
create policy creator_invites on public.professor_invites for select to authenticated using(public.is_creator());
create policy own_request on public.professor_requests for select to authenticated
 using(user_id=auth.uid() or public.is_creator());

create function public.make_professor_invite(target text, memo text, days integer default 30)
returns text language plpgsql security definer set search_path='' as $$
declare token text := replace(gen_random_uuid()::text || gen_random_uuid()::text,'-','');
begin
 if not public.is_creator() then raise exception 'Creators only'; end if;
 if days < 1 then raise exception 'Invalid expiry'; end if;
 insert into public.professor_invites(token_hash,email,note,expires_at)
 values(sha256(convert_to(token,'UTF8')),nullif(lower(trim(target)),''),trim(memo),now()+make_interval(days=>days));
 return token;
end $$;

create function public.redeem_professor_invite(token text)
returns void language plpgsql security definer set search_path='' as $$
declare invitation uuid; address text;
begin
 select lower(u.email) into address from auth.users u join public.profiles p on p.id=u.id
 where u.id=auth.uid() and p.role='student' for update of p;
 if address is null then raise exception 'Student account required'; end if;
 update public.professor_invites set used_by=auth.uid(),used_at=now()
 where token_hash=sha256(convert_to(token,'UTF8')) and used_at is null
 and expires_at>clock_timestamp() and (email is null or email=address) returning id into invitation;
 if not found then raise exception 'Invite unavailable'; end if;
 insert into public.professor_requests(invite_id,user_id) values(invitation,auth.uid());
end $$;

create function public.pending_professors() returns table(
 invite_id uuid, full_name text, email text, institution text, note text
) language sql stable security definer set search_path='' as $$
 select i.id,p.full_name::text,u.email::text,d.studies->>'institution',i.note
 from public.professor_requests r join public.professor_invites i on i.id=r.invite_id
 join auth.users u on u.id=r.user_id join public.profiles p on p.id=u.id
 left join public.profile_details d on d.user_id=u.id
 where public.is_creator() and r.status='pending' order by i.used_at
$$;

-- An authenticated PATCH cannot substitute for the owner-executed decision RPC.
create function public.require_professor_decision() returns trigger language plpgsql set search_path='' as $$
begin
 if new.role='professor' and old.role is distinct from new.role and current_user='authenticated'
 then raise exception 'Approval required'; end if;
 return new;
end $$;
create trigger require_professor_decision before update on public.profiles
 for each row execute function public.require_professor_decision();

create function public.decide_professor(invitation uuid, decision text, explanation text default null)
returns void language plpgsql security definer set search_path='' as $$
declare applicant uuid; address text;
begin
 if not public.is_creator() then raise exception 'Creators only'; end if;
 if decision not in ('approved','declined') then raise exception 'Invalid decision'; end if;
 update public.professor_requests set status=decision,decided_at=now(),decided_by=auth.uid(),reason=explanation
 where invite_id=invitation and status='pending' returning user_id into applicant;
 if not found then raise exception 'Request unavailable'; end if;
 select email into address from auth.users where id=applicant for share;
 if decision='approved' then
   update public.profiles set role='professor' where id=applicant and role='student'
   and exists(select from public.professor_invites where id=invitation and (email is null or email=lower(address)));
   if not found then raise exception 'Account changed'; end if;
 end if;
 insert into public.professor_mail values(invitation,address,decision,null);
end $$;
revoke all on function public.make_professor_invite(text,text,integer),public.redeem_professor_invite(text),
 public.pending_professors(),public.decide_professor(uuid,text,text) from public,anon;
grant execute on function public.make_professor_invite(text,text,integer),public.redeem_professor_invite(text),
 public.pending_professors(),public.decide_professor(uuid,text,text) to authenticated;
commit;
