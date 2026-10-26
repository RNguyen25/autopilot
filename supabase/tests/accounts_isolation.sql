-- Run as administrator after the migration. All fixtures roll back. No real
-- signups, emails, provider calls, or persistent test accounts are made.
begin;
insert into auth.users(id,aud,role,email) values
 ('a0000000-0000-4000-8000-000000000001','authenticated','authenticated','autopilot-test-a@example.invalid'),
 ('b0000000-0000-4000-8000-000000000002','authenticated','authenticated','autopilot-test-b@example.invalid');
set local role authenticated;
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
insert into public.profiles(user_id) values ('a0000000-0000-4000-8000-000000000001');
insert into public.profiles(user_id) values ('a0000000-0000-4000-8000-000000000001') on conflict(user_id) do nothing;
insert into public.saved_plans(id,user_id,session) values
 ('c0000000-0000-4000-8000-000000000003','a0000000-0000-4000-8000-000000000001',
 '{"id":"c0000000-0000-4000-8000-000000000003","createdAt":1700000000000,"mode":"lazy","start":"14:00","end":"15:00","source":"curated","phase":"complete","priorities":"","budget":"free","energy":"low","items":[{"id":"walk","title":"Walk","description":"Go outside","start_time":"14:00","end_time":"15:00","locked":false,"status":"done"}],"feedback":{"fit":5,"energy":4,"reuse":true,"submittedAt":253402300799999}}');
do $$
declare n integer; old_time timestamptz; cutoff timestamptz; new_time timestamptz;
begin
 if (select revision from public.profiles)<>1 then raise exception 'profile retry changed revision'; end if;
 update public.profiles set display_name='User A' where revision=1;
 get diagnostics n=row_count;if n<>1 then raise exception 'profile update failed'; end if;
 update public.profiles set display_name='stale profile' where revision=1;
 get diagnostics n=row_count;if n<>0 then raise exception 'stale profile overwrote'; end if;
 if (select revision from public.profiles)<>2 then raise exception 'profile revision incorrect'; end if;
 if (select count(*) from public.plan_feedback)<>1 then raise exception 'feedback snapshot missing'; end if;
 select submitted_at into old_time from public.plan_feedback;
 if old_time>clock_timestamp() then raise exception 'client timestamp became authoritative'; end if;
 update public.saved_plans set session=jsonb_set(session,'{priorities}','"first save"') where revision=1;
 get diagnostics n=row_count;if n<>1 then raise exception 'first save failed'; end if;
 update public.saved_plans set session=jsonb_set(session,'{priorities}','"stale save"') where revision=1;
 get diagnostics n=row_count;if n<>0 then raise exception 'stale save overwrote plan'; end if;
 if (select revision from public.saved_plans)<>2 then raise exception 'plan revision incorrect'; end if;
 perform public.reset_personalization();
 select learning_reset_at into cutoff from public.profiles;
 if cutoff is null or cutoff<old_time then raise exception 'reset cutoff missing'; end if;
 update public.saved_plans set session=jsonb_set(session,'{priorities}','"ordinary save"') where revision=2;
 select submitted_at into new_time from public.plan_feedback;
 if new_time is distinct from old_time then raise exception 'ordinary save revived reset feedback'; end if;
 if exists(select 1 from public.plan_feedback where submitted_at>cutoff) then raise exception 'reset feedback still learned'; end if;
 if not exists(select 1 from public.saved_plans where session->'feedback' is not null) then raise exception 'reset removed check-in'; end if;
 update public.saved_plans set session=jsonb_set(session,'{feedback,fit}','4') where revision=3;
 select submitted_at into new_time from public.plan_feedback;
 if new_time<=cutoff then raise exception 'new feedback not learned after reset'; end if;
 if (select personalization_enabled from public.profiles) is not true then raise exception 'reset changed opt-out'; end if;
 begin
  update public.saved_plans set user_id='b0000000-0000-4000-8000-000000000002';
  raise exception 'ownership reassignment succeeded';
 exception when check_violation or insufficient_privilege then null;
 end;
 begin
  update public.saved_plans set session=jsonb_set(session,'{items,0,status}','"invalid"');
  raise exception 'invalid nested payload accepted';
 exception when check_violation then null;
 end;
 begin
  update public.plan_feedback set submitted_at='2100-01-01';
  raise exception 'direct feedback timestamp forgery accepted';
 exception when check_violation then null;
 end;
 begin
  delete from public.plan_feedback;
  raise exception 'direct feedback delete accepted';
 exception when check_violation then null;
 end;
 begin
  delete from public.profiles;
  raise exception 'profile deletion cleared reset cutoff';
 exception when insufficient_privilege then null;
 end;
 -- A saved rescue can be fifteen minutes even though generation starts at 30.
 update public.saved_plans set session=jsonb_set(jsonb_set(session,'{end}','"14:15"'),'{items,0,end_time}','"14:15"') where revision=4;
 if (select revision from public.saved_plans)<>5 then raise exception '15min saved rescue rejected'; end if;
 begin
  update public.saved_plans set session=jsonb_set(session,'{items,0,start_time}','"14:01"');
  raise exception 'leading schedule gap accepted';
 exception when check_violation then null;
 end;
 begin
  update public.saved_plans set session=jsonb_set(session,'{items,0,end_time}','"14:14"');
  raise exception 'trailing schedule gap accepted';
 exception when check_violation then null;
 end;
 begin
  update public.saved_plans set session=jsonb_set(session,'{items}',
   '[{"id":"walk","title":"Walk","description":"Go outside","start_time":"14:00","end_time":"14:05","locked":false,"status":"done"},{"id":"read","title":"Read","description":"Open a book","start_time":"14:06","end_time":"14:15","locked":false,"status":"pending"}]');
  raise exception 'internal schedule gap accepted';
 exception when check_violation then null;
 end;
