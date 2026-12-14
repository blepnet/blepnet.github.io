-- ============================================================================
-- DayGrid Activity Heatmap Integration (PostgreSQL / Supabase)
-- Автономний SQL-скрипт для підключення прихованого трекера активності DayGrid
-- без змін інтерфейсу сайту BlepNet.
-- ============================================================================

-- 1. Таблиці DayGrid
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

-- 2. Індекси для швидкої побудови річних теплових карт (365 днів)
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

-- 3. Базові трекери та прив'язки BlepNet (ідемпотентно)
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

-- 4. Атомарна функція запису події (+1, daily_sum, daily_max)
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

-- 5. Безшумні тригери для автоматичного підрахунку подій BlepNet (без жодних збоїв основних операцій)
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
    -- Ніколи не блокуємо основну бізнес-логіку BlepNet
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

-- 6. Row Level Security (RLS) — сумісно з DayGrid UI (Anon / Public Key)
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

-- Сирий аудит-лог доступний для читання в DayGrid UI та повного доступу для власника/сервера
drop policy if exists "Allow anon access to daygrid_api_logs" on public.daygrid_api_logs;
drop policy if exists "DayGrid logs accessible by owner" on public.daygrid_api_logs;
drop policy if exists "DayGrid logs readable by DayGrid" on public.daygrid_api_logs;
create policy "DayGrid logs readable by DayGrid"
  on public.daygrid_api_logs for select to anon, authenticated
  using (true);

drop policy if exists "DayGrid logs writable by owner" on public.daygrid_api_logs;
create policy "DayGrid logs writable by owner"
  on public.daygrid_api_logs for all to authenticated
  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'owner'))
  with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'owner'));

-- 7. Realtime-публікація
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.daygrid_trackers;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.daygrid_entries;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.daygrid_bindings;
    exception when duplicate_object then null;
    end;
  end if;
end $$;

-- 8. Права доступу: DayGrid UI працює через Anon Key, а RPC record_daygrid_event лишається тільки для сервера/тригерів
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on public.daygrid_trackers, public.daygrid_entries, public.daygrid_bindings to anon, authenticated, service_role;
grant select on public.daygrid_api_logs to anon, authenticated;
grant select, insert, update, delete on public.daygrid_api_logs to service_role;
grant usage, select on sequence public.daygrid_entries_id_seq, public.daygrid_api_logs_id_seq to anon, authenticated, service_role;

revoke all on function public.record_daygrid_event(text, text, date, numeric, text, text, text, integer, jsonb) from public, anon, authenticated;
grant execute on function public.record_daygrid_event(text, text, date, numeric, text, text, text, integer, jsonb) to service_role;

notify pgrst, 'reload schema';
