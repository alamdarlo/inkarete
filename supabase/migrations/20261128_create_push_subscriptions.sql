-- Inkarete Web Push subscribers
-- Clean-start migration: this table is intentionally created empty.
create table if not exists public.push_subscriptions (
  endpoint text primary key check (char_length(endpoint) > 0),
  p256dh text not null,
  auth text not null,
  expiration_time timestamptz,
  notification_enabled boolean not null default true,
  subscription_status text not null default 'active'
    check (subscription_status in ('active', 'unknown', 'invalid')),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  last_push_at timestamptz,
  last_push_success_at timestamptz,
  last_push_failure_at timestamptz
);

create index if not exists push_subscriptions_status_created_idx
  on public.push_subscriptions (subscription_status, created_at);

alter table public.push_subscriptions enable row level security;

-- No public or authenticated policies are created. Only the server-side
-- Supabase secret/service-role key may access this table.
revoke all on table public.push_subscriptions from public, anon, authenticated;
grant all on table public.push_subscriptions to service_role;