end $$;
select set_config('request.jwt.claim.sub','b0000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"b0000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
do $$
declare n integer;
begin
 if exists(select 1 from public.saved_plans) or exists(select 1 from public.profiles) or exists(select 1 from public.plan_feedback) then raise exception 'cross-account data exposed'; end if;
 update public.saved_plans set session=jsonb_set(session,'{priorities}','"intrusion"') where id='c0000000-0000-4000-8000-000000000003';
 get diagnostics n=row_count;if n<>0 then raise exception 'cross-account update succeeded'; end if;
 delete from public.saved_plans where id='c0000000-0000-4000-8000-000000000003';
 get diagnostics n=row_count;if n<>0 then raise exception 'cross-account delete succeeded'; end if;
 begin
  insert into public.profiles(user_id) values ('a0000000-0000-4000-8000-000000000001');
  raise exception 'cross-account profile creation succeeded';
 exception when insufficient_privilege or unique_violation then null;
 end;
 begin
  insert into public.saved_plans(id,user_id,session) values
   ('d0000000-0000-4000-8000-000000000004','a0000000-0000-4000-8000-000000000001',
    '{"id":"d0000000-0000-4000-8000-000000000004","createdAt":1700000000000,"mode":"lazy","start":"14:00","end":"15:00","source":"curated","phase":"review","priorities":"","budget":"free","energy":"low","items":[{"id":"walk","title":"Walk","description":"Go outside","start_time":"14:00","end_time":"15:00","locked":false,"status":"pending"}]}');
  raise exception 'cross-account plan insertion succeeded';
 exception when insufficient_privilege then null;
 end;
end $$;
insert into public.profiles(user_id) values ('b0000000-0000-4000-8000-000000000002');
-- Explicit import of the same guest UUID into B creates B's independent copy.
insert into public.saved_plans(id,user_id,session) values
 ('c0000000-0000-4000-8000-000000000003','b0000000-0000-4000-8000-000000000002',
 '{"id":"c0000000-0000-4000-8000-000000000003","createdAt":1700000000000,"mode":"focus","start":"14:00","end":"15:00","source":"curated","phase":"complete","priorities":"","budget":"free","energy":"low","items":[{"id":"read","title":"Read","description":"Open book","start_time":"14:00","end_time":"15:00","locked":false,"status":"done"}],"feedback":{"fit":4,"energy":4,"reuse":true}}')
 on conflict(user_id,id) do nothing;
do $$
begin
 if (select count(*) from public.saved_plans)<>1 or (select count(*) from public.plan_feedback)<>1 then raise exception 'per-account UUID import failed'; end if;
 if (select count(*) from public.reset_personalization())<>1 then raise exception 'reset ownership incorrect'; end if;
 if (select user_id from public.profiles)<>'b0000000-0000-4000-8000-000000000002'::uuid then raise exception 'wrong reset identity'; end if;
end $$;
-- Deleting an owned plan cascades its feedback through the nested guard.
delete from public.saved_plans where id='c0000000-0000-4000-8000-000000000003';
do $$ begin
 if exists(select 1 from public.plan_feedback) then raise exception 'feedback cascade failed'; end if;
end $$;
reset role;
do $$
begin
 if (select count(*) from public.saved_plans where id='c0000000-0000-4000-8000-000000000003')<>1 then raise exception 'owner records corrupted'; end if;
 if (select count(*) from public.plan_feedback)<>1 then raise exception 'feedback relationship corrupted'; end if;
 if (select session->>'priorities' from public.saved_plans where user_id='a0000000-0000-4000-8000-000000000001')<>'ordinary save' then raise exception 'A plan changed during B import'; end if;
end $$;
set local role anon;
do $$
begin
 begin
  perform 1 from public.profiles;
  raise exception 'anonymous profile access allowed';
 exception when insufficient_privilege then null;
 end;
 begin
  perform 1 from public.saved_plans;
  raise exception 'anonymous plan access allowed';
 exception when insufficient_privilege then null;
 end;
 begin
  perform 1 from public.plan_feedback;
  raise exception 'anonymous feedback access allowed';
 exception when insufficient_privilege then null;
 end;
end $$;
reset role;
rollback;
