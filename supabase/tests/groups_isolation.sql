-- Administrator-only local regression. Fixtures, groups, and secrets roll back.
begin;
insert into auth.users(id,aud,role,email) values
 ('a1000000-0000-4000-8000-000000000001','authenticated','authenticated','group-a@example.invalid'),
 ('b1000000-0000-4000-8000-000000000002','authenticated','authenticated','group-b@example.invalid'),
 ('c1000000-0000-4000-8000-000000000003','authenticated','authenticated','group-outsider@example.invalid'),
 ('d1000000-0000-4000-8000-000000000004','authenticated','authenticated','group-no-profile@example.invalid');
insert into public.social_profiles(user_id,handle,display_name) values
 ('a1000000-0000-4000-8000-000000000001','group_alex','Alex'),
 ('b1000000-0000-4000-8000-000000000002','group_blair',''),
 ('c1000000-0000-4000-8000-000000000003','group_casey','Casey');
select set_config('test.group_session','{"id":"d1000000-0000-4000-8000-000000000004","createdAt":1700000000000,"mode":"social","start":"14:00","end":"15:00","source":"curated","phase":"review","priorities":"","budget":"free","energy":"low","items":[{"id":"walk","title":"Walk together","description":"Head outside","start_time":"14:00","end_time":"15:00","locked":false,"status":"pending"}]}',true);
set local role authenticated;
select set_config('request.jwt.claim.sub','a1000000-0000-4000-8000-000000000001',true);
select set_config('test.group_id',(public.group_action(jsonb_build_object('action','create','name','Saturday','session',current_setting('test.group_session')::jsonb,'invite_token',repeat('a',43)))->'group'->>'id'),true);
select set_config('request.jwt.claim.sub','d1000000-0000-4000-8000-000000000004',true);
do $$ begin
 begin
  perform public.group_action(jsonb_build_object('action','create','name','No profile','session',current_setting('test.group_session')::jsonb,'invite_token',repeat('d',43)));
  raise exception 'profileless create accepted';
 exception when sqlstate 'PT410' then null; end;
 begin
  perform public.group_action(jsonb_build_object('action','join','invite_token',repeat('a',43)));
  raise exception 'profileless join accepted';
 exception when sqlstate 'PT410' then null; end;
end $$;
select set_config('request.jwt.claim.sub','a1000000-0000-4000-8000-000000000001',true);
do $$ begin
 if (select count(*) from public.group_sessions)<>1 or (select count(*) from public.group_members)<>1 then raise exception 'owner bootstrap failed'; end if;
 if (select display_name from public.group_members where user_id=auth.uid())<>'Alex' then raise exception 'display name was not derived from profile'; end if;
 if (select count(*) from public.saved_plans)<>0 then raise exception 'group polluted personal plans'; end if;
 begin
  insert into public.group_sessions(owner_id,name,session) values(auth.uid(),'Bypass',current_setting('test.group_session')::jsonb);
  raise exception 'direct insert accepted';
 exception when insufficient_privilege then null; end;
 begin
  update public.group_sessions set revision=99;
  raise exception 'direct update accepted';
 exception when insufficient_privilege then null; end;
 begin
  insert into public.group_members(group_id,user_id,display_name) values(current_setting('test.group_id')::uuid,'c1000000-0000-4000-8000-000000000003','Forged');
  raise exception 'direct membership insert accepted';
 exception when insufficient_privilege then null; end;
 begin
  perform token_hash from autopilot_private.group_invites;
  raise exception 'invite hashes readable';
 exception when insufficient_privilege then null; end;
 begin
  perform public.group_action(jsonb_build_object('action','update','id',current_setting('test.group_id'),'name','Unknown','session',current_setting('test.group_session')::jsonb,'assignments','{}'::jsonb,'expected_revision',1,'owner_id',auth.uid()));
  raise exception 'unknown RPC field accepted';
 exception when sqlstate 'PT400' then null; end;
 begin
  perform public.group_action(jsonb_build_object('action','create','name','Wrong scalar','display_name','Alex','session',jsonb_set(current_setting('test.group_session')::jsonb,'{items,0,id}','"123"')||'{"activeItemId":123}'::jsonb,'invite_token',repeat('z',43)));
  raise exception 'numeric activeItemId accepted';
 exception when sqlstate 'PT400' then null; end;
 begin
  perform public.group_action(jsonb_build_object('action','create','name','Wrong boolean','display_name','Alex','session',jsonb_set(current_setting('test.group_session')::jsonb,'{items,0,id}','"true"')||'{"activeItemId":true}'::jsonb,'invite_token',repeat('z',43)));
  raise exception 'boolean activeItemId accepted';
 exception when sqlstate 'PT400' then null; end;
 begin
  perform public.group_action(jsonb_build_object('action','create','name','Malformed','display_name','Alex','session',current_setting('test.group_session')::jsonb||'{"unknown":true}'::jsonb,'invite_token',repeat('z',43)));
  raise exception 'unknown nested field accepted';
 exception when sqlstate 'PT400' then null; end;
 begin
  perform public.group_action(jsonb_build_object('action','leave','id',current_setting('test.group_id')));
  raise exception 'owner left group';
 exception when sqlstate 'PT403' then null; end;
