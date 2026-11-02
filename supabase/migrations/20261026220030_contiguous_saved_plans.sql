-- Saved activities must cover their block continuously, including rescued
-- fifteen-minute sessions. Replace validation without rewriting applied history.
create or replace function autopilot_private.session_valid(v jsonb, plan_id uuid)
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
   or x is null or y is null or x<>cursor_at or y<=x or y>b then return false; end if;
  ids:=array_append(ids,it->>'id');cursor_at:=y;
 end loop;
 if cursor_at<>b then return false; end if;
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
