-- Signed-in community posts are public to signed-in accounts. Personal plans,
-- preferences and check-ins remain in their separate owner-only tables.
begin;

create table public.social_profiles (
 user_id uuid primary key references auth.users(id) on delete cascade,
 handle text not null check (
  handle ~ '^[a-z0-9_][a-z0-9_.]{1,22}[a-z0-9_]$'
  and position('..' in handle)=0
 ),
 display_name text not null default '' check (
  length(display_name)<=60 and display_name !~ '[[:cntrl:]]'
 ),
 created_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp()
);
create unique index social_profiles_handle_lower on public.social_profiles(lower(handle));

create function autopilot_private.social_card_valid(v jsonb)
returns boolean language plpgsql immutable set search_path='' as $$
declare item jsonb; a integer; b integer;
begin
 if jsonb_typeof(v) is distinct from 'object'
  or (v-array['mode','date','minutes','total','done','items','start','end','blocks','current','fit'])<>'{}'::jsonb
  or not (v ?& array['mode','date','minutes','total','done','items'])
  or not autopilot_private.text_valid(v->'mode',1,20)
  or v->>'mode' not in ('lazy','focus','recovery','social','errands','active')
  or not autopilot_private.text_valid(v->'date',10,10)
  or v->>'date' !~ '^\d{4}-\d{2}-\d{2}$'
  or not autopilot_private.integer_valid(v->'minutes',15,1440)
  or not autopilot_private.integer_valid(v->'total',1,640)
  or not autopilot_private.integer_valid(v->'done',0,640)
  or (v->>'done')::integer>(v->>'total')::integer
  or jsonb_typeof(v->'items') is distinct from 'array'
  or jsonb_array_length(v->'items') not between 1 and 8 then return false; end if;
 if v ? 'start' or v ? 'end' then
  if not autopilot_private.text_valid(v->'start',5,5) or not autopilot_private.text_valid(v->'end',5,5) then return false; end if;
  a:=autopilot_private.minutes(v->>'start');b:=autopilot_private.minutes(v->>'end');
  if a is null or b is null or b<=a or b-a<>(v->>'minutes')::integer then return false; end if;
 end if;
 if v ? 'blocks' and not autopilot_private.integer_valid(v->'blocks',1,20) then return false; end if;
 if v ? 'current' and not autopilot_private.text_valid(v->'current',1,120) then return false; end if;
 if v ? 'fit' and not autopilot_private.integer_valid(v->'fit',1,5) then return false; end if;
 for item in select value from jsonb_array_elements(v->'items') loop
  if jsonb_typeof(item) is distinct from 'object'
   or (item-array['title','status'])<>'{}'::jsonb
   or not (item ?& array['title','status'])
   or not autopilot_private.text_valid(item->'title',1,120)
   or not autopilot_private.text_valid(item->'status',1,12)
   or item->>'status' not in ('pending','done','skipped') then return false; end if;
 end loop;
 return true;
exception when others then return false;
end $$;
revoke all on function autopilot_private.social_card_valid(jsonb) from public,anon;
grant execute on function autopilot_private.social_card_valid(jsonb) to authenticated;

create table public.social_posts (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references public.social_profiles(user_id) on delete cascade,
 kind text not null check (kind in ('block','day')),
 stage text not null check (stage in ('planned','progress','complete')),
 template text not null check (template in ('ticket','poster','checklist','stamp')),
 caption text not null default '' check (length(caption)<=2200),
 card jsonb not null check (autopilot_private.social_card_valid(card)),
 photo jsonb,
 created_at timestamptz not null default clock_timestamp(),
 constraint social_post_kind_card check (
  (kind='block' and card ?& array['start','end'] and not (card ? 'blocks'))
  or (kind='day' and card ? 'blocks' and not (card ?| array['start','end']))
 ),
 constraint social_post_photo_valid check (
  photo is null or (
   jsonb_typeof(photo)='object'
   and photo ?& array['path','width','height']
   and (photo-array['path','width','height'])='{}'::jsonb
   and autopilot_private.text_valid(photo->'path',1,512)
   and photo->>'path' ~ ('^' || user_id::text || '/[A-Za-z0-9._-]+$')
   and autopilot_private.integer_valid(photo->'width',1,1440)
   and autopilot_private.integer_valid(photo->'height',1,1440)
  )
 )
);
create index social_posts_feed on public.social_posts(created_at desc,id desc);
create index social_posts_author_feed on public.social_posts(user_id,created_at desc,id desc);

