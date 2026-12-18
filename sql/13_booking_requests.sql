-- =====================================================================
-- neptsBI · 13_booking_requests.sql   (run after 01–12)
-- Booking an MOT or service has two routes (Doug, 18 Dec):
--   * Booked  – done by phone or the garage's system (most of the time): enter the date, as before
--   * Email   – the app writes the email to the garage; the van shows "Requested <date>" until the
--               booking is confirmed, and "Chase" after booking_chase_days with no booking
-- Until we know which booking system HTG uses. Garage emails are made up (…@demo-garage.invalid).
-- A request closes itself when a booking (or a test / service) is recorded after it.
-- Safe to run more than once.
-- =====================================================================
set search_path = neptsbi, public;
begin;

alter table mot_centres       add column if not exists email text;
alter table service_providers add column if not exists email text;
update mot_centres set email = lower(regexp_replace(name, '[^A-Za-z]+', '.', 'g')) || '@demo-garage.invalid' where email is null;
update service_providers set email = lower(regexp_replace(name, '[^A-Za-z]+', '.', 'g')) || '@demo-garage.invalid' where email is null;
update mot_centres set email = replace(email, '..', '.') where true;
update service_providers set email = replace(email, '..', '.') where true;

insert into rules (key, value, unit, label, description) values
  ('booking_chase_days', 3, 'days', 'Chase a booking request after', 'An emailed booking request with no booking after this many days shows "Chase"')
on conflict (key) do nothing;

create table if not exists booking_requests (
  id           int generated always as identity primary key,
  vehicle_id   int not null references vehicles(id),
  kind         text not null check (kind in ('mot', 'service')),
  place_id     smallint not null,          -- mot_centres.id or service_providers.id
  preferred    text,                       -- dates suggested in the email
  requested_at timestamptz not null default now(),
  requested_by int,
  withdrawn    boolean not null default false,
  demo_seed    boolean not null default false
);
create index if not exists booking_requests_vehicle on booking_requests(vehicle_id, kind, requested_at desc);

-- Record that the booking email was created (the person sends it from their own email)
create or replace function request_booking(p_registration text, p_kind text, p_place_id smallint, p_preferred text, p_person text)
returns int
language plpgsql security definer set search_path = neptsbi as $$
declare
  vid int; pid int; new_id int;
begin
  perform check_rate_limit();
  pid := person_id_for(p_person, true);
  select id into vid from vehicles where registration = upper(trim(p_registration)) and active;
  if vid is null then raise exception 'Vehicle not found'; end if;
  if p_kind not in ('mot', 'service') then raise exception 'Unknown booking type'; end if;
  if p_kind = 'mot' and not exists (select 1 from mot_centres where id = p_place_id) then raise exception 'Unknown test centre'; end if;
  if p_kind = 'service' and not exists (select 1 from service_providers where id = p_place_id) then raise exception 'Unknown workshop'; end if;
  update booking_requests set withdrawn = true where vehicle_id = vid and kind = p_kind and not withdrawn;
  insert into booking_requests (vehicle_id, kind, place_id, preferred, requested_by)
  values (vid, p_kind, p_place_id, nullif(left(trim(p_preferred), 300), ''), pid)
  returning id into new_id;
  return new_id;
end $$;

-- Open requests: the latest per van and kind, with nothing booked or done since
drop view if exists vehicle_requests;
create view vehicle_requests with (security_invoker = true) as
with latest as (
  select distinct on (vehicle_id, kind) * from booking_requests where not withdrawn
  order by vehicle_id, kind, requested_at desc
)
select l.vehicle_id, l.kind, l.requested_at::date as requested_on, l.preferred,
  coalesce(mc.name, sp.name) as place_name, coalesce(mc.email, sp.email) as place_email,
  current_date - l.requested_at::date as days_waiting,
  (current_date - l.requested_at::date) >= rule('booking_chase_days') as chase
