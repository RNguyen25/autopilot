-- Group schedules are independent of personal plans and learning. Exposed tables
-- are read-only; the RPC serializes membership, invite and revision changes.
create table public.group_sessions (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete cascade,
 name text not null check (length(btrim(name)) between 1 and 120 and length(name)<=120 and name !~ '[[:cntrl:]]'),
 session jsonb not null,
 assignments jsonb not null default '{}'::jsonb check (jsonb_typeof(assignments)='object'),
 revision bigint not null default 1 check(revision>0),
 created_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp(),
 constraint group_session_valid check (autopilot_private.session_valid(session,(session->>'id')::uuid))
);
create table public.group_members (
 group_id uuid not null references public.group_sessions(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 display_name text not null check(length(btrim(display_name)) between 1 and 80 and length(display_name)<=80 and display_name !~ '[[:cntrl:]]'),
 joined_at timestamptz not null default clock_timestamp(),
 primary key(group_id,user_id)
);
create index group_members_user_group on public.group_members(user_id,group_id);
create index group_sessions_updated on public.group_sessions(updated_at desc,id);
create table autopilot_private.group_invites (
 group_id uuid primary key references public.group_sessions(id) on delete cascade,
 token_hash bytea not null unique,
 expires_at timestamptz not null
);
alter table public.group_sessions enable row level security;
alter table public.group_members enable row level security;
alter table autopilot_private.group_invites enable row level security;
revoke all on public.group_sessions,public.group_members from public,anon,authenticated;
revoke all on autopilot_private.group_invites from public,anon,authenticated;
grant select on public.group_sessions,public.group_members to authenticated;

-- A narrowly scoped lookup avoids recursive member policies. The caller cannot
-- choose a user ID, inspect another user's membership, or read invite hashes.
create function autopilot_private.is_group_member(gid uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select (select auth.uid()) is not null and exists(
  select 1 from public.group_members where group_id=gid and user_id=(select auth.uid()))
$$;
revoke all on function autopilot_private.is_group_member(uuid) from public,anon;
grant execute on function autopilot_private.is_group_member(uuid) to authenticated;
create policy group_sessions_members on public.group_sessions for select to authenticated
 using (autopilot_private.is_group_member(id));
create policy group_members_members on public.group_members for select to authenticated
 using (autopilot_private.is_group_member(group_id));

create function autopilot_private.group_action(payload jsonb)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare
 uid uuid := auth.uid(); act text; allowed text[]; required text[];
 gid uuid; g public.group_sessions; inv autopilot_private.group_invites;
 block_id text; assignees jsonb; person jsonb; seen uuid[]; member_id uuid;
 expiration timestamptz; result jsonb; canonical_assignments jsonb := '{}'::jsonb; canonical_people jsonb;
begin
 if uid is null then raise exception 'Sign in required' using errcode='PT403'; end if;
 if jsonb_typeof(payload) is distinct from 'object' then raise exception 'Invalid payload' using errcode='PT400'; end if;
 act:=payload->>'action';
 case act
 when 'create' then required:=array['action','name','display_name','session','invite_token'];
 when 'join' then required:=array['action','display_name','invite_token'];
 when 'update' then required:=array['action','id','name','session','assignments','expected_revision'];
 when 'invite' then required:=array['action','id','revoke'];
 when 'leave' then required:=array['action','id'];
 when 'delete' then required:=array['action','id','expected_revision'];
 else raise exception 'Invalid action' using errcode='PT400';
 end case;
 allowed:=required;
 if act='invite' then allowed:=allowed||array['invite_token']; end if;
 if (payload-allowed)<>'{}'::jsonb or not (payload ?& required) then raise exception 'Unsupported or missing fields' using errcode='PT400'; end if;
 if act in ('create','join') and (not autopilot_private.text_valid(payload->'display_name',1,80) or payload->>'display_name' ~ '[[:cntrl:]]') then raise exception 'Invalid display name' using errcode='PT400'; end if;
 if act in ('create','update') then
  if not autopilot_private.text_valid(payload->'name',1,120) or payload->>'name' ~ '[[:cntrl:]]'
   or payload->'session'->>'id' is null
   or not autopilot_private.session_valid(payload->'session',(payload->'session'->>'id')::uuid)
   or payload->'session'->>'id'='00000000-0000-0000-0000-000000000000'
   or (payload->'session' ? 'activeItemId' and jsonb_typeof(payload->'session'->'activeItemId') not in ('string','null'))
   then raise exception 'Invalid schedule' using errcode='PT400'; end if;
  if exists(select 1 from jsonb_array_elements(payload->'session'->'items') it where it->>'title' ~ '[[:cntrl:]]')
   or exists(select 1 from jsonb_array_elements(coalesce(nullif(payload->'session'->'mustDos','null'::jsonb),'[]'::jsonb)) it where it->>'title' ~ '[[:cntrl:]]')
   then raise exception 'Invalid schedule titles' using errcode='PT400'; end if;
 end if;
 if act in ('create','join') or (act='invite' and payload->'revoke'='false'::jsonb) then
  if jsonb_typeof(payload->'invite_token') is distinct from 'string' or payload->>'invite_token' !~ '^[A-Za-z0-9_-]{43}$' then raise exception 'Invalid invitation' using errcode='PT400'; end if;
 end if;
 if act='create' then
  insert into public.group_sessions(owner_id,name,session) values(uid,payload->>'name',payload->'session') returning * into g;
  gid:=g.id;
  insert into public.group_members(group_id,user_id,display_name) values(gid,uid,payload->>'display_name');
 elsif act='join' then
  -- Resolve only an unexpired high-entropy secret. An invalid invite discloses no group metadata.
  select * into inv from autopilot_private.group_invites where token_hash=sha256(convert_to(payload->>'invite_token','UTF8')) and expires_at>clock_timestamp();
  if not found then raise exception 'Invitation unavailable' using errcode='PT404'; end if;
  gid:=inv.group_id;
  select * into g from public.group_sessions where id=gid for update;
  if not found or not exists(select 1 from autopilot_private.group_invites where group_id=gid and token_hash=sha256(convert_to(payload->>'invite_token','UTF8')) and expires_at>clock_timestamp()) then raise exception 'Invitation unavailable' using errcode='PT404'; end if;
  if not exists(select 1 from public.group_members where group_id=gid and user_id=uid) and (select count(*) from public.group_members where group_id=gid)>=100 then raise exception 'Group is full' using errcode='PT400'; end if;
  insert into public.group_members(group_id,user_id,display_name) values(gid,uid,payload->>'display_name') on conflict(group_id,user_id) do nothing;
 else
  gid:=(payload->>'id')::uuid;
  select * into g from public.group_sessions where id=gid for update;
  if not found or not exists(select 1 from public.group_members where group_id=gid and user_id=uid) then raise exception 'Group unavailable' using errcode='PT404'; end if;
 end if;
 if act in ('update','delete') then
  if not autopilot_private.integer_valid(payload->'expected_revision',1,9223372036854775807) then raise exception 'Invalid revision' using errcode='PT400'; end if;
  if g.revision<>(payload->>'expected_revision')::bigint then raise exception 'Revision conflict' using errcode='PT409'; end if;
 end if;
 if act='update' then
  if payload->'session'->>'id' is distinct from g.session->>'id' then raise exception 'Session identity is immutable' using errcode='PT400'; end if;
  if jsonb_typeof(payload->'assignments') is distinct from 'object' then raise exception 'Invalid assignments' using errcode='PT400'; end if;
  for block_id,assignees in select key,value from jsonb_each(payload->'assignments') loop
   if not exists(select 1 from jsonb_array_elements(payload->'session'->'items') it where it->>'id'=block_id)
    or jsonb_typeof(assignees) is distinct from 'array' or jsonb_array_length(assignees)>100 then raise exception 'Invalid assignment block' using errcode='PT400'; end if;
   seen:='{}'::uuid[];canonical_people:='[]'::jsonb;
   for person in select value from jsonb_array_elements(assignees) loop
    if jsonb_typeof(person) is distinct from 'string' then raise exception 'Invalid assignee' using errcode='PT400'; end if;
    member_id:=(person#>>'{}')::uuid;
    if member_id=any(seen) or not exists(select 1 from public.group_members where group_id=gid and user_id=member_id) then raise exception 'Assignee is not a member' using errcode='PT400'; end if;
    seen:=array_append(seen,member_id);
    canonical_people:=canonical_people||jsonb_build_array(member_id::text);
   end loop;
   canonical_assignments:=canonical_assignments||jsonb_build_object(block_id,canonical_people);
  end loop;
  update public.group_sessions set name=payload->>'name',session=payload->'session',assignments=canonical_assignments,revision=revision+1,updated_at=clock_timestamp() where id=gid returning * into g;
 elsif act='leave' then
  if g.owner_id=uid then raise exception 'Owner must delete the group' using errcode='PT403'; end if;
  delete from public.group_members where group_id=gid and user_id=uid;
  select coalesce(jsonb_object_agg(key,coalesce((select jsonb_agg(value) from jsonb_array_elements(value) where value<>to_jsonb(uid::text)),'[]'::jsonb)),'{}'::jsonb) into result from jsonb_each(g.assignments);
  update public.group_sessions set assignments=result,revision=revision+1,updated_at=clock_timestamp() where id=gid;
  return '{}'::jsonb;
 elsif act='delete' then
  if g.owner_id<>uid then raise exception 'Owner required' using errcode='PT403'; end if;
  delete from public.group_sessions where id=gid;
  return '{}'::jsonb;
 elsif act='invite' then
  if g.owner_id<>uid then raise exception 'Owner required' using errcode='PT403'; end if;
  if jsonb_typeof(payload->'revoke') is distinct from 'boolean' or (payload->'revoke'='true'::jsonb and payload ? 'invite_token') then raise exception 'Invalid invite change' using errcode='PT400'; end if;
 end if;
 if act='create' or act='invite' then
  delete from autopilot_private.group_invites where group_id=gid;
  if act='create' or payload->'revoke'='false'::jsonb then
   expiration:=clock_timestamp()+interval '7 days';
   insert into autopilot_private.group_invites(group_id,token_hash,expires_at) values(gid,sha256(convert_to(payload->>'invite_token','UTF8')),expiration);
  end if;
 end if;
 return jsonb_build_object('group',to_jsonb(g),'expires_at',expiration);
exception when invalid_text_representation or numeric_value_out_of_range or check_violation or not_null_violation then
 raise exception 'Invalid group fields' using errcode='PT400';
end $$;
revoke all on function autopilot_private.group_action(jsonb) from public,anon;
grant execute on function autopilot_private.group_action(jsonb) to authenticated;

create function public.group_action(payload jsonb)
returns jsonb language sql volatile security invoker set search_path='' as $$
 select autopilot_private.group_action(payload)
$$;
revoke all on function public.group_action(jsonb) from public,anon;
grant execute on function public.group_action(jsonb) to authenticated;
