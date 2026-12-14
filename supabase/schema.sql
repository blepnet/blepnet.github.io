-- ============================================================================
-- BlepNet — Повний SQL-скрипт для Supabase SQL Editor
-- Українська фуррі-спільнота (PostgreSQL + Auth + Storage + RLS + Realtime)
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. ТАБЛИЦІ
-- ----------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null
    constraint profiles_username_format check (username ~ '^[a-z0-9._-]{3,20}$'),
  display_name text not null
    constraint profiles_display_name_len check (char_length(display_name) between 1 and 20),
  avatar_url text,
  banner_url text not null default '/src/assets/images/default_profile_banner_1796853146963.jpg',
  banner_color integer not null default 1
    constraint profiles_banner_color_positive check (banner_color >= 1 and banner_color <= 100),
  bio text not null default ''
    constraint profiles_bio_len check (char_length(bio) <= 200),
  links jsonb not null default '[]'::jsonb,
  birthday text
    constraint profiles_birthday_format check (
      birthday is null or birthday ~ '^(\d{4}|--)-\d{2}-\d{2}$'
    ),
  interests text[] not null default '{}',
  is_verified boolean not null default false,
  show_owner_badge boolean not null default true,
  role text not null default 'user'
    constraint profiles_role_check check (role in ('owner', 'moderator', 'user')),
  status text not null default 'active'
    constraint profiles_status_check check (status in ('active', 'muted', 'banned')),
  muted_until timestamptz,
  onboarding_completed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Безпечна міграція існуючої таблиці profiles
alter table public.profiles add column if not exists interests text[] not null default '{}';
alter table public.profiles add column if not exists show_owner_badge boolean not null default true;

do $$
declare
  banner_col_type text;
  bday_col_type text;
  r record;
begin
  select data_type into banner_col_type
  from information_schema.columns
  where table_schema = 'public' and table_name = 'profiles' and column_name = 'banner_color';

  if banner_col_type is null then
    alter table public.profiles add column banner_color integer not null default 1;
  elsif banner_col_type not in ('integer', 'smallint', 'bigint') then
    for r in
      select c.conname
      from pg_constraint c
      join pg_class t on t.oid = c.conrelid
      join pg_namespace n on n.oid = t.relnamespace
      where n.nspname = 'public'
        and t.relname = 'profiles'
        and c.contype = 'c'
        and pg_get_constraintdef(c.oid) ~* '\ybanner_color\y'
    loop
      execute format('alter table public.profiles drop constraint if exists %I', r.conname);
    end loop;

    alter table public.profiles alter column banner_color drop default;
    alter table public.profiles
      alter column banner_color type integer
      using (
        case lower(trim(banner_color::text))
          when 'sky' then 1
          when 'carpathian' then 2
          when 'sunset' then 3
          when 'indigo' then 4
          when 'berry' then 5
          when 'lavender' then 6
          when 'wheat' then 7
          when 'graphite' then 8
          else
            case
              when trim(banner_color::text) ~ '^\d{1,3}$' then
                case
                  when trim(banner_color::text)::int between 1 and 100
                    then trim(banner_color::text)::int
                  else 1
                end
              else 1
            end
        end
      );
    alter table public.profiles alter column banner_color set default 1;
    alter table public.profiles alter column banner_color set not null;
  end if;

  alter table public.profiles drop constraint if exists profiles_banner_color_positive;
  alter table public.profiles
    add constraint profiles_banner_color_positive check (banner_color >= 1 and banner_color <= 100);

  select data_type into bday_col_type
  from information_schema.columns
  where table_schema = 'public' and table_name = 'profiles' and column_name = 'birthday';

  if bday_col_type is null then
    alter table public.profiles add column birthday text;
  elsif bday_col_type <> 'text' then
    for r in
      select c.conname
      from pg_constraint c
      join pg_class t on t.oid = c.conrelid
      join pg_namespace n on n.oid = t.relnamespace
      where n.nspname = 'public'
        and t.relname = 'profiles'
        and c.contype = 'c'
        and pg_get_constraintdef(c.oid) ~* '\ybirthday\y'
    loop
      execute format('alter table public.profiles drop constraint if exists %I', r.conname);
    end loop;

    alter table public.profiles
      alter column birthday type text
      using (
        case
          when birthday is null then null
          when extract(year from birthday) = 4 then '---' || to_char(birthday, 'MM-DD')
          else to_char(birthday, 'YYYY-MM-DD')
        end
      );
  end if;

  update public.profiles
  set birthday = '-' || birthday
  where birthday ~ '^--\d{2}-\d{2}$';

  update public.profiles
  set birthday = null
  where birthday is not null
    and birthday !~ '^(\d{4}|--)-\d{2}-\d{2}$';

  alter table public.profiles drop constraint if exists profiles_birthday_format;
  alter table public.profiles
    add constraint profiles_birthday_format check (
      birthday is null or birthday ~ '^(\d{4}|--)-\d{2}-\d{2}$'
    );

  -- Оновлення правил нікнеймів (3-20, a-z0-9._-) та дисплей-неймів (1-20)
  alter table public.profiles drop constraint if exists profiles_username_format;
  alter table public.profiles drop constraint if exists profiles_display_name_len;

  update public.profiles
  set display_name = coalesce(nullif(left(trim(display_name), 20), ''), left(username, 20))
  where char_length(display_name) > 20 or char_length(trim(display_name)) = 0;

  update public.profiles
  set username = lower(username)
  where username <> lower(username);

  alter table public.profiles
    add constraint profiles_username_format check (username ~ '^[a-z0-9._-]{3,20}$');

  alter table public.profiles
    add constraint profiles_display_name_len check (char_length(display_name) between 1 and 20);
end $$;

create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  content text not null default ''
    constraint posts_content_len check (char_length(content) <= 500),
  hashtags text[] not null default '{}',
  is_sensitive boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.post_images (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  image_url text not null,
  storage_path text,
  position smallint not null default 0
    constraint post_images_pos_check check (position >= 0 and position < 5),
  created_at timestamptz not null default now()
);

do $$
declare
  pos_col_type text;
  r record;
begin
  select data_type into pos_col_type
  from information_schema.columns
  where table_schema = 'public' and table_name = 'post_images' and column_name = 'position';

  if pos_col_type is not null and pos_col_type not in ('smallint', 'integer', 'bigint') then
    for r in
      select c.conname
      from pg_constraint c
      join pg_class t on t.oid = c.conrelid
      join pg_namespace n on n.oid = t.relnamespace
      where n.nspname = 'public'
        and t.relname = 'post_images'
        and c.contype = 'c'
        and pg_get_constraintdef(c.oid) ~* '\yposition\y'
    loop
      execute format('alter table public.post_images drop constraint if exists %I', r.conname);
    end loop;

    alter table public.post_images alter column position drop default;
    alter table public.post_images
      alter column position type smallint
      using (
        case
          when trim(position::text) ~ '^\d{1,2}$' then
            case
              when trim(position::text)::int between 0 and 4
                then trim(position::text)::smallint
              else 0::smallint
            end
          else 0::smallint
        end
      );
    alter table public.post_images alter column position set default 0;
    alter table public.post_images alter column position set not null;
    alter table public.post_images drop constraint if exists post_images_pos_check;
    alter table public.post_images
      add constraint post_images_pos_check check (position >= 0 and position < 5);
  end if;
end $$;

create table if not exists public.likes (
  user_id uuid not null references public.profiles(id) on delete cascade,
  post_id uuid not null references public.posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);

create table if not exists public.reposts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  post_id uuid not null references public.posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, post_id)
);

create table if not exists public.bookmarks (
  user_id uuid not null references public.profiles(id) on delete cascade,
  post_id uuid not null references public.posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);

create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  parent_id uuid references public.comments(id) on delete cascade,
  content text not null default '',
  sticker_id text,
  sticker_url text,
  created_at timestamptz not null default now(),
  constraint comments_content_len check (
    char_length(content) <= 500
    and (
      char_length(trim(content)) >= 1
      or (sticker_id is not null and sticker_url is not null)
    )
  )
);

alter table public.comments add column if not exists sticker_id text;
alter table public.comments add column if not exists sticker_url text;
alter table public.comments drop constraint if exists comments_content_len;
alter table public.comments
  add constraint comments_content_len check (
    char_length(content) <= 500
    and (
      char_length(trim(content)) >= 1
      or (sticker_id is not null and sticker_url is not null)
    )
  );

create table if not exists public.comment_reactions (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  comment_id uuid not null references public.comments(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null
    constraint comment_reactions_emoji_len check (char_length(emoji) between 1 and 16),
  created_at timestamptz not null default now(),
  unique (comment_id, user_id, emoji)
);

alter table public.comment_reactions replica identity full;

create table if not exists public.follows (
  follower_id uuid not null references public.profiles(id) on delete cascade,
  following_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, following_id),
  constraint follows_no_self check (follower_id <> following_id)
);

create table if not exists public.stories (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  image_url text not null,
  storage_path text,
  caption text not null default ''
    constraint stories_caption_len check (char_length(caption) <= 140),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours')
);