from latest l
left join mot_centres mc on l.kind = 'mot' and mc.id = l.place_id
left join service_providers sp on l.kind = 'service' and sp.id = l.place_id
where not exists (select 1 from mot_bookings b where l.kind = 'mot' and b.vehicle_id = l.vehicle_id and not b.cancelled and b.recorded_at >= l.requested_at)
  and not exists (select 1 from mot_tests t where l.kind = 'mot' and t.vehicle_id = l.vehicle_id and t.recorded_at >= l.requested_at)
  and not exists (select 1 from service_bookings b where l.kind = 'service' and b.vehicle_id = l.vehicle_id and not b.cancelled and b.recorded_at >= l.requested_at)
  and not exists (select 1 from service_records r where l.kind = 'service' and r.vehicle_id = l.vehicle_id and r.recorded_at >= l.requested_at);

-- Demo clock and reset include requests
create or replace function roll_clock() returns int
language plpgsql security definer set search_path = neptsbi as $$
declare
  shift int;
begin
  select current_date - data_date into shift from demo_clock for update;
  if shift is null or shift = 0 then return 0; end if;

  update vehicles         set first_registered = first_registered + shift,
                              lease_end        = lease_end + shift where true;
  update mot_tests        set test_date   = test_date + shift,
                              expiry_date = expiry_date + shift,
                              recorded_at = recorded_at + make_interval(days => shift) where true;
  update mot_bookings     set appointment_date = appointment_date + shift,
                              recorded_at      = recorded_at + make_interval(days => shift) where true;
  update daily_mileage    set day = day + shift where true;
  update service_records  set service_date = service_date + shift,
                              recorded_at  = recorded_at + make_interval(days => shift) where true;
  update service_bookings set appointment_date = appointment_date + shift,
                              recorded_at      = recorded_at + make_interval(days => shift) where true;
  update equipment_items  set expiry_date = expiry_date + shift where expiry_date is not null;
  update equipment_items  set fitted_at   = fitted_at + shift   where fitted_at is not null;
  update equipment_checks set check_date  = check_date + shift,
                              recorded_at = recorded_at + make_interval(days => shift) where true;
  update deep_cleans      set clean_date  = clean_date + shift,
                              recorded_at = recorded_at + make_interval(days => shift) where true;
  update booking_requests set requested_at = requested_at + make_interval(days => shift) where true;
  update demo_clock       set data_date = current_date where true;
  return shift;
end $$;

create or replace function do_reset_demo() returns int
language plpgsql security definer set search_path = neptsbi as $$
declare
  removed int := 0; c int;
begin
  delete from mot_bookings where not demo_seed;          get diagnostics c = row_count; removed := removed + c;
  delete from mot_tests where not demo_seed;             get diagnostics c = row_count; removed := removed + c;
  delete from service_bookings where not demo_seed;      get diagnostics c = row_count; removed := removed + c;
  delete from service_records where not demo_seed;       get diagnostics c = row_count; removed := removed + c;
  delete from equipment_checks where not demo_seed;      get diagnostics c = row_count; removed := removed + c;
  delete from deep_cleans where not demo_seed;
  delete from booking_requests where not demo_seed;      get diagnostics c = row_count; removed := removed + c;           get diagnostics c = row_count; removed := removed + c;
  delete from equipment_items where not demo_seed;       get diagnostics c = row_count; removed := removed + c;
  update equipment_items set active = true where demo_seed and not active;
  update service_bookings set cancelled = false where demo_seed and cancelled;
  update mot_bookings set cancelled = false where demo_seed and cancelled;
  delete from vehicles where not demo_seed;
  perform roll_clock();
  perform apply_demo_story();
  update demo_clock set last_reset = now() where true;
  return removed;
end $$;

-- ---------- Access ----------
alter table booking_requests enable row level security;
drop policy if exists "Anyone can read" on booking_requests;
create policy "Anyone can read" on booking_requests for select using (true);
grant select on booking_requests, vehicle_requests to anon, authenticated;
revoke execute on function request_booking(text, text, smallint, text, text) from public;
grant execute on function request_booking(text, text, smallint, text, text) to anon, authenticated;

commit;
notify pgrst, 'reload schema';
