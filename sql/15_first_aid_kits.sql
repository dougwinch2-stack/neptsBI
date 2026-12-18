-- =====================================================================
-- neptsBI · 15_first_aid_kits.sql   (run after 01–14)
-- First aid kits (Doug, 18 Dec): every kit numbered FirstAid001…, with a label showing its EXPIRY
-- (the earliest item in it) and a QR code. Kits are NOT linked to vans – crews swap them over.
-- A kit near or past its expiry is brought in (ask whoever has it), restocked in the office with a
-- new expiry and goes back on the shelf. Spare stocked kits sit in the base office.
-- The daily check (FSGB: "first aid kit on board? all items in date?") goes into daily_checks as
-- item 'firstaid'; a "no" = running at risk.
-- Safe to run more than once.
-- =====================================================================
set search_path = neptsbi, public;
begin;

insert into equipment_types (key, label, check_months, sort) values ('firstaid', 'First aid kit', 0, 4)
on conflict (key) do update set label = excluded.label, sort = excluded.sort;

insert into rules (key, value, unit, label, description) values
  ('kit_warning_days', 30, 'days', 'First aid kit warning', 'Show a first aid kit as Due soon this many days before its earliest item expires')
on conflict (key) do nothing;

-- Kits: one per van plus ~1 in 10 spares on the office shelf, per base (only added once)
insert into equipment_items (vehicle_id, base_id, kind, serial, position, expiry_date, demo_seed)
select null, b.id, 'firstaid', 'firstaid-' || b.id || '-' || g.n,
       case when g.n > nv.n then 'Spare' else null end,
       current_date + 20 + ((b.id * 97 + g.n * 53) % 700),       -- earliest item expiry, spread over ~2 years
       true
from bases b
cross join lateral (select count(*)::int as n from vehicles v where v.base_id = b.id and v.active) nv
cross join lateral generate_series(1, nv.n + greatest(1, round(nv.n / 10.0)::int)) as g(n)
where not exists (select 1 from equipment_items e where e.base_id = b.id and e.kind = 'firstaid');

with numbered as (
  select e.id, row_number() over (order by b.sort, b.name, e.id) as n
  from equipment_items e join bases b on b.id = e.base_id
  where e.kind = 'firstaid'
)
update equipment_items e set asset_no = 'FirstAid' || lpad(n.n::text, 3, '0')
from numbered n where n.id = e.id and e.asset_no is null;

-- Demo 1 story: two kits already out of date
update equipment_items set demo_missed = false where kind = 'firstaid' and demo_missed;
update equipment_items set demo_missed = true where kind = 'firstaid' and asset_no in ('FirstAid007', 'FirstAid140');

-- Restocks: the new expiry written on the label (kept separately so Reset demo puts kits back)
create table if not exists kit_restocks (
  id          int generated always as identity primary key,
  item_id     int not null references equipment_items(id),
  restocked_on date not null,
  new_expiry  date not null,
  recorded_at timestamptz not null default now(),
  recorded_by int,
  demo_seed   boolean not null default false
);

create or replace function restock_kit(p_item_id int, p_new_expiry date, p_person text)
returns int
language plpgsql security definer set search_path = neptsbi as $$
declare
  pid int;
begin
  perform check_rate_limit();
  pid := person_id_for(p_person, true);
  if not exists (select 1 from equipment_items where id = p_item_id and kind = 'firstaid' and active) then raise exception 'Kit not found'; end if;
  if p_new_expiry is null or p_new_expiry <= current_date then raise exception 'The new expiry must be after today'; end if;
  if p_new_expiry > current_date + interval '6 years' then raise exception 'That expiry is more than 6 years away – check the items'; end if;
  insert into kit_restocks (item_id, restocked_on, new_expiry, recorded_by) values (p_item_id, current_date, p_new_expiry, pid);
  return p_item_id;
end $$;