create table if not exists public.story_views (
  story_id uuid not null references public.stories(id) on delete cascade,
  viewer_id uuid not null references public.profiles(id) on delete cascade,
  viewed_at timestamptz not null default now(),
  primary key (story_id, viewer_id)
);

create table if not exists public.story_likes (
  story_id uuid not null references public.stories(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (story_id, user_id)
);

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  participant_one uuid not null references public.profiles(id) on delete cascade,
  participant_two uuid not null references public.profiles(id) on delete cascade,
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint conversations_ordered_pair check (participant_one < participant_two),
  unique (participant_one, participant_two)
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  content text not null default '',
  sticker_id text,
  sticker_url text,
  reply_to_id uuid references public.messages(id) on delete set null,
  edited_at timestamptz,
  is_read boolean not null default false,
  created_at timestamptz not null default now(),
  constraint messages_content_len check (
    char_length(content) <= 2000
    and (
      char_length(trim(content)) >= 1
      or (sticker_id is not null and sticker_url is not null)
    )
  )
);

alter table public.messages add column if not exists reply_to_id uuid references public.messages(id) on delete set null;
alter table public.messages add column if not exists edited_at timestamptz;
alter table public.messages add column if not exists sticker_id text;
alter table public.messages add column if not exists sticker_url text;
alter table public.messages drop constraint if exists messages_content_len;
alter table public.messages
  add constraint messages_content_len check (
    char_length(content) <= 2000
    and (
      char_length(trim(content)) >= 1
      or (sticker_id is not null and sticker_url is not null)
    )
  );
alter table public.messages replica identity full;

create table if not exists public.message_reactions (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null
    constraint message_reactions_emoji_len check (char_length(emoji) between 1 and 16),
  created_at timestamptz not null default now(),
  unique (message_id, user_id)
);

alter table public.message_reactions replica identity full;

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  actor_id uuid not null references public.profiles(id) on delete cascade,
  type text not null
    constraint notifications_type_check check (type in ('like', 'repost', 'comment', 'follow', 'message')),
  post_id uuid references public.posts(id) on delete cascade,
  comment_id uuid references public.comments(id) on delete cascade,
  message_preview text,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.notifications replica identity full;

