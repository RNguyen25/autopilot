-- User JWTs and a publishable key are the only API credentials required.
-- Helpers live outside the exposed schema and never bypass RLS.
create schema if not exists autopilot_private;
revoke all on schema autopilot_private from public;
grant usage on schema autopilot_private to authenticated;

create function autopilot_private.text_valid(v jsonb, lo integer, hi integer)
returns boolean language sql immutable set search_path = '' as $$
 select coalesce(jsonb_typeof(v) = 'string' and length(v #>> '{}') <= hi
   and length(btrim(v #>> '{}')) >= lo, false)
$$;
create function autopilot_private.integer_valid(v jsonb, lo bigint, hi bigint)
returns boolean language plpgsql immutable set search_path = '' as $$
begin
 return coalesce(jsonb_typeof(v) = 'number' and (v #>> '{}') ~ '^[0-9]+$'
   and (v #>> '{}')::numeric between lo and hi, false);
exception when others then return false;
end $$;
create function autopilot_private.must_dos_valid(v jsonb)
returns boolean language plpgsql immutable set search_path = '' as $$
declare d jsonb;
begin
 if jsonb_typeof(v) is distinct from 'array' or jsonb_array_length(v)>4 then return false; end if;
 for d in select value from jsonb_array_elements(v) loop
   if jsonb_typeof(d) is distinct from 'object' or not (d ?& array['title','duration_minutes'])
     or (d - array['title','duration_minutes']) <> '{}'::jsonb
     or not autopilot_private.text_valid(d->'title',1,120)
     or not autopilot_private.integer_valid(d->'duration_minutes',1,480) then return false; end if;
 end loop;
 return true;
end $$;
create function autopilot_private.preferences_valid(v jsonb)
returns boolean language sql immutable set search_path = '' as $$
 select coalesce(jsonb_typeof(v)='object'
   and v ?& array['day_type','energy','budget','place','must_dos']
   and (v - array['day_type','energy','budget','place','must_dos'])='{}'::jsonb
   and v->>'day_type' in ('lazy','focus','recovery','social','errands','active')
   and v->>'energy' in ('low','medium','high') and v->>'budget' in ('free','low','flexible')
   and v->>'place' in ('anywhere','home','outside')
   and autopilot_private.must_dos_valid(v->'must_dos'),false)
$$;
create function autopilot_private.minutes(v text)
returns integer language sql immutable set search_path = '' as $$
 select case when v ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
 then substring(v,1,2)::integer*60+substring(v,4,2)::integer else null end
$$;
create function autopilot_private.session_valid(v jsonb, plan_id uuid)
returns boolean language plpgsql immutable set search_path = '' as $$
declare a integer; b integer; cursor_at integer; x integer; y integer;
 it jsonb; f jsonb; val jsonb; k text; ids text[] := '{}'; seen text[] := '{}';
begin
 if jsonb_typeof(v) is distinct from 'object' or (v - array[
  'id','createdAt','mode','start','end','source','phase','items','priorities','budget','energy','place','mustDos',
  'excludedTitles','feedback','updatedAt','activeItemId','timerStartedAt','timerElapsedMs','reminders']) <> '{}'::jsonb
  or v->>'id' is distinct from plan_id::text
  or not autopilot_private.integer_valid(v->'createdAt',1,253402300799999)
  or v->>'mode' not in ('lazy','focus','recovery','social','errands','active') or v->>'mode' is null
  or v->>'source' not in ('curated','ai') or v->>'source' is null
  or v->>'phase' not in ('review','running','complete') or v->>'phase' is null
  or v->>'budget' not in ('free','low','flexible') or v->>'budget' is null
  or v->>'energy' not in ('low','medium','high') or v->>'energy' is null
  or not autopilot_private.text_valid(v->'priorities',0,2000)
  or (v ? 'place' and v->>'place' not in ('anywhere','home','outside')) then return false; end if;
 a:=autopilot_private.minutes(v->>'start');b:=autopilot_private.minutes(v->>'end');
 if a is null or b is null or b-a not between 15 and 480
  or jsonb_typeof(v->'items') is distinct from 'array'
  or jsonb_array_length(v->'items') not between 1 and 64 then return false; end if;
 if v ? 'mustDos' and v->'mustDos'<>'null'::jsonb and not autopilot_private.must_dos_valid(v->'mustDos') then return false; end if;
 cursor_at:=a;
 for it in select value from jsonb_array_elements(v->'items') loop
  x:=autopilot_private.minutes(it->>'start_time');y:=autopilot_private.minutes(it->>'end_time');
  if jsonb_typeof(it) is distinct from 'object'
   or (it - array['id','title','description','start_time','end_time','locked','status'])<>'{}'::jsonb
   or not autopilot_private.text_valid(it->'id',1,120) or it->>'id'=any(ids)
   or not autopilot_private.text_valid(it->'title',1,120)
   or not autopilot_private.text_valid(it->'description',1,2000)
   or jsonb_typeof(it->'locked') is distinct from 'boolean'
   or it->>'status' not in ('pending','done','skipped') or it->>'status' is null
   or x is null or y is null or x<cursor_at or y<=x or y>b then return false; end if;
  ids:=array_append(ids,it->>'id');cursor_at:=y;
 end loop;
 if v ? 'activeItemId' and v->>'activeItemId' is not null and v->>'activeItemId'<>'' and not (v->>'activeItemId'=any(ids)) then return false; end if;
 foreach k in array array['updatedAt','timerStartedAt'] loop
  if v ? k and v->k<>'null'::jsonb and not autopilot_private.integer_valid(v->k,1,253402300799999) then return false; end if;
 end loop;
 if v ? 'timerElapsedMs' and v->'timerElapsedMs'<>'null'::jsonb and not autopilot_private.integer_valid(v->'timerElapsedMs',0,86400000) then return false; end if;
 if v ? 'reminders' and v->'reminders'<>'null'::jsonb and jsonb_typeof(v->'reminders')<>'boolean' then return false; end if;
 if v ? 'excludedTitles' and v->'excludedTitles'<>'null'::jsonb then
  if jsonb_typeof(v->'excludedTitles')<>'array' or jsonb_array_length(v->'excludedTitles')>50 then return false; end if;
  for val in select value from jsonb_array_elements(v->'excludedTitles') loop
   if not autopilot_private.text_valid(val,1,120) then return false; end if;
  end loop;
 end if;
 f:=v->'feedback';
 if f is not null and f<>'null'::jsonb then
  if jsonb_typeof(f)<>'object' or (f-array['fit','energy','reuse','completedItemIds','changes','submittedAt'])<>'{}'::jsonb
   or not autopilot_private.integer_valid(f->'fit',1,5) or not autopilot_private.integer_valid(f->'energy',1,5)
   or jsonb_typeof(f->'reuse') is distinct from 'boolean' then return false; end if;
  if f ? 'changes' and f->'changes'<>'null'::jsonb and not autopilot_private.text_valid(f->'changes',0,2000) then return false; end if;
  if f ? 'submittedAt' and f->'submittedAt'<>'null'::jsonb and not autopilot_private.integer_valid(f->'submittedAt',1,253402300799999) then return false; end if;
  if f ? 'completedItemIds' and f->'completedItemIds'<>'null'::jsonb then
   if jsonb_typeof(f->'completedItemIds')<>'array' or jsonb_array_length(f->'completedItemIds')>64 then return false; end if;
   for val in select value from jsonb_array_elements(f->'completedItemIds') loop
    if jsonb_typeof(val)<>'string' or not ((val#>>'{}')=any(ids)) or (val#>>'{}')=any(seen) then return false; end if;
    seen:=array_append(seen,val#>>'{}');
   end loop;
  end if;
 end if;
 return true;
exception when others then return false;
end $$;

create table public.profiles (
 user_id uuid primary key references auth.users(id) on delete cascade,
 display_name text not null default '' check (length(display_name)<=80),
 preferences jsonb not null default '{"day_type":"lazy","energy":"low","budget":"free","place":"anywhere","must_dos":[]}',
 personalization_enabled boolean not null default true,
 learning_reset_at timestamptz,
 revision bigint not null default 1 check (revision>0),
 created_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp(),
 constraint preferences_valid check (autopilot_private.preferences_valid(preferences))
);
create table public.saved_plans (
 id uuid not null,
 user_id uuid not null references auth.users(id) on delete cascade,
 schema_version integer not null default 1 check (schema_version=1),
 session jsonb not null,
 revision bigint not null default 1 check (revision>0),
 created_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp(),
 primary key(user_id,id),
 constraint session_valid check (autopilot_private.session_valid(session,id))
);
create index saved_plans_owner_updated on public.saved_plans(user_id,updated_at desc,id);
create table public.plan_feedback (
 plan_id uuid not null,
 user_id uuid not null,
 day_type text not null check (day_type in ('lazy','focus','recovery','social','errands','active')),
 feedback jsonb not null,
 done_titles jsonb not null check (jsonb_typeof(done_titles)='array'),
 submitted_at timestamptz not null default clock_timestamp(),
 primary key(user_id,plan_id),
 foreign key (user_id,plan_id) references public.saved_plans(user_id,id) on delete cascade
);
create index plan_feedback_owner_time on public.plan_feedback(user_id,submitted_at desc,plan_id);

create function autopilot_private.version_record()
returns trigger language plpgsql set search_path = '' as $$
begin
 if tg_op='INSERT' then
  new.revision:=1;new.created_at:=clock_timestamp();new.updated_at:=new.created_at;
  if tg_table_name='profiles' then new.learning_reset_at:=null; end if;
 else
  if new.user_id is distinct from old.user_id then raise exception 'Record ownership is immutable' using errcode='23514'; end if;
  if tg_table_name='saved_plans' then
   if new.id is distinct from old.id then raise exception 'Plan ID is immutable' using errcode='23514'; end if;
  end if;
  new.created_at:=old.created_at;new.revision:=old.revision+1;new.updated_at:=clock_timestamp();
  -- A caller can request a reset but can never rewind the cutoff.
  if tg_table_name='profiles' then
   if new.learning_reset_at is distinct from old.learning_reset_at then new.learning_reset_at:=clock_timestamp(); end if;
  end if;
 end if;
 return new;
end $$;
create trigger version_profile before insert or update on public.profiles for each row execute function autopilot_private.version_record();
create trigger version_plan before insert or update on public.saved_plans for each row execute function autopilot_private.version_record();

-- Only the saved-plan trigger can create/change a learning snapshot. This
-- prevents direct Data API writes from supplying an authoritative timestamp.
create function autopilot_private.guard_feedback()
returns trigger language plpgsql set search_path = '' as $$
begin
 if pg_trigger_depth()<2 then raise exception 'Save feedback through its plan' using errcode='23514'; end if;
 if tg_op='DELETE' then return old; end if;
 if tg_op='UPDATE' and (new.user_id is distinct from old.user_id or new.plan_id is distinct from old.plan_id) then
  raise exception 'Feedback ownership is immutable' using errcode='23514';
 end if;
 new.submitted_at:=clock_timestamp();return new;
end $$;
create trigger guard_feedback before insert or update or delete on public.plan_feedback for each row execute function autopilot_private.guard_feedback();
create function autopilot_private.sync_feedback()
returns trigger language plpgsql set search_path = '' as $$
declare titles jsonb;
begin
 -- A status/timer/title change alone must not revive learning after a reset.
 if tg_op='UPDATE' and new.session->'feedback' is not distinct from old.session->'feedback' then return new; end if;
 if new.session->'feedback' is null or new.session->'feedback'='null'::jsonb then
  delete from public.plan_feedback where plan_id=new.id and user_id=new.user_id;return new;
 end if;
 select coalesce(jsonb_agg(it->>'title'),'[]'::jsonb) into titles
 from jsonb_array_elements(new.session->'items') it where it->>'status'='done';
 insert into public.plan_feedback(plan_id,user_id,day_type,feedback,done_titles)
 values(new.id,new.user_id,new.session->>'mode',new.session->'feedback',titles)
 on conflict(user_id,plan_id) do update set day_type=excluded.day_type,feedback=excluded.feedback,done_titles=excluded.done_titles;
 return new;
end $$;
create trigger sync_feedback after insert or update of session on public.saved_plans for each row execute function autopilot_private.sync_feedback();

alter table public.profiles enable row level security;
alter table public.saved_plans enable row level security;
alter table public.plan_feedback enable row level security;
create policy profiles_own on public.profiles for all to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
create policy plans_own on public.saved_plans for all to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
create policy feedback_own on public.plan_feedback for all to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
revoke all on public.profiles,public.saved_plans,public.plan_feedback from anon,authenticated;
grant select,insert,update,delete on public.profiles,public.saved_plans,public.plan_feedback to authenticated;
-- Keep a reset cutoff durable; account deletion remains an Auth operation.
revoke delete on public.profiles from authenticated;

create function public.reset_personalization()
returns setof public.profiles language sql volatile security invoker set search_path = '' as $$
 update public.profiles set learning_reset_at=clock_timestamp()
 where user_id=(select auth.uid()) returning *
$$;
revoke all on function public.reset_personalization() from public;
grant execute on function public.reset_personalization() to authenticated;
revoke all on all functions in schema autopilot_private from public;
grant execute on all functions in schema autopilot_private to authenticated;