end $$;
-- Outsider cannot enumerate content, infer members, or supply an arbitrary uid.
select set_config('request.jwt.claim.sub','c1000000-0000-4000-8000-000000000003',true);
do $$ begin
 if exists(select 1 from public.group_sessions) or exists(select 1 from public.group_members) then raise exception 'outsider read group'; end if;
 if autopilot_private.is_group_member(current_setting('test.group_id')::uuid) then raise exception 'outsider membership lookup true'; end if;
 begin
  perform public.group_action(jsonb_build_object('action','join','display_name','Outsider','invite_token',repeat('x',43)));
  raise exception 'invalid invite accepted';
 exception when sqlstate 'PT404' then null; end;
 begin
  perform autopilot_private.group_action(jsonb_build_object('action','update','id',current_setting('test.group_id'),'name','Stolen','session',current_setting('test.group_session')::jsonb,'assignments','{}'::jsonb,'expected_revision',1));
  raise exception 'private RPC bypassed membership';
 exception when sqlstate 'PT404' then null; end;
end $$;
-- A second account explicitly joins and edits, assigning both real members.
select set_config('request.jwt.claim.sub','b1000000-0000-4000-8000-000000000002',true);
select public.group_action(jsonb_build_object('action','join','invite_token',repeat('a',43)));
select public.group_action(jsonb_build_object('action','join','invite_token',repeat('a',43)));
do $$ declare result jsonb; begin
 if (select count(*) from public.group_members)<>2 then raise exception 'join not idempotent'; end if;
 if (select display_name from public.group_members where user_id=auth.uid())<>'group_blair' then raise exception 'handle was not used when profile display name was blank'; end if;
 result:=public.group_action(jsonb_build_object('action','update','id',current_setting('test.group_id'),'name','Our Saturday','session',jsonb_set(current_setting('test.group_session')::jsonb,'{items,0,title}','"A shared walk"'),'assignments','{"walk":["a1000000-0000-4000-8000-000000000001","B1000000-0000-4000-8000-000000000002"]}'::jsonb,'expected_revision',1));
 if result->'group'->>'revision'<>'2' then raise exception 'member edit failed'; end if;
 begin
  perform public.group_action(jsonb_build_object('action','update','id',current_setting('test.group_id'),'name','Stale','session',current_setting('test.group_session')::jsonb,'assignments','{}'::jsonb,'expected_revision',1));
  raise exception 'stale revision accepted';
 exception when sqlstate 'PT409' then null; end;
 begin
  perform public.group_action(jsonb_build_object('action','update','id',current_setting('test.group_id'),'name','Bad member','session',current_setting('test.group_session')::jsonb,'assignments','{"walk":["c1000000-0000-4000-8000-000000000003"]}'::jsonb,'expected_revision',2));
  raise exception 'outsider assigned';
 exception when sqlstate 'PT400' then null; end;
 begin
  perform public.group_action(jsonb_build_object('action','update','id',current_setting('test.group_id'),'name','Bad block','session',current_setting('test.group_session')::jsonb,'assignments','{"missing":[]}'::jsonb,'expected_revision',2));
  raise exception 'unknown block assigned';
 exception when sqlstate 'PT400' then null; end;
 begin
  perform public.group_action(jsonb_build_object('action','update','id',current_setting('test.group_id'),'name','Duplicate','session',current_setting('test.group_session')::jsonb,'assignments','{"walk":["a1000000-0000-4000-8000-000000000001","a1000000-0000-4000-8000-000000000001"]}'::jsonb,'expected_revision',2));
  raise exception 'duplicate assignee accepted';
 exception when sqlstate 'PT400' then null; end;
 begin
  perform public.group_action(jsonb_build_object('action','invite','id',current_setting('test.group_id'),'revoke',true));
  raise exception 'member revoked invite';
 exception when sqlstate 'PT403' then null; end;
 begin
  perform public.group_action(jsonb_build_object('action','delete','id',current_setting('test.group_id'),'expected_revision',2));
  raise exception 'member deleted group';
 exception when sqlstate 'PT403' then null; end;
 perform public.group_action(jsonb_build_object('action','leave','id',current_setting('test.group_id')));
 if exists(select 1 from public.group_sessions) or exists(select 1 from public.group_members) then raise exception 'leaver retains read access'; end if;