create table public.social_likes (
 post_id uuid not null references public.social_posts(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default clock_timestamp(),
 primary key(post_id,user_id)
);
create index social_likes_user_post on public.social_likes(user_id,post_id);

create table public.social_comments (
 id uuid primary key default gen_random_uuid(),
 post_id uuid not null references public.social_posts(id) on delete cascade,
 user_id uuid not null references public.social_profiles(user_id) on delete cascade,
 body text not null check (length(btrim(body)) between 1 and 1000 and body !~ '[[:cntrl:]]'),
 created_at timestamptz not null default clock_timestamp()
);
create index social_comments_post_order on public.social_comments(post_id,created_at,id);
create index social_comments_author on public.social_comments(user_id,created_at desc);

create table public.social_follows (
 follower_id uuid not null references public.social_profiles(user_id) on delete cascade,
 followee_id uuid not null references public.social_profiles(user_id) on delete cascade,
 created_at timestamptz not null default clock_timestamp(),
 primary key(follower_id,followee_id),
 constraint social_follows_no_self check (follower_id<>followee_id)
);
create index social_follows_followee on public.social_follows(followee_id,follower_id);

alter table public.social_profiles enable row level security;
alter table public.social_posts enable row level security;
alter table public.social_likes enable row level security;
alter table public.social_comments enable row level security;
alter table public.social_follows enable row level security;

revoke all on public.social_profiles,public.social_posts,public.social_likes,public.social_comments,public.social_follows from public,anon,authenticated;
grant select,insert,update on public.social_profiles to authenticated;
grant select,insert,delete on public.social_posts,public.social_likes,public.social_comments,public.social_follows to authenticated;

create policy social_profiles_read on public.social_profiles for select to authenticated using (true);
create policy social_profiles_insert_self on public.social_profiles for insert to authenticated
 with check (user_id=(select auth.uid()));
create policy social_profiles_update_self on public.social_profiles for update to authenticated
 using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));

create policy social_posts_read on public.social_posts for select to authenticated using (true);
create policy social_posts_insert_profiled on public.social_posts for insert to authenticated
 with check (user_id=(select auth.uid()));
create policy social_posts_delete_self on public.social_posts for delete to authenticated
 using (user_id=(select auth.uid()));

create policy social_likes_read on public.social_likes for select to authenticated using (true);
create policy social_likes_insert_self on public.social_likes for insert to authenticated
 with check (user_id=(select auth.uid()));
create policy social_likes_delete_self on public.social_likes for delete to authenticated
 using (user_id=(select auth.uid()));

create policy social_comments_read on public.social_comments for select to authenticated using (true);
create policy social_comments_insert_profiled on public.social_comments for insert to authenticated
 with check (user_id=(select auth.uid()));
create policy social_comments_delete_author_or_post_owner on public.social_comments for delete to authenticated
 using (user_id=(select auth.uid()) or exists (
  select 1 from public.social_posts p where p.id=post_id and p.user_id=(select auth.uid())
 ));

create policy social_follows_read on public.social_follows for select to authenticated using (true);
create policy social_follows_insert_self on public.social_follows for insert to authenticated
 with check (follower_id=(select auth.uid()) and follower_id<>followee_id);
create policy social_follows_delete_self on public.social_follows for delete to authenticated
 using (follower_id=(select auth.uid()));

-- A private bucket keeps feed photos inside the signed-in community. The API
-- stores paths and returns short-lived signed URLs when it reads a post.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('community-posts','community-posts',false,5242880,array['image/jpeg'])
on conflict (id) do update set public=excluded.public,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

create policy community_post_photos_read on storage.objects for select to authenticated
 using (bucket_id='community-posts');
create policy community_post_photos_upload on storage.objects for insert to authenticated
 with check (bucket_id='community-posts' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy community_post_photos_update on storage.objects for update to authenticated
 using (bucket_id='community-posts' and owner_id=(select auth.uid())::text and (storage.foldername(name))[1]=(select auth.uid())::text)
 with check (bucket_id='community-posts' and owner_id=(select auth.uid())::text and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy community_post_photos_delete on storage.objects for delete to authenticated
 using (bucket_id='community-posts' and owner_id=(select auth.uid())::text and (storage.foldername(name))[1]=(select auth.uid())::text);

commit;
