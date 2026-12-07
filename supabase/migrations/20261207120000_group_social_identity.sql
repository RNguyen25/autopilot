-- Group member display identity is derived from the caller's own social profile.
-- Keep the private group_action implementation and enrich its input only here,
-- at the authenticated public boundary.
create or replace function public.group_action(payload jsonb)
returns jsonb language plpgsql volatile security invoker set search_path='' as $$
declare
 uid uuid := auth.uid();
 profile public.social_profiles;
begin
 if payload->>'action' in ('create','join') then
  select p.* into profile from public.social_profiles p where p.user_id=uid;
  if not found then raise exception 'Social profile required' using errcode='PT410'; end if;
  payload:=payload||jsonb_build_object('display_name',coalesce(nullif(btrim(profile.display_name),''),profile.handle));
 end if;
 return autopilot_private.group_action(payload);
end $$;
