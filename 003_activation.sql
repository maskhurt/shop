alter table shop_settings add column agent_active boolean not null default false;

-- The agent can only be switched on once both numbers are verified
create function check_activation() returns trigger language plpgsql as $$
begin
  if new.agent_active and not exists (select 1 from owner_contacts c
      where c.owner_id = new.owner_id and c.phone_verified and c.whatsapp_verified) then
    raise exception 'Verify your phone and WhatsApp numbers first';
  end if;
  return new;
end $$;
create trigger shop_activation before insert or update on shop_settings
  for each row execute function check_activation();
