-- Run in the Supabase SQL editor on a new project.
-- Your server uses the service role key (bypasses RLS). Never expose it in the browser.

create table owner_contacts (
  owner_id uuid primary key default auth.uid() references auth.users,
  phone text not null check (phone ~ '^\+254[17][0-9]{8}$'),
  whatsapp text not null check (whatsapp ~ '^\+254[17][0-9]{8}$'),
  phone_verified boolean not null default false,
  whatsapp_verified boolean not null default false
);

create table shop_settings (
  owner_id uuid primary key default auth.uid() references auth.users,
  shop_name text not null,
  location text,
  opening_hours text,
  delivery_info text,
  warranty_policy text,
  return_policy text
);

create table products (
  id bigint generated always as identity primary key,
  owner_id uuid not null default auth.uid() references auth.users,
  name text not null,
  category text,
  price_kes numeric(12,2) not null check (price_kes >= 0),
  stock int not null default 0 check (stock >= 0),
  warranty_months int check (warranty_months >= 0),
  updated_at timestamptz not null default now()
);

create table conversations (
  id bigint generated always as identity primary key,
  owner_id uuid not null references auth.users,
  customer_phone text not null,
  channel text not null check (channel in ('whatsapp','sms','call')),
  started_at timestamptz not null default now()
);

create table messages (
  id bigint generated always as identity primary key,
  conversation_id bigint not null references conversations on delete cascade,
  sender text not null check (sender in ('customer','agent','owner')),
  body text not null,
  provider_id text unique,  -- stops a repeated webhook saving twice
  created_at timestamptz not null default now()
);

create table requests (
  id bigint generated always as identity primary key,
  owner_id uuid not null references auth.users,
  conversation_id bigint references conversations,
  kind text not null check (kind in ('order','repair','warranty','callback','other')),
  customer_name text,
  customer_phone text not null,
  details text not null,
  status text not null default 'new' check (status in ('new','in_progress','done','cancelled')),
  created_at timestamptz not null default now()
);

create table notifications (
  id bigint generated always as identity primary key,
  request_id bigint not null references requests on delete cascade,
  channel text not null check (channel in ('whatsapp','sms')),
  status text not null default 'pending' check (status in ('pending','sent','failed')),
  attempts int not null default 0,
  created_at timestamptz not null default now()
);

create function touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
create trigger products_touch before update on products
  for each row execute function touch_updated_at();

alter table owner_contacts enable row level security;
alter table shop_settings  enable row level security;
alter table products       enable row level security;
alter table conversations  enable row level security;
alter table messages       enable row level security;
alter table requests       enable row level security;
alter table notifications  enable row level security;

create policy "read own" on owner_contacts for select using (owner_id = auth.uid());
create policy "manage own" on shop_settings for all
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "manage own" on products for all
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "read own" on conversations for select using (owner_id = auth.uid());
create policy "read own" on messages for select using (
  exists (select 1 from conversations c where c.id = conversation_id and c.owner_id = auth.uid()));
create policy "read own" on requests for select using (owner_id = auth.uid());
create policy "update own" on requests for update
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "read own" on notifications for select using (
  exists (select 1 from requests r where r.id = request_id and r.owner_id = auth.uid()));

-- the owner may only change a request's status
revoke update on requests from anon, authenticated;
grant update (status) on requests to authenticated;