-- One row per kit
drop view if exists kit_register;
create view kit_register with (security_invoker = true) as
with k as (
  select e.id, e.asset_no, e.base_id, coalesce(e.position, '') = 'Spare' as spare,
    (select r.new_expiry from kit_restocks r where r.item_id = e.id order by r.recorded_at desc, r.id desc limit 1) as restocked_expiry,
    (select r.restocked_on from kit_restocks r where r.item_id = e.id order by r.recorded_at desc, r.id desc limit 1) as last_restock,
    case when e.demo_missed and coalesce(rule('demo_problems'), 0) = 1 then current_date - (e.id % 20 + 4) else e.expiry_date end as label_expiry
  from equipment_items e
  where e.kind = 'firstaid' and e.active
)
select id, asset_no, base_id, spare, last_restock,
  coalesce(restocked_expiry, label_expiry) as due_date,
  coalesce(restocked_expiry, label_expiry) - current_date as days_to_due,
  case
    when coalesce(restocked_expiry, label_expiry) < current_date                                   then 'Overdue'
    when coalesce(restocked_expiry, label_expiry) - current_date <= rule('kit_warning_days')       then 'Due soon'
    else 'OK'
  end as status
from k;

-- Daily check answers for first aid kits
alter table daily_checks drop constraint if exists daily_checks_item_check;
alter table daily_checks add constraint daily_checks_item_check check (item in ('defib', 'fire', 'firstaid'));
insert into daily_checks (vehicle_id, check_date, item, ok, note, recorded_at, demo_seed)
select v.id, d::date, 'firstaid', true, null, d::date + time '07:12', true
from vehicles v cross join generate_series(current_date - 13, current_date, interval '1 day') as d
where v.active and not exists (select 1 from daily_checks x where x.item = 'firstaid' and x.demo_seed);
update daily_checks dc set note = x.note
from (values ('AMB044', 'Plasters and wipes out of date'), ('AMB167', 'No first aid kit on board')) as x(reg, note)
join vehicles v on v.registration = x.reg
where dc.vehicle_id = v.id and dc.item = 'firstaid' and dc.check_date = current_date and dc.demo_seed;
select apply_daily_story();   -- notes → "no" in Demo 1, all "yes" in Demo 2

create or replace function log_daily_check(p_registration text, p_item text, p_ok boolean, p_note text, p_person text)
returns int
language plpgsql security definer set search_path = neptsbi as $$
declare
  vid int; pid int; new_id int;
begin
  perform check_rate_limit();
  pid := person_id_for(p_person, false);
  select id into vid from vehicles where registration = upper(trim(p_registration)) and active;
  if vid is null then raise exception 'Vehicle not found'; end if;
  if p_item not in ('defib', 'fire', 'firstaid') then raise exception 'Unknown check item'; end if;
  insert into daily_checks (vehicle_id, check_date, item, ok, note, recorded_by)
  values (vid, current_date, p_item, p_ok, nullif(left(trim(p_note), 300), ''), pid)
  returning id into new_id;
  return new_id;
end $$;

-- ---------- Demo clock and reset ----------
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
  update daily_checks     set check_date  = check_date + shift,
                              recorded_at = recorded_at + make_interval(days => shift) where true;
  update kit_restocks     set restocked_on = restocked_on + shift, new_expiry = new_expiry + shift,
                              recorded_at = recorded_at + make_interval(days => shift) where true;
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
  delete from deep_cleans where not demo_seed;           get diagnostics c = row_count; removed := removed + c;
  delete from booking_requests where not demo_seed;      get diagnostics c = row_count; removed := removed + c;
  delete from daily_checks where not demo_seed;          get diagnostics c = row_count; removed := removed + c;
  delete from kit_restocks where not demo_seed;          get diagnostics c = row_count; removed := removed + c;
  delete from equipment_items where not demo_seed;       get diagnostics c = row_count; removed := removed + c;
  update equipment_items set active = true where demo_seed and not active;
  update service_bookings set cancelled = false where demo_seed and cancelled;
  update mot_bookings set cancelled = false where demo_seed and cancelled;
  delete from vehicles where not demo_seed;
  perform roll_clock();
  perform apply_demo_story();
  perform apply_daily_story();
  update demo_clock set last_reset = now() where true;
  return removed;
end $$;

-- ---------- Access ----------
alter table kit_restocks enable row level security;
drop policy if exists "Anyone can read" on kit_restocks;
create policy "Anyone can read" on kit_restocks for select using (true);
grant select on kit_restocks, kit_register, daily_checks, vehicle_daily to anon, authenticated;
revoke execute on function restock_kit(int, date, text) from public;
grant execute on function restock_kit(int, date, text) to anon, authenticated;

commit;
notify pgrst, 'reload schema';
