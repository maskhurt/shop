alter table owner_contacts alter column phone drop not null;
alter table owner_contacts alter column whatsapp drop not null;

create table verification_codes (
  owner_id uuid not null references auth.users on delete cascade,
  channel text not null check (channel in ('phone','whatsapp')),
  number text not null,
  code_hash text not null,
  attempts int not null default 0,
  sent_at timestamptz not null default now(),
  expires_at timestamptz not null,
  primary key (owner_id, channel)
);
alter table verification_codes enable row level security; -- server only

alter table conversations
  add column agent_paused boolean not null default false,
  add column locked_until timestamptz;
create unique index on conversations (owner_id, customer_phone, channel);

alter table messages
  add column handled_at timestamptz,          -- customer message has been dealt with
  add column sent_at timestamptz,             -- agent/owner message was accepted by WhatsApp
  add column send_attempts int not null default 0,
  add column reply_attempts int not null default 0;

alter table notifications
  add column provider_id text,
  add column next_attempt_at timestamptz not null default now();
create unique index on notifications (request_id);