create table if not exists public.user_settings (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  preferences jsonb not null default '{}'::jsonb,
  dm_last_seen_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.user_settings replica identity full;

create table if not exists public.user_activity (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  last_active_at timestamptz not null default now()
);

create table if not exists public.user_restrictions (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  status text not null default 'active'
    constraint user_restrictions_status_check check (status in ('active', 'muted', 'banned')),
  muted_until timestamptz,
  reason text,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.user_restrictions replica identity full;

-- Міграція існуючих мутів та банів із таблиці profiles у user_restrictions
insert into public.user_restrictions (user_id, status, muted_until, updated_at)
select id, status, muted_until, now()
from public.profiles
where status in ('muted', 'banned')
on conflict (user_id) do update set
  status = excluded.status,
  muted_until = excluded.muted_until,
  updated_at = now();

-- Індекси для продуктивності
create index if not exists idx_posts_created_at on public.posts (created_at desc);
create index if not exists idx_posts_author_id on public.posts (author_id, created_at desc);
create index if not exists idx_posts_hashtags on public.posts using gin (hashtags);
create index if not exists idx_post_images_post_pos on public.post_images (post_id, position);
create index if not exists idx_comments_post_created on public.comments (post_id, created_at asc);
create index if not exists idx_reposts_created on public.reposts (created_at desc);
create index if not exists idx_reposts_user_created on public.reposts (user_id, created_at desc);
create index if not exists idx_follows_following on public.follows (following_id);
create index if not exists idx_stories_expires on public.stories (expires_at desc);
create index if not exists idx_story_views_viewer on public.story_views (viewer_id, viewed_at desc);
create index if not exists idx_story_views_story_viewed on public.story_views (story_id, viewed_at desc);
create index if not exists idx_story_likes_story on public.story_likes (story_id);
create index if not exists idx_messages_conv_created on public.messages (conversation_id, created_at asc);
create index if not exists idx_message_reactions_conv_msg on public.message_reactions (conversation_id, message_id);
create index if not exists idx_conversations_last_msg on public.conversations (last_message_at desc);
create index if not exists idx_notifications_recipient on public.notifications (recipient_id, created_at desc);
create index if not exists idx_notifications_unread on public.notifications (recipient_id, is_read) where is_read = false;
create index if not exists idx_user_restrictions_status on public.user_restrictions (status, muted_until);

create index if not exists idx_comment_reactions_post_comment on public.comment_reactions (post_id, comment_id);

-- Теми спільноти (метадані в БД + .css файли у Storage bucket 'themes')
create table if not exists public.community_themes (
  id uuid primary key default gen_random_uuid(),
  name text not null
    constraint community_themes_name_len check (char_length(trim(name)) between 1 and 60),
  description text not null default ''
    constraint community_themes_desc_len check (char_length(description) <= 160),
  author_name text not null default 'BlepNet'
    constraint community_themes_author_len check (char_length(trim(author_name)) between 1 and 40),
  base_mode text not null default 'light'
    constraint community_themes_mode_check check (base_mode in ('light', 'dark', 'system')),
  accent_color text not null default '#0EA5E9'
    constraint community_themes_accent_hex check (accent_color ~ '^#[0-9a-fA-F]{6}$'),
  css_url text not null,
  storage_path text not null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_community_themes_created_at
  on public.community_themes (created_at desc);

-- Система стікерів спільноти (паки, окремі стікери та колекція користувача)
create table if not exists public.sticker_packs (
  id uuid primary key default gen_random_uuid(),
  name text not null
    constraint sticker_packs_name_len check (char_length(trim(name)) between 1 and 60),
  slug text
    constraint sticker_packs_slug_format check (slug is null or slug ~ '^[a-z0-9_-]{2,60}$'),
  cover_url text,
  cover_storage_path text,
  is_builtin boolean not null default false,
  is_published boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.sticker_packs add column if not exists slug text;
alter table public.sticker_packs add column if not exists is_builtin boolean not null default false;
alter table public.sticker_packs add column if not exists is_published boolean not null default false;
alter table public.sticker_packs drop constraint if exists sticker_packs_slug_format;
alter table public.sticker_packs
  add constraint sticker_packs_slug_format check (slug is null or slug ~ '^[a-z0-9_-]{2,60}$');

create table if not exists public.stickers (
  id uuid primary key default gen_random_uuid(),
  pack_id uuid not null references public.sticker_packs(id) on delete cascade,
  image_url text not null,
  storage_path text not null,
  mime_type text not null default 'image/webp',
  is_animated boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.user_sticker_packs (
  user_id uuid not null references public.profiles(id) on delete cascade,
  pack_id uuid not null references public.sticker_packs(id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (user_id, pack_id)
);

create index if not exists idx_sticker_packs_created_at
  on public.sticker_packs (created_at desc);
create index if not exists idx_sticker_packs_published
  on public.sticker_packs (is_published, is_builtin, created_at desc);
create unique index if not exists idx_sticker_packs_slug_unique
  on public.sticker_packs (lower(slug))
  where slug is not null;
create index if not exists idx_stickers_pack_sort
  on public.stickers (pack_id, sort_order asc, created_at asc);
create index if not exists idx_user_sticker_packs_user
  on public.user_sticker_packs (user_id, added_at desc);

-- DayGrid прихований трекер активності (інтеграція без UI на сайті)
create table if not exists public.daygrid_trackers (
  id text primary key,
  title text not null,
  unit text not null default '',
  color text not null default 'green'
    constraint daygrid_trackers_color_check check (color in ('green', 'cyan', 'purple', 'orange', 'rose')),
  thresholds jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.daygrid_entries (
  id bigserial primary key,
  tracker_id text not null references public.daygrid_trackers(id) on delete cascade,
  entry_date date not null,
  value numeric not null check (value >= 0),
  updated_at timestamptz not null default now(),
  unique (tracker_id, entry_date)
);

create table if not exists public.daygrid_bindings (
  id text primary key,
  tracker_id text not null references public.daygrid_trackers(id) on delete cascade,
  source_name text not null,
  source_type text not null default 'api_requests'
    constraint daygrid_bindings_source_type_check check (
      source_type in ('api_requests', 'webhook_events', 'git_commits', 'custom_source')
    ),
  unit_label text not null default '',
  aggregation_mode text not null default 'daily_sum'
    constraint daygrid_bindings_mode_check check (
      aggregation_mode in ('increment_event', 'daily_sum', 'daily_max')
    ),
  enabled boolean not null default true,
  color_thresholds jsonb,
  last_event_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.daygrid_api_logs (
  id bigserial primary key,
  tracker_id text not null references public.daygrid_trackers(id) on delete cascade,
  binding_id text references public.daygrid_bindings(id) on delete set null,
  event_date date not null default (timezone('Europe/Kyiv', now()))::date,
  amount numeric not null default 1,
  endpoint text,
  method text,
  status_code integer,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_daygrid_entries_date
  on public.daygrid_entries (entry_date);

create index if not exists idx_daygrid_entries_tracker_date
  on public.daygrid_entries (tracker_id, entry_date desc);

create index if not exists idx_daygrid_bindings_tracker
  on public.daygrid_bindings (tracker_id) where enabled = true;

create index if not exists idx_daygrid_api_logs_event_date
  on public.daygrid_api_logs (tracker_id, event_date desc);

create index if not exists idx_daygrid_api_logs_created_at
  on public.daygrid_api_logs (created_at desc);

insert into public.daygrid_trackers (id, title, unit, color, thresholds)
values
  ('blepnet-api-requests', 'BlepNet API Запити', 'запитів', 'cyan', '[5, 20, 50, 100]'::jsonb),
  ('blepnet-api-latency', 'BlepNet Пікова затримка API', 'мс', 'orange', '[50, 150, 400, 1000]'::jsonb),
  ('blepnet-community-posts', 'BlepNet Пости та історії', 'публікацій', 'green', '[1, 5, 15, 30]'::jsonb),
  ('blepnet-community-activity', 'BlepNet Взаємодії спільноти', 'подій', 'purple', '[5, 25, 75, 150]'::jsonb),
  ('blepnet-new-users', 'BlepNet Нові учасники', 'акаунтів', 'rose', '[1, 3, 10, 25]'::jsonb)
on conflict (id) do nothing;

insert into public.daygrid_bindings (
  id, tracker_id, source_name, source_type, unit_label, aggregation_mode, enabled, color_thresholds
)
values
  ('blepnet-api-http', 'blepnet-api-requests', 'Express /api/* HTTP', 'api_requests', 'запитів', 'increment_event', true, '[5, 20, 50, 100]'::jsonb),
  ('blepnet-api-max-latency', 'blepnet-api-latency', 'Express /api/* Max Latency', 'api_requests', 'мс', 'daily_max', true, '[50, 150, 400, 1000]'::jsonb),
  ('blepnet-posts-stream', 'blepnet-community-posts', 'Пости та історії БД', 'custom_source', 'публікацій', 'increment_event', true, '[1, 5, 15, 30]'::jsonb),
  ('blepnet-activity-stream', 'blepnet-community-activity', 'Коментарі, лайки, репости, DM', 'custom_source', 'подій', 'increment_event', true, '[5, 25, 75, 150]'::jsonb),
  ('blepnet-signups', 'blepnet-new-users', 'Реєстрації акаунтів', 'custom_source', 'акаунтів', 'increment_event', true, '[1, 3, 10, 25]'::jsonb)
on conflict (id) do nothing;

-- ----------------------------------------------------------------------------
-- 2. ФУНКЦІЇ БЕЗПЕКИ ТА ПЕРЕВІРКИ РОЛЕЙ
-- ----------------------------------------------------------------------------

create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid();
$$;

create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'owner'
  );
$$;

create or replace function public.is_moderator_or_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('owner', 'moderator')
  );
$$;

create or replace function public.is_user_banned(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_restrictions
    where user_id = uid and status = 'banned'
  );
$$;

create or replace function public.is_user_muted(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_restrictions
    where user_id = uid
      and status = 'muted'
      and (muted_until is null or muted_until > now())
  );
$$;

create or replace function public.can_write_content()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null
    and not public.is_user_banned(auth.uid())
    and not public.is_user_muted(auth.uid());
$$;

create or replace function public.can_interact()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null
    and not public.is_user_banned(auth.uid());
$$;

create or replace function public.user_allows_dm(owner_id uuid, other_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  prefs jsonb;
  mode text;
begin
  if owner_id is null or other_id is null or owner_id = other_id then
    return false;
  end if;

  select preferences into prefs
  from public.user_settings
  where user_id = owner_id;

  mode := coalesce(prefs->>'dmPrivacyMode', 'all');

  if mode = 'none' then
    return exists (
      select 1
      from jsonb_array_elements_text(coalesce(prefs->'dmAllowlist', '[]'::jsonb)) as x(val)
      where x.val = other_id::text
    );
  end if;

  return not exists (
    select 1
    from jsonb_array_elements_text(coalesce(prefs->'dmBlocklist', '[]'::jsonb)) as x(val)
    where x.val = other_id::text
  );
end;
$$;

create or replace function public.can_dm_pair(user_a uuid, user_b uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select user_a is not null
    and user_b is not null
    and user_a <> user_b
    and public.user_allows_dm(user_a, user_b)
    and public.user_allows_dm(user_b, user_a);
$$;

create or replace function public.get_dm_access_status(target_user_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  viewer_id uuid := auth.uid();
  my_prefs jsonb;
  my_mode text;
begin
  if viewer_id is null or target_user_id is null or viewer_id = target_user_id then
    return jsonb_build_object('allowed', false, 'reason', 'Недоступно.');
  end if;

  if not public.user_allows_dm(viewer_id, target_user_id) then
    select preferences into my_prefs
    from public.user_settings
    where user_id = viewer_id;

    my_mode := coalesce(my_prefs->>'dmPrivacyMode', 'all');
    if my_mode = 'none' then
      return jsonb_build_object(
        'allowed', false,
        'reason', 'У ваших налаштуваннях ЛС заборонено (додайте користувача до білого списку, щоб писати).'
      );
    end if;

    return jsonb_build_object(
      'allowed', false,
      'reason', 'Ви заборонили особисті повідомлення з цим користувачем (у чорному списку).'
    );
  end if;

  if not public.user_allows_dm(target_user_id, viewer_id) then
    return jsonb_build_object(
      'allowed', false,
      'reason', 'Користувач обмежив доступ до особистих повідомлень.'
    );
  end if;

  return jsonb_build_object('allowed', true, 'reason', null);
end;
$$;

create or replace function public.get_dm_access_map(target_ids uuid[])
returns table(user_id uuid, allowed boolean, blocked_by_me boolean, blocked_by_other boolean)
language sql
stable
security definer
set search_path = public
as $$
  select
    t.uid as user_id,
    (
      auth.uid() is not null
      and t.uid <> auth.uid()
      and public.user_allows_dm(auth.uid(), t.uid)
      and public.user_allows_dm(t.uid, auth.uid())
    ) as allowed,
    (
      auth.uid() is not null
      and not public.user_allows_dm(auth.uid(), t.uid)
    ) as blocked_by_me,
    (
      auth.uid() is not null
      and not public.user_allows_dm(t.uid, auth.uid())
    ) as blocked_by_other
  from unnest(coalesce(target_ids, array[]::uuid[])) as t(uid);
$$;

create or replace function public.get_story_viewers(target_story_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  viewer_uid uuid := auth.uid();
  story_author uuid;
  cutoff timestamptz := now() - interval '7 days';
  total_views int := 0;
  is_filtered boolean := false;
  viewers_json jsonb := '[]'::jsonb;
begin
  if viewer_uid is null or target_story_id is null then
    return jsonb_build_object(
      'total_count', 0,
      'filtered_by_follows', false,
      'viewers', '[]'::jsonb
    );
  end if;

  select s.author_id into story_author
  from public.stories s
  where s.id = target_story_id;

  -- Список переглядів доступний виключно власнику історії
  if story_author is null or story_author <> viewer_uid then
    return jsonb_build_object(
      'total_count', 0,
      'filtered_by_follows', false,
      'viewers', '[]'::jsonb
    );
  end if;

  select count(*)::int into total_views
  from public.story_views sv
  join public.profiles p on p.id = sv.viewer_id
  where sv.story_id = target_story_id
    and sv.viewer_id <> story_author
    and sv.viewed_at >= cutoff;

  if total_views > 100 then
    is_filtered := true;
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'viewed_at', t.viewed_at,
          'viewer', to_jsonb(t.profile_row)
        )
        order by t.viewed_at desc
      ),
      '[]'::jsonb
    )
    into viewers_json
    from (
      select sv.viewed_at, p as profile_row
      from public.story_views sv
      join public.profiles p on p.id = sv.viewer_id
      where sv.story_id = target_story_id
        and sv.viewer_id <> story_author
        and sv.viewed_at >= cutoff
        and exists (
          select 1 from public.follows f
          where (f.follower_id = story_author and f.following_id = sv.viewer_id)
             or (f.following_id = story_author and f.follower_id = sv.viewer_id)
        )
      order by sv.viewed_at desc
      limit 1000
    ) t;
  else
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'viewed_at', t.viewed_at,
          'viewer', to_jsonb(t.profile_row)
        )
        order by t.viewed_at desc
      ),
      '[]'::jsonb
    )
    into viewers_json
    from (
      select sv.viewed_at, p as profile_row
      from public.story_views sv
      join public.profiles p on p.id = sv.viewer_id
      where sv.story_id = target_story_id
        and sv.viewer_id <> story_author
        and sv.viewed_at >= cutoff
      order by sv.viewed_at desc
      limit 100
    ) t;
  end if;

  return jsonb_build_object(
    'total_count', total_views,
    'filtered_by_follows', is_filtered,
    'viewers', viewers_json
  );
end;
$$;

create or replace function public.get_trending_hashtags(limit_count int default 8)
returns table(tag text, post_count bigint)
language sql
stable
security definer
set search_path = public
as $$
  select lower(h) as tag, count(*)::bigint as post_count
  from public.posts, unnest(hashtags) as h
  where created_at > now() - interval '30 days'
  group by lower(h)
  order by post_count desc, tag asc
  limit limit_count;
$$;

-- ----------------------------------------------------------------------------
-- 3. ТРИГЕРИ (АВТО-ПРОФІЛЬ, ЗАХИСТ РОЛЕЙ/СТАТУСІВ, ПОВІДОМЛЕННЯ, СПОВІЩЕННЯ)
-- ----------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  raw_username text;
  clean_username text;
  final_username text;
  final_display_name text;
  assigned_role text := 'user';
  assigned_verified boolean := false;
  avatar_candidate text;
begin
  raw_username := lower(coalesce(new.raw_user_meta_data->>'username', ''));
  clean_username := regexp_replace(raw_username, '[^a-z0-9._-]', '', 'g');

  if char_length(clean_username) >= 3
     and char_length(clean_username) <= 20
     and not exists (select 1 from public.profiles where username = clean_username) then
    final_username := clean_username;
  else
    final_username := 'blep_' || left(replace(new.id::text, '-', ''), 8);
  end if;

  final_display_name := coalesce(
    nullif(trim(new.raw_user_meta_data->>'display_name'), ''),
    nullif(trim(new.raw_user_meta_data->>'full_name'), ''),
    nullif(trim(new.raw_user_meta_data->>'name'), ''),
    final_username
  );
  final_display_name := left(final_display_name, 20);

  avatar_candidate := coalesce(
    nullif(trim(new.raw_user_meta_data->>'avatar_url'), ''),
    nullif(trim(new.raw_user_meta_data->>'picture'), '')
  );

  if final_username = 'giefn'
     and not exists (select 1 from public.profiles where role = 'owner') then
    assigned_role := 'owner';
    assigned_verified := true;
  end if;

  insert into public.profiles (
    id,
    username,
    display_name,
    avatar_url,
    role,
    is_verified,
    show_owner_badge,
    onboarding_completed
  )
  values (
    new.id,
    final_username,
    final_display_name,
    avatar_candidate,
    assigned_role,
    assigned_verified,
    true,
    false
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.protect_profile_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  actor_id uuid := auth.uid();
  actor_role text;
begin
  new.updated_at := now();

  -- Дозволити прямі міграції з SQL Editor / service_role
  if actor_id is null then
    return new;
  end if;

  -- Заборонити користувачам змінювати завантажений банер (використовується banner_color)
  new.banner_url := old.banner_url;

  -- Авто-нормалізація невалідного banner_color на 1 (дефолтний блакитний)
  -- Безпечно для обох типів колонки (integer і застарілий text)
  if new.banner_color is null
     or (
       case
         when trim(new.banner_color::text) ~ '^\d{1,3}$'
           then trim(new.banner_color::text)::int
         else 0
       end
     ) not between 1 and 100 then
    new.banner_color := '1';
  end if;

  select role into actor_role from public.profiles where id = actor_id;

  -- Редагування власного профілю
  if actor_id = old.id then
    if public.is_user_banned(old.id) and actor_role <> 'owner' then
      raise exception 'Акаунт у режимі «тільки читання» (заблоковано). Редагування профілю заборонено.';
    end if;

    -- Авто-призначення owner, якщо під час онбордингу обрано username = giefn
    if old.onboarding_completed = false
       and new.username = 'giefn'
       and not exists (select 1 from public.profiles where role = 'owner' and id <> old.id) then
      new.role := 'owner';
      new.is_verified := true;
      return new;
    end if;

    if actor_role <> 'owner' then
      if new.role is distinct from old.role
         or new.is_verified is distinct from old.is_verified
         or new.status is distinct from old.status
         or new.muted_until is distinct from old.muted_until
         or new.show_owner_badge is distinct from old.show_owner_badge then
        raise exception 'Недостатньо прав для зміни ролі, верифікації або статусу.';
      end if;
    else
      if new.role <> 'owner' or public.is_user_banned(old.id) then
        raise exception 'Власник не може понизити або заблокувати власний акаунт.';
      end if;
    end if;

    return new;
  end if;

  -- Модерація інших профілів
  if actor_role = 'owner' then
    if new.id <> old.id then
      raise exception 'Неможливо змінити ID користувача.';
    end if;
    if old.role = 'owner' then
      raise exception 'Неможливо змінювати профіль іншого власника.';
    end if;
    if new.role = 'owner' then
      raise exception 'Роль власника не можна передати через клієнт.';
    end if;
    return new;
  elsif actor_role = 'moderator' then
    if old.role in ('owner', 'moderator') then
      raise exception 'Модератор не може змінювати статус іншого модератора або власника.';
    end if;
    if new.role is distinct from old.role
       or new.is_verified is distinct from old.is_verified
       or new.show_owner_badge is distinct from old.show_owner_badge
       or new.username is distinct from old.username
       or new.display_name is distinct from old.display_name
       or new.bio is distinct from old.bio
       or new.links is distinct from old.links
       or new.birthday is distinct from old.birthday
       or new.interests is distinct from old.interests
       or new.banner_color is distinct from old.banner_color
       or new.avatar_url is distinct from old.avatar_url then
      raise exception 'Модератор може змінювати лише статус муту звичайного користувача.';
    end if;
    if new.status not in ('active', 'muted') then
      raise exception 'Модератор може видавати лише мут або знімати його (бан доступний лише власнику).';
    end if;
    return new;
  else
    raise exception 'Доступ заборонено.';
  end if;
end;
$$;

drop trigger if exists on_profile_before_update on public.profiles;
create trigger on_profile_before_update
  before update on public.profiles
  for each row execute function public.protect_profile_columns();

create or replace function public.protect_message_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  actor_id uuid := auth.uid();
begin
  if actor_id is null then
    return new;
  end if;

  if actor_id = old.sender_id then
    -- Відправник може редагувати лише текст повідомлення (якщо не забанений/не в муті)
    if not public.can_write_content() then
      raise exception 'Редагування повідомлень обмежено.';
    end if;
    new.conversation_id := old.conversation_id;
    new.sender_id := old.sender_id;
    new.reply_to_id := old.reply_to_id;
    new.sticker_id := old.sticker_id;
    new.sticker_url := old.sticker_url;
    new.created_at := old.created_at;
    new.is_read := old.is_read;
    if new.content is distinct from old.content then
      new.edited_at := now();
    end if;
    return new;
  else
    -- Отримувач може змінювати лише статус прочитання is_read
    if public.is_user_banned(actor_id) then
      raise exception 'Акаунт у режимі тільки читання.';
    end if;
    if new.content is distinct from old.content
       or new.edited_at is distinct from old.edited_at
       or new.reply_to_id is distinct from old.reply_to_id
       or new.sticker_id is distinct from old.sticker_id
       or new.sticker_url is distinct from old.sticker_url
       or new.sender_id is distinct from old.sender_id
       or new.conversation_id is distinct from old.conversation_id
       or new.created_at is distinct from old.created_at then
      raise exception 'Отримувач може змінювати лише статус прочитання повідомлення.';
    end if;
    return new;
  end if;
end;
$$;

drop trigger if exists on_message_before_update on public.messages;
create trigger on_message_before_update
  before update on public.messages
  for each row execute function public.protect_message_update();

create or replace function public.update_conversation_last_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.conversations
  set last_message_at = new.created_at
  where id = new.conversation_id;
  return new;
end;
$$;

drop trigger if exists on_message_inserted on public.messages;
create trigger on_message_inserted
  after insert on public.messages
  for each row execute function public.update_conversation_last_message();

-- Авто-створення сповіщень
create or replace function public.notify_on_like()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  post_author uuid;
begin
  select author_id into post_author from public.posts where id = new.post_id;
  if post_author is not null and post_author <> new.user_id then
    insert into public.notifications (recipient_id, actor_id, type, post_id)
    values (post_author, new.user_id, 'like', new.post_id);
  end if;
  return new;
end;
$$;

drop trigger if exists on_like_notify on public.likes;
create trigger on_like_notify
  after insert on public.likes
  for each row execute function public.notify_on_like();

create or replace function public.notify_on_repost()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  post_author uuid;
begin
  select author_id into post_author from public.posts where id = new.post_id;
  if post_author is not null and post_author <> new.user_id then
    insert into public.notifications (recipient_id, actor_id, type, post_id)
    values (post_author, new.user_id, 'repost', new.post_id);
  end if;
  return new;
end;
$$;

drop trigger if exists on_repost_notify on public.reposts;
create trigger on_repost_notify
  after insert on public.reposts
  for each row execute function public.notify_on_repost();

create or replace function public.notify_on_comment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  post_author uuid;
  parent_author uuid;
  preview_text text;
begin
  preview_text := case
    when char_length(trim(coalesce(new.content, ''))) > 0 then left(new.content, 120)
    when new.sticker_id is not null then '[Стікер]'
    else ''
  end;

  select author_id into post_author from public.posts where id = new.post_id;
  if post_author is not null and post_author <> new.author_id then
    insert into public.notifications (recipient_id, actor_id, type, post_id, comment_id, message_preview)
    values (post_author, new.author_id, 'comment', new.post_id, new.id, preview_text);
  end if;

  if new.parent_id is not null then
    select author_id into parent_author from public.comments where id = new.parent_id;
    if parent_author is not null
       and parent_author <> new.author_id
       and parent_author is distinct from post_author then
      insert into public.notifications (recipient_id, actor_id, type, post_id, comment_id, message_preview)
      values (parent_author, new.author_id, 'comment', new.post_id, new.id, preview_text);
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists on_comment_notify on public.comments;
create trigger on_comment_notify
  after insert on public.comments
  for each row execute function public.notify_on_comment();

create or replace function public.notify_on_follow()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.following_id <> new.follower_id then
    insert into public.notifications (recipient_id, actor_id, type)
    values (new.following_id, new.follower_id, 'follow');
  end if;
  return new;
end;
$$;

drop trigger if exists on_follow_notify on public.follows;
create trigger on_follow_notify
  after insert on public.follows
  for each row execute function public.notify_on_follow();

create or replace function public.notify_on_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  recipient uuid;
  preview_text text;
begin
  preview_text := case
    when char_length(trim(coalesce(new.content, ''))) > 0 then left(new.content, 120)
    when new.sticker_id is not null then '[Стікер]'
    else ''
  end;

  select case
    when c.participant_one = new.sender_id then c.participant_two
    else c.participant_one
  end into recipient
  from public.conversations c
  where c.id = new.conversation_id;

  if recipient is not null and recipient <> new.sender_id then
    insert into public.notifications (recipient_id, actor_id, type, message_preview)
    values (recipient, new.sender_id, 'message', preview_text);
  end if;
  return new;
end;
$$;

drop trigger if exists on_message_notify on public.messages;
create trigger on_message_notify
  after insert on public.messages
  for each row execute function public.notify_on_message();

create or replace function public.protect_user_restriction_changes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  actor_id uuid := auth.uid();
  actor_role text;
  target_role text;
begin
  -- Дозволити прямі міграції з SQL Editor / service_role або каскадне видалення власного акаунта
  if actor_id is null or (tg_op = 'DELETE' and current_setting('app.deleting_account', true) = '1') then
    if tg_op = 'DELETE' then
      return old;
    end if;
    new.updated_at := now();
    return new;
  end if;

  select role into actor_role from public.profiles where id = actor_id;
  if actor_role not in ('owner', 'moderator') then
    raise exception 'Недостатньо прав для керування обмеженнями користувачів.';
  end if;

  if tg_op = 'DELETE' then
    if actor_id = old.user_id then
      raise exception 'Неможливо змінювати власні обмеження.';
    end if;
    select role into target_role from public.profiles where id = old.user_id;
    if target_role = 'owner' then
      raise exception 'Неможливо змінювати статус власника.';
    end if;
    if actor_role = 'moderator' and (target_role = 'moderator' or old.status = 'banned') then
      raise exception 'Модератор не може знімати бан або змінювати статус іншого модератора.';
    end if;
    return old;
  end if;

  if actor_id = new.user_id then
    raise exception 'Неможливо видати або зняти обмеження самому собі.';
  end if;

  select role into target_role from public.profiles where id = new.user_id;
  if target_role is null then
    raise exception 'Користувача не знайдено.';
  end if;
  if target_role = 'owner' then
    raise exception 'Неможливо накласти обмеження на власника.';
  end if;

  if actor_role = 'moderator' then
    if target_role in ('owner', 'moderator') then
      raise exception 'Модератор не може обмежувати іншого модератора або власника.';
    end if;
    if new.status not in ('active', 'muted') then
      raise exception 'Модератор може видавати лише мут або знімати його (бан доступний лише власнику).';
    end if;
  end if;

  if new.status in ('active', 'banned') then
    new.muted_until := null;
  end if;

  new.updated_by := actor_id;
  new.updated_at := now();
  if tg_op = 'INSERT' and new.created_at is null then
    new.created_at := now();
  end if;

  return new;
end;
$$;

drop trigger if exists on_user_restriction_before_write on public.user_restrictions;
create trigger on_user_restriction_before_write
  before insert or update or delete on public.user_restrictions
  for each row execute function public.protect_user_restriction_changes();

-- ----------------------------------------------------------------------------
-- 4. ROW LEVEL SECURITY (RLS) ПОЛІТИКИ
-- ----------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.posts enable row level security;
alter table public.post_images enable row level security;
alter table public.likes enable row level security;
alter table public.reposts enable row level security;
alter table public.bookmarks enable row level security;
alter table public.comments enable row level security;
alter table public.follows enable row level security;
alter table public.stories enable row level security;
alter table public.story_views enable row level security;
alter table public.story_likes enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.message_reactions enable row level security;
alter table public.notifications enable row level security;
alter table public.user_settings enable row level security;
alter table public.user_activity enable row level security;
alter table public.user_restrictions enable row level security;

-- PROFILES
drop policy if exists "Profiles are viewable by everyone" on public.profiles;
create policy "Profiles are viewable by everyone"
  on public.profiles for select
  using (true);

drop policy if exists "Users can update own profile unless banned, mods/owner can moderate" on public.profiles;
create policy "Users can update own profile unless banned, mods/owner can moderate"
  on public.profiles for update
  using (
    (auth.uid() = id and not public.is_user_banned(auth.uid()))
    or public.is_moderator_or_owner()
  )
  with check (
    (auth.uid() = id and not public.is_user_banned(auth.uid()))
    or public.is_moderator_or_owner()
  );

-- POSTS
drop policy if exists "Posts are viewable by everyone" on public.posts;
create policy "Posts are viewable by everyone"
  on public.posts for select
  using (true);

drop policy if exists "Active users can create posts" on public.posts;
create policy "Active users can create posts"
  on public.posts for insert
  with check (auth.uid() = author_id and public.can_write_content());

drop policy if exists "Author or mods/owner can delete posts" on public.posts;
create policy "Author or mods/owner can delete posts"
  on public.posts for delete
  using (
    (auth.uid() = author_id and not public.is_user_banned(auth.uid()))
    or public.is_moderator_or_owner()
  );

-- POST IMAGES
drop policy if exists "Post images are viewable by everyone" on public.post_images;
create policy "Post images are viewable by everyone"
  on public.post_images for select
  using (true);

drop policy if exists "Active post authors can add post images" on public.post_images;
create policy "Active post authors can add post images"
  on public.post_images for insert
  with check (
    public.can_write_content()
    and exists (
      select 1 from public.posts p
      where p.id = post_id and p.author_id = auth.uid()
    )
  );

drop policy if exists "Author or mods/owner can delete post images" on public.post_images;
create policy "Author or mods/owner can delete post images"
  on public.post_images for delete
  using (
    public.is_moderator_or_owner()
    or exists (
      select 1 from public.posts p
      where p.id = post_id
        and p.author_id = auth.uid()
        and not public.is_user_banned(auth.uid())
    )
  );

-- LIKES
drop policy if exists "Likes are viewable by everyone" on public.likes;
create policy "Likes are viewable by everyone"
  on public.likes for select
  using (true);

drop policy if exists "Non-banned users can like posts" on public.likes;
create policy "Non-banned users can like posts"
  on public.likes for insert
  with check (auth.uid() = user_id and public.can_interact());

drop policy if exists "Non-banned users can unlike posts" on public.likes;
create policy "Non-banned users can unlike posts"
  on public.likes for delete
  using (auth.uid() = user_id and public.can_interact());

-- REPOSTS
drop policy if exists "Reposts are viewable by everyone" on public.reposts;
create policy "Reposts are viewable by everyone"
  on public.reposts for select
  using (true);

drop policy if exists "Non-banned users can repost" on public.reposts;
create policy "Non-banned users can repost"
  on public.reposts for insert
  with check (auth.uid() = user_id and public.can_interact());

drop policy if exists "Non-banned users can remove repost" on public.reposts;
create policy "Non-banned users can remove repost"
  on public.reposts for delete
  using (auth.uid() = user_id and public.can_interact());

-- BOOKMARKS
drop policy if exists "Users can view only their own bookmarks" on public.bookmarks;
create policy "Users can view only their own bookmarks"
  on public.bookmarks for select
  using (auth.uid() = user_id);

drop policy if exists "Non-banned users can create bookmarks" on public.bookmarks;
create policy "Non-banned users can create bookmarks"
  on public.bookmarks for insert
  with check (auth.uid() = user_id and public.can_interact());

drop policy if exists "Non-banned users can delete bookmarks" on public.bookmarks;
create policy "Non-banned users can delete bookmarks"
  on public.bookmarks for delete
  using (auth.uid() = user_id and public.can_interact());

-- COMMENTS
drop policy if exists "Comments are viewable by everyone" on public.comments;
create policy "Comments are viewable by everyone"
  on public.comments for select
  using (true);

drop policy if exists "Active users can create comments" on public.comments;
create policy "Active users can create comments"
  on public.comments for insert
  with check (auth.uid() = author_id and public.can_write_content());

drop policy if exists "Author or mods/owner can delete comments" on public.comments;
create policy "Author or mods/owner can delete comments"
  on public.comments for delete
  using (
    (auth.uid() = author_id and not public.is_user_banned(auth.uid()))
    or public.is_moderator_or_owner()
  );

-- FOLLOWS
drop policy if exists "Follows are viewable by everyone" on public.follows;
create policy "Follows are viewable by everyone"
  on public.follows for select
  using (true);

drop policy if exists "Non-banned users can follow" on public.follows;
create policy "Non-banned users can follow"
  on public.follows for insert
  with check (auth.uid() = follower_id and public.can_interact());

drop policy if exists "Non-banned users can unfollow" on public.follows;
create policy "Non-banned users can unfollow"
  on public.follows for delete
  using (auth.uid() = follower_id and public.can_interact());

-- STORIES
drop policy if exists "Active stories are viewable by everyone" on public.stories;
drop policy if exists "Stories are viewable by everyone" on public.stories;
create policy "Stories are viewable by everyone"
  on public.stories for select
  using (true);

drop policy if exists "Active users can create stories" on public.stories;
create policy "Active users can create stories"
  on public.stories for insert
  with check (auth.uid() = author_id and public.can_write_content());

drop policy if exists "Author or mods/owner can delete stories" on public.stories;
create policy "Author or mods/owner can delete stories"
  on public.stories for delete
  using (
    (auth.uid() = author_id and not public.is_user_banned(auth.uid()))
    or public.is_moderator_or_owner()
  );

-- STORY VIEWS
drop policy if exists "Users can view own story views" on public.story_views;
drop policy if exists "Users and story authors can view story views" on public.story_views;
create policy "Users and story authors can view story views"
  on public.story_views for select
  using (
    auth.uid() = viewer_id
    or exists (
      select 1 from public.stories s
      where s.id = story_views.story_id
        and s.author_id = auth.uid()
    )
  );

drop policy if exists "Users can insert own story views" on public.story_views;
create policy "Users can insert own story views"
  on public.story_views for insert
  with check (auth.uid() = viewer_id);

drop policy if exists "Users can update own story views" on public.story_views;
create policy "Users can update own story views"
  on public.story_views for update
  using (auth.uid() = viewer_id)
  with check (auth.uid() = viewer_id);

drop policy if exists "Users can delete own story views" on public.story_views;
create policy "Users can delete own story views"
  on public.story_views for delete
  using (auth.uid() = viewer_id);

-- STORY LIKES
drop policy if exists "Story likes are viewable by everyone" on public.story_likes;
create policy "Story likes are viewable by everyone"
  on public.story_likes for select
  using (true);

drop policy if exists "Non-banned users can like stories" on public.story_likes;
create policy "Non-banned users can like stories"
  on public.story_likes for insert
  with check (auth.uid() = user_id and public.can_interact());

drop policy if exists "Non-banned users can unlike stories" on public.story_likes;
create policy "Non-banned users can unlike stories"
  on public.story_likes for delete
  using (auth.uid() = user_id and public.can_interact());

-- CONVERSATIONS
drop policy if exists "Participants can view their conversations" on public.conversations;
create policy "Participants can view their conversations"
  on public.conversations for select
  using (auth.uid() in (participant_one, participant_two));

drop policy if exists "Active users can start conversations" on public.conversations;
create policy "Active users can start conversations"
  on public.conversations for insert
  with check (
    auth.uid() in (participant_one, participant_two)
    and public.can_write_content()
    and public.can_dm_pair(participant_one, participant_two)
  );

drop policy if exists "Active participants can update conversation metadata" on public.conversations;
create policy "Active participants can update conversation metadata"
  on public.conversations for update
  using (
    auth.uid() in (participant_one, participant_two)
    and public.can_write_content()
  )
  with check (
    auth.uid() in (participant_one, participant_two)
    and public.can_write_content()
  );

-- MESSAGES
drop policy if exists "Participants can read conversation messages" on public.messages;
create policy "Participants can read conversation messages"
  on public.messages for select
  using (
    exists (
      select 1 from public.conversations c
      where c.id = conversation_id
        and auth.uid() in (c.participant_one, c.participant_two)
    )
  );

drop policy if exists "Active unmuted participants can send messages" on public.messages;
create policy "Active unmuted participants can send messages"
  on public.messages for insert
  with check (
    auth.uid() = sender_id
    and public.can_write_content()
    and exists (
      select 1 from public.conversations c
      where c.id = conversation_id
        and auth.uid() in (c.participant_one, c.participant_two)
        and public.can_dm_pair(c.participant_one, c.participant_two)
    )
  );

drop policy if exists "Non-banned recipients can mark messages read" on public.messages;
create policy "Non-banned recipients can mark messages read"
  on public.messages for update
  using (
    not public.is_user_banned(auth.uid())
    and sender_id <> auth.uid()
    and exists (
      select 1 from public.conversations c
      where c.id = conversation_id
        and auth.uid() in (c.participant_one, c.participant_two)
    )
  )
  with check (
    not public.is_user_banned(auth.uid())
    and sender_id <> auth.uid()
    and exists (
      select 1 from public.conversations c
      where c.id = conversation_id
        and auth.uid() in (c.participant_one, c.participant_two)
    )
  );

drop policy if exists "Active senders can edit own messages" on public.messages;
create policy "Active senders can edit own messages"
  on public.messages for update
  using (
    auth.uid() = sender_id
    and public.can_write_content()
    and exists (
      select 1 from public.conversations c
      where c.id = conversation_id
        and auth.uid() in (c.participant_one, c.participant_two)
    )
  )
  with check (
    auth.uid() = sender_id
    and public.can_write_content()
    and exists (
      select 1 from public.conversations c
      where c.id = conversation_id
        and auth.uid() in (c.participant_one, c.participant_two)
    )
  );

drop policy if exists "Senders can delete own messages" on public.messages;
create policy "Senders can delete own messages"
  on public.messages for delete
  using (
    auth.uid() = sender_id
    and not public.is_user_banned(auth.uid())
    and exists (
      select 1 from public.conversations c
      where c.id = conversation_id
        and auth.uid() in (c.participant_one, c.participant_two)
    )
  );

-- MESSAGE REACTIONS
drop policy if exists "Participants can view message reactions" on public.message_reactions;
create policy "Participants can view message reactions"
  on public.message_reactions for select
  using (
    exists (
      select 1 from public.conversations c
      where c.id = conversation_id
        and auth.uid() in (c.participant_one, c.participant_two)
    )
  );

drop policy if exists "Non-banned participants can add reactions" on public.message_reactions;
create policy "Non-banned participants can add reactions"
  on public.message_reactions for insert
  with check (
    auth.uid() = user_id
    and public.can_interact()
    and exists (
      select 1 from public.conversations c
      where c.id = conversation_id
        and auth.uid() in (c.participant_one, c.participant_two)
    )
  );

drop policy if exists "Non-banned participants can update own reactions" on public.message_reactions;
create policy "Non-banned participants can update own reactions"
  on public.message_reactions for update
  using (
    auth.uid() = user_id
    and public.can_interact()
  )
  with check (
    auth.uid() = user_id
    and public.can_interact()
  );

drop policy if exists "Non-banned participants can remove own reactions" on public.message_reactions;
create policy "Non-banned participants can remove own reactions"
  on public.message_reactions for delete
  using (
    auth.uid() = user_id
    and public.can_interact()
  );

-- NOTIFICATIONS
drop policy if exists "Recipients can view own notifications" on public.notifications;
create policy "Recipients can view own notifications"
  on public.notifications for select
  using (auth.uid() = recipient_id);

drop policy if exists "Recipients can mark own notifications read" on public.notifications;
create policy "Recipients can mark own notifications read"
  on public.notifications for update
  using (auth.uid() = recipient_id)
  with check (auth.uid() = recipient_id);

-- USER SETTINGS (синхронізація налаштувань і часу перегляду DM)
drop policy if exists "Users can view own settings" on public.user_settings;
create policy "Users can view own settings"
  on public.user_settings for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own settings" on public.user_settings;
create policy "Users can insert own settings"
  on public.user_settings for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own settings" on public.user_settings;
create policy "Users can update own settings"
  on public.user_settings for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- USER ACTIVITY (статус активності для себе, власника/модераторів або взаємних підписників)
drop policy if exists "Activity visible to self, staff, or mutual followers" on public.user_activity;
create policy "Activity visible to self, staff, or mutual followers"
  on public.user_activity for select
  using (
    auth.uid() = user_id
    or public.is_moderator_or_owner()
    or (
      auth.uid() is not null
      and exists (
        select 1 from public.follows f1
        where f1.follower_id = auth.uid() and f1.following_id = user_activity.user_id
      )
      and exists (
        select 1 from public.follows f2
        where f2.follower_id = user_activity.user_id and f2.following_id = auth.uid()
      )
    )
  );

drop policy if exists "Users can insert own activity" on public.user_activity;
create policy "Users can insert own activity"
  on public.user_activity for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own activity" on public.user_activity;
create policy "Users can update own activity"
  on public.user_activity for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- USER RESTRICTIONS (мути та бани — публічне читання бейджів/статусу, зміни лише для модераторів/власника)
drop policy if exists "User restrictions are viewable by everyone" on public.user_restrictions;
create policy "User restrictions are viewable by everyone"
  on public.user_restrictions for select
  using (true);

drop policy if exists "Staff can insert user restrictions" on public.user_restrictions;
create policy "Staff can insert user restrictions"
  on public.user_restrictions for insert
  with check (public.is_moderator_or_owner());

drop policy if exists "Staff can update user restrictions" on public.user_restrictions;
create policy "Staff can update user restrictions"
  on public.user_restrictions for update
  using (public.is_moderator_or_owner())
  with check (public.is_moderator_or_owner());

drop policy if exists "Staff can delete user restrictions" on public.user_restrictions;
create policy "Staff can delete user restrictions"
  on public.user_restrictions for delete
  using (public.is_moderator_or_owner());

-- COMMENT REACTIONS
alter table public.comment_reactions enable row level security;

drop policy if exists "Comment reactions are viewable by everyone" on public.comment_reactions;
create policy "Comment reactions are viewable by everyone"
  on public.comment_reactions for select
  using (true);

drop policy if exists "Non-banned users can add comment reactions" on public.comment_reactions;
create policy "Non-banned users can add comment reactions"
  on public.comment_reactions for insert
  with check (auth.uid() = user_id and public.can_interact());

drop policy if exists "Non-banned users can remove own comment reactions" on public.comment_reactions;
create policy "Non-banned users can remove own comment reactions"
  on public.comment_reactions for delete
  using (auth.uid() = user_id and public.can_interact());

-- COMMUNITY THEMES (читання доступне всім, додавання/оновлення/видалення — виключно власнику)
alter table public.community_themes enable row level security;

drop policy if exists "Community themes are viewable by everyone" on public.community_themes;
create policy "Community themes are viewable by everyone"
  on public.community_themes for select
  using (true);

drop policy if exists "Only owner can insert community themes" on public.community_themes;
create policy "Only owner can insert community themes"
  on public.community_themes for insert
  with check (public.is_owner());

drop policy if exists "Only owner can update community themes" on public.community_themes;
create policy "Only owner can update community themes"
  on public.community_themes for update
  using (public.is_owner())
  with check (public.is_owner());

drop policy if exists "Only owner can delete community themes" on public.community_themes;
create policy "Only owner can delete community themes"
  on public.community_themes for delete
  using (public.is_owner());

-- STICKER PACKS & STICKERS (опубліковані бачать усі, приватні чернетки — лише власник; створення/редагування/видалення — виключно власнику)
alter table public.sticker_packs enable row level security;
alter table public.stickers enable row level security;
alter table public.user_sticker_packs enable row level security;

drop policy if exists "Sticker packs are viewable by everyone" on public.sticker_packs;
create policy "Sticker packs are viewable by everyone"
  on public.sticker_packs for select
  using (is_published = true or public.is_owner());

drop policy if exists "Only owner can insert sticker packs" on public.sticker_packs;
create policy "Only owner can insert sticker packs"
  on public.sticker_packs for insert
  with check (public.is_owner());

drop policy if exists "Only owner can update sticker packs" on public.sticker_packs;
create policy "Only owner can update sticker packs"
  on public.sticker_packs for update
  using (public.is_owner())
  with check (public.is_owner());

drop policy if exists "Only owner can delete sticker packs" on public.sticker_packs;
create policy "Only owner can delete sticker packs"
  on public.sticker_packs for delete
  using (public.is_owner());

drop policy if exists "Stickers are viewable by everyone" on public.stickers;
create policy "Stickers are viewable by everyone"
  on public.stickers for select
  using (
    public.is_owner()
    or exists (
      select 1 from public.sticker_packs sp
      where sp.id = pack_id and sp.is_published = true
    )
  );

drop policy if exists "Only owner can insert stickers" on public.stickers;
create policy "Only owner can insert stickers"
  on public.stickers for insert
  with check (public.is_owner());

drop policy if exists "Only owner can update stickers" on public.stickers;
create policy "Only owner can update stickers"
  on public.stickers for update
  using (public.is_owner())
  with check (public.is_owner());

drop policy if exists "Only owner can delete stickers" on public.stickers;
create policy "Only owner can delete stickers"
  on public.stickers for delete
  using (public.is_owner());

drop policy if exists "Users can view own sticker collection" on public.user_sticker_packs;
create policy "Users can view own sticker collection"
  on public.user_sticker_packs for select
  using (auth.uid() = user_id);

drop policy if exists "Users can add packs to own sticker collection" on public.user_sticker_packs;
create policy "Users can add packs to own sticker collection"
  on public.user_sticker_packs for insert
  with check (
    auth.uid() = user_id
    and public.can_interact()
    and exists (
      select 1 from public.sticker_packs sp
      where sp.id = pack_id
        and (sp.is_published = true or public.is_owner())
    )
  );

drop policy if exists "Users can remove packs from own sticker collection" on public.user_sticker_packs;
create policy "Users can remove packs from own sticker collection"
  on public.user_sticker_packs for delete
  using (auth.uid() = user_id);

-- МИТТЄВЕ ПРЯМЕ ВИДАЛЕННЯ ВЛАСНОГО АКАУНТА (без посередників)
create or replace function public.delete_my_account(confirm_username text)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  uid uuid := auth.uid();
  prof_username text;
  prof_role text;
  clean_input text;
begin
  if uid is null then
    raise exception 'Потрібна авторизація для видалення акаунта.';
  end if;

  select username, role into prof_username, prof_role
  from public.profiles
  where id = uid;

  if prof_username is null then
    raise exception 'Профіль користувача не знайдено.';
  end if;

  if prof_role = 'owner' then
    raise exception 'Акаунт власника платформи захищено від видалення, щоб уникнути втрати адміністрування.';
  end if;

  clean_input := lower(regexp_replace(trim(coalesce(confirm_username, '')), '^@+', ''));
  if clean_input = '' or clean_input <> lower(prof_username) then
    raise exception 'Введений нікнейм не збігається з вашим @нікнеймом.';
  end if;

  perform set_config('app.deleting_account', '1', true);

  delete from public.user_restrictions where user_id = uid;
  delete from auth.users where id = uid;
end;
$$;

-- ----------------------------------------------------------------------------
-- 5. SUPABASE STORAGE BUCKETS ТА ПОЛІТИКИ ДОСТУПУ
-- ----------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('avatars', 'avatars', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/gif']),
  ('post-images', 'post-images', true, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/gif']),
  ('stories', 'stories', true, 10485760, array['image/jpeg', 'image/png', 'image/webp']),
  ('themes', 'themes', true, 524288, array['text/css', 'text/plain']),
  ('stickers', 'stickers', true, 5242880, array['image/png', 'image/webp', 'image/gif'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public read access for BlepNet media" on storage.objects;
create policy "Public read access for BlepNet media"
  on storage.objects for select
  using (bucket_id in ('avatars', 'post-images', 'stories', 'themes', 'stickers'));

drop policy if exists "Non-banned users can upload own avatars" on storage.objects;
create policy "Non-banned users can upload own avatars"
  on storage.objects for insert
  with check (
    bucket_id = 'avatars'
    and auth.uid() is not null
    and not public.is_user_banned(auth.uid())
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Non-banned users can update/delete own avatars" on storage.objects;
drop policy if exists "Users can delete own avatars" on storage.objects;
create policy "Users can delete own avatars"
  on storage.objects for delete
  using (
    bucket_id = 'avatars'
    and auth.uid() is not null
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Active users can upload post images and stories" on storage.objects;
create policy "Active users can upload post images and stories"
  on storage.objects for insert
  with check (
    bucket_id in ('post-images', 'stories')
    and public.can_write_content()
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Owners or mods can delete post images and stories" on storage.objects;
create policy "Owners or mods can delete post images and stories"
  on storage.objects for delete
  using (
    bucket_id in ('post-images', 'stories')
    and (
      public.is_moderator_or_owner()
      or (
        auth.uid() is not null
        and (storage.foldername(name))[1] = auth.uid()::text
      )
    )
  );

drop policy if exists "Only owner can upload community theme css" on storage.objects;
create policy "Only owner can upload community theme css"
  on storage.objects for insert
  with check (
    bucket_id = 'themes'
    and public.is_owner()
  );

drop policy if exists "Only owner can update community theme css" on storage.objects;
create policy "Only owner can update community theme css"
  on storage.objects for update
  using (
    bucket_id = 'themes'
    and public.is_owner()
  )
  with check (
    bucket_id = 'themes'
    and public.is_owner()
  );

drop policy if exists "Only owner can delete community theme css" on storage.objects;
create policy "Only owner can delete community theme css"
  on storage.objects for delete
  using (
    bucket_id = 'themes'
    and public.is_owner()
  );

drop policy if exists "Only owner can upload stickers" on storage.objects;
create policy "Only owner can upload stickers"
  on storage.objects for insert
  with check (
    bucket_id = 'stickers'
    and public.is_owner()
  );

drop policy if exists "Only owner can update stickers" on storage.objects;
create policy "Only owner can update stickers"
  on storage.objects for update
  using (
    bucket_id = 'stickers'
    and public.is_owner()
  )
  with check (
    bucket_id = 'stickers'
    and public.is_owner()
  );

drop policy if exists "Only owner can delete stickers" on storage.objects;
create policy "Only owner can delete stickers"
  on storage.objects for delete
  using (
    bucket_id = 'stickers'
    and public.is_owner()
  );

-- ----------------------------------------------------------------------------
-- 6. REALTIME (ДЛЯ ЧАТУ ТА СПОВІЩЕНЬ)
-- ----------------------------------------------------------------------------

do $$
begin
  alter publication supabase_realtime add table public.messages;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.message_reactions;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.conversations;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.notifications;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.user_settings;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.user_restrictions;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.comment_reactions;
exception when duplicate_object then null;
end $$;

-- DayGrid приховане відстеження подій та RLS
create or replace function public.record_daygrid_event(
  p_tracker_id text,
  p_binding_id text default null,
  p_event_date date default (timezone('Europe/Kyiv', now()))::date,
  p_amount numeric default 1,
  p_mode text default 'daily_sum',
  p_endpoint text default null,
  p_method text default null,
  p_status_code integer default null,
  p_metadata jsonb default '{}'::jsonb
) returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  v_mode text;
  v_delta numeric;
  v_new_value numeric;
  v_enabled boolean;
begin
  if p_tracker_id is null or not exists (
    select 1 from public.daygrid_trackers where id = p_tracker_id
  ) then
    return 0;
  end if;

  if p_binding_id is not null then
    select enabled into v_enabled
    from public.daygrid_bindings
    where id = p_binding_id and tracker_id = p_tracker_id;

    if v_enabled is false then
      select value into v_new_value
      from public.daygrid_entries
      where tracker_id = p_tracker_id and entry_date = p_event_date;
      return coalesce(v_new_value, 0);
    end if;
  end if;

  v_mode := case
    when p_mode in ('increment_event', 'daily_sum', 'daily_max') then p_mode
    else 'daily_sum'
  end;

  v_delta := case
    when v_mode = 'increment_event' then 1
    else greatest(coalesce(p_amount, 0), 0)
  end;

  insert into public.daygrid_api_logs (
    tracker_id, binding_id, event_date, amount, endpoint, method, status_code, metadata
  ) values (
    p_tracker_id,
    case
      when p_binding_id is not null and exists (
        select 1 from public.daygrid_bindings where id = p_binding_id
      ) then p_binding_id
      else null
    end,
    coalesce(p_event_date, (timezone('Europe/Kyiv', now()))::date),
    v_delta,
    left(p_endpoint, 240),
    left(upper(p_method), 16),
    p_status_code,
    coalesce(p_metadata, '{}'::jsonb)
  );

  if v_mode = 'daily_max' then
    insert into public.daygrid_entries (tracker_id, entry_date, value, updated_at)
    values (p_tracker_id, coalesce(p_event_date, (timezone('Europe/Kyiv', now()))::date), v_delta, now())
    on conflict (tracker_id, entry_date) do update
      set value = greatest(public.daygrid_entries.value, excluded.value),
          updated_at = now()
    returning value into v_new_value;
  else
    insert into public.daygrid_entries (tracker_id, entry_date, value, updated_at)
    values (p_tracker_id, coalesce(p_event_date, (timezone('Europe/Kyiv', now()))::date), v_delta, now())
    on conflict (tracker_id, entry_date) do update
      set value = public.daygrid_entries.value + excluded.value,
          updated_at = now()
    returning value into v_new_value;
  end if;

  update public.daygrid_trackers
    set updated_at = now()
    where id = p_tracker_id;

  if p_binding_id is not null then
    update public.daygrid_bindings
      set last_event_at = now()
      where id = p_binding_id;
  end if;

  return coalesce(v_new_value, 0);
end;
$$;

create or replace function public.daygrid_track_db_event()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tracker_id text := tg_argv[0];
  v_binding_id text := tg_argv[1];
  v_endpoint text := tg_argv[2];
begin
  begin
    perform public.record_daygrid_event(
      v_tracker_id,
      v_binding_id,
      (timezone('Europe/Kyiv', now()))::date,
      1,
      'increment_event',
      v_endpoint,
      'INSERT',
      201,
      jsonb_build_object('table', tg_table_name)
    );
  exception when others then
    null;
  end;
  return new;
end;
$$;

drop trigger if exists on_post_daygrid_track on public.posts;
create trigger on_post_daygrid_track
  after insert on public.posts
  for each row execute function public.daygrid_track_db_event(
    'blepnet-community-posts', 'blepnet-posts-stream', 'db://posts'
  );

drop trigger if exists on_story_daygrid_track on public.stories;
create trigger on_story_daygrid_track
  after insert on public.stories
  for each row execute function public.daygrid_track_db_event(
    'blepnet-community-posts', 'blepnet-posts-stream', 'db://stories'
  );

drop trigger if exists on_comment_daygrid_track on public.comments;
create trigger on_comment_daygrid_track
  after insert on public.comments
  for each row execute function public.daygrid_track_db_event(
    'blepnet-community-activity', 'blepnet-activity-stream', 'db://comments'
  );

drop trigger if exists on_like_daygrid_track on public.likes;
create trigger on_like_daygrid_track
  after insert on public.likes
  for each row execute function public.daygrid_track_db_event(
    'blepnet-community-activity', 'blepnet-activity-stream', 'db://likes'
  );

drop trigger if exists on_repost_daygrid_track on public.reposts;
create trigger on_repost_daygrid_track
  after insert on public.reposts
  for each row execute function public.daygrid_track_db_event(
    'blepnet-community-activity', 'blepnet-activity-stream', 'db://reposts'
  );

drop trigger if exists on_message_daygrid_track on public.messages;
create trigger on_message_daygrid_track
  after insert on public.messages
  for each row execute function public.daygrid_track_db_event(
    'blepnet-community-activity', 'blepnet-activity-stream', 'db://messages'
  );

drop trigger if exists on_profile_daygrid_track on public.profiles;
create trigger on_profile_daygrid_track
  after insert on public.profiles
  for each row execute function public.daygrid_track_db_event(
    'blepnet-new-users', 'blepnet-signups', 'db://profiles'
  );

alter table public.daygrid_trackers enable row level security;
alter table public.daygrid_entries enable row level security;
alter table public.daygrid_bindings enable row level security;
alter table public.daygrid_api_logs enable row level security;

drop policy if exists "Allow anon access to daygrid_trackers" on public.daygrid_trackers;
drop policy if exists "DayGrid trackers readable by everyone" on public.daygrid_trackers;
drop policy if exists "DayGrid trackers writable by owner" on public.daygrid_trackers;
create policy "Allow anon access to daygrid_trackers"
  on public.daygrid_trackers for all to anon, authenticated
  using (true) with check (true);

drop policy if exists "Allow anon access to daygrid_entries" on public.daygrid_entries;
drop policy if exists "DayGrid entries readable by everyone" on public.daygrid_entries;
drop policy if exists "DayGrid entries writable by owner" on public.daygrid_entries;
create policy "Allow anon access to daygrid_entries"
  on public.daygrid_entries for all to anon, authenticated
  using (true) with check (true);

drop policy if exists "Allow anon access to daygrid_bindings" on public.daygrid_bindings;
drop policy if exists "DayGrid bindings readable by everyone" on public.daygrid_bindings;
drop policy if exists "DayGrid bindings writable by owner" on public.daygrid_bindings;
create policy "Allow anon access to daygrid_bindings"
  on public.daygrid_bindings for all to anon, authenticated
  using (true) with check (true);

drop policy if exists "Allow anon access to daygrid_api_logs" on public.daygrid_api_logs;
drop policy if exists "DayGrid logs accessible by owner" on public.daygrid_api_logs;
drop policy if exists "DayGrid logs readable by DayGrid" on public.daygrid_api_logs;
create policy "DayGrid logs readable by DayGrid"
  on public.daygrid_api_logs for select to anon, authenticated
  using (true);

drop policy if exists "DayGrid logs writable by owner" on public.daygrid_api_logs;
create policy "DayGrid logs writable by owner"
  on public.daygrid_api_logs for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());

do $$
begin
  alter publication supabase_realtime add table public.daygrid_trackers;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.daygrid_entries;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.daygrid_bindings;
exception when duplicate_object then null;
end $$;

-- ----------------------------------------------------------------------------
-- 7. ПРАВА ДОСТУПУ (GRANTS) ТА ОНОВЛЕННЯ КЕШУ POSTGREST
-- ----------------------------------------------------------------------------

grant usage on schema public to anon, authenticated, service_role;

grant select on
  public.profiles,
  public.user_restrictions,
  public.posts,
  public.post_images,
  public.likes,
  public.reposts,
  public.comments,
  public.comment_reactions,
  public.follows,
  public.stories,
  public.story_likes,
  public.community_themes,
  public.sticker_packs,
  public.stickers,
  public.daygrid_api_logs
to anon;

grant select, insert, update, delete on
  public.daygrid_trackers,
  public.daygrid_entries,
  public.daygrid_bindings
to anon;

grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant usage, select on all sequences in schema public to anon, authenticated, service_role;
grant execute on all functions in schema public to anon, authenticated, service_role;

revoke all on function public.delete_my_account(text) from public, anon;
grant execute on function public.delete_my_account(text) to authenticated, service_role;

revoke all on function public.record_daygrid_event(text, text, date, numeric, text, text, text, integer, jsonb) from public, anon, authenticated;
grant execute on function public.record_daygrid_event(text, text, date, numeric, text, text, text, integer, jsonb) to service_role;

notify pgrst, 'reload schema';
