create table call_logs (
  id bigint generated always as identity primary key,
  owner_id uuid not null references auth.users,
  provider_id text not null unique,
  caller text not null,
  status text not null check (status in ('answered','transferred','missed')),
  seconds int not null default 0,
  summary text,
  created_at timestamptz not null default now()
);
alter table call_logs enable row level security;
create policy "read own" on call_logs for select using (owner_id = auth.uid());
alter table shop_settings add column report_sent_on date;