end $$;
select set_config('request.jwt.claim.sub','a1000000-0000-4000-8000-000000000001',true);
do $$ begin
 if (select revision from public.group_sessions)<>3 then raise exception 'leave did not version group'; end if;
 if (select assignments->'walk' from public.group_sessions)<>'["a1000000-0000-4000-8000-000000000001"]'::jsonb then raise exception 'leave assignment cleanup failed'; end if;
 perform public.group_action(jsonb_build_object('action','invite','id',current_setting('test.group_id'),'revoke',false,'invite_token',repeat('r',43)));
end $$;
select set_config('request.jwt.claim.sub','b1000000-0000-4000-8000-000000000002',true);
do $$ begin
 begin
    perform public.group_action(jsonb_build_object('action','join','invite_token',repeat('a',43)));
  raise exception 'rotated invite still valid';
 exception when sqlstate 'PT404' then null; end;
 perform public.group_action(jsonb_build_object('action','join','invite_token',repeat('r',43)));
end $$;
select set_config('request.jwt.claim.sub','a1000000-0000-4000-8000-000000000001',true);
select public.group_action(jsonb_build_object('action','invite','id',current_setting('test.group_id'),'revoke',true));
select set_config('request.jwt.claim.sub','c1000000-0000-4000-8000-000000000003',true);
do $$ begin
 begin
    perform public.group_action(jsonb_build_object('action','join','invite_token',repeat('r',43)));
  raise exception 'revoked invite still valid';
 exception when sqlstate 'PT404' then null; end;
end $$;
select set_config('request.jwt.claim.sub','a1000000-0000-4000-8000-000000000001',true);
select public.group_action(jsonb_build_object('action','invite','id',current_setting('test.group_id'),'revoke',false,'invite_token',repeat('e',43)));
reset role;
-- Expiry is enforced even through direct RPC calls.
update autopilot_private.group_invites set expires_at=clock_timestamp()-interval '1 second';
set local role authenticated;
select set_config('request.jwt.claim.sub','c1000000-0000-4000-8000-000000000003',true);
do $$ begin
 begin
    perform public.group_action(jsonb_build_object('action','join','invite_token',repeat('e',43)));
  raise exception 'expired invite accepted';
 exception when sqlstate 'PT404' then null; end;
end $$;
set local role anon;
select set_config('request.jwt.claim.sub','',true);
do $$ begin
 begin perform public.group_action('{"action":"join"}'::jsonb);raise exception 'anon RPC accepted'; exception when insufficient_privilege then null;end;
 begin perform id from public.group_sessions;raise exception 'anon read accepted'; exception when insufficient_privilege then null;end;
 begin perform user_id from public.group_members;raise exception 'anon members read accepted'; exception when insufficient_privilege then null;end;
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','a1000000-0000-4000-8000-000000000001',true);
select public.group_action(jsonb_build_object('action','delete','id',current_setting('test.group_id'),'expected_revision',3));
do $$ begin if exists(select 1 from public.group_sessions) or exists(select 1 from public.group_members) then raise exception 'delete failed';end if;end $$;
rollback;
