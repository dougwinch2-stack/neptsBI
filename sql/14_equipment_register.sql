-- =====================================================================
-- neptsBI · 14_equipment_register.sql   (run after 01–13)
-- Defibs and fire extinguishers as each base's STOCK (Doug, 18 Dec): numbered Defib001…, Fire001…,
-- tested on the base's check day once a year. Nobody records which one is on which van.
-- The DAILY CHECK only says "one on board and working – yes / no" for each van; those answers are
-- kept in daily_checks (made up for the demo; later from our own check app or FSGB).
-- The old per-van view (vehicle_equipment) is left as it was, so neptsBI-1 keeps working.
-- Safe to run more than once.
-- =====================================================================
set search_path = neptsbi, public;
begin;

-- ---------- The register: each defib / extinguisher belongs to a base ----------
alter table equipment_items add column if not exists base_id smallint references bases(id);
alter table equipment_items alter column vehicle_id drop not null;
alter table equipment_items add column if not exists asset_no text;   -- Defib001, Fire001 …

update equipment_items e set base_id = v.base_id
from vehicles v where v.id = e.vehicle_id and e.base_id is null and e.kind in ('fire', 'defib');

-- Spares: about 1 in 10 more at each base (only added once)
insert into equipment_items (vehicle_id, base_id, kind, serial, position, demo_seed)
select null, b.id, k.kind, k.kind || '-spare-' || b.id || '-' || g.n, 'Spare', true
from bases b
cross join (values ('defib'), ('fire')) as k(kind)
cross join lateral generate_series(1, greatest(1, round((select count(*) from vehicles v where v.base_id = b.id) / 10.0)::int)) as g(n)
where not exists (select 1 from equipment_items e where e.base_id = b.id and e.kind = k.kind and e.position = 'Spare');

-- Numbers: Defib001…, Fire001… in base order (only for items without one)
with numbered as (
  select e.id, e.kind,
         row_number() over (partition by e.kind order by b.sort, b.name, e.position = 'Spare', e.id) as n
  from equipment_items e join bases b on b.id = e.base_id
  where e.kind in ('fire', 'defib')
)
update equipment_items e
set asset_no = case n.kind when 'defib' then 'Defib' else 'Fire' end || lpad(n.n::text, 3, '0')
from numbered n where n.id = e.id and e.asset_no is null;

-- Test results logged against one item (from the check day, or a spare tested later)
create or replace function log_item_check(p_item_id int, p_date date, p_result text, p_person text)
returns int
language plpgsql security definer set search_path = neptsbi as $$
declare
  pid int; k text;
begin
  perform check_rate_limit();
  pid := person_id_for(p_person, true);
  select kind into k from equipment_items where id = p_item_id and active and kind in ('fire', 'defib');
  if k is null then raise exception 'Item not found'; end if;
  if p_result not in ('Pass', 'Replaced') then raise exception 'Result must be Pass or Replaced'; end if;
  if p_date is null or p_date > current_date then raise exception 'The test date can''t be in the future'; end if;
  if p_date < current_date - 30 then raise exception 'The test date is more than 30 days ago'; end if;
  insert into equipment_checks (item_id, check_date, result, recorded_by) values (p_item_id, p_date, p_result, pid);
  return p_item_id;
end $$;

-- One row per defib / extinguisher: tested when, in date until, status
drop view if exists equipment_register;
create view equipment_register with (security_invoker = true) as
with days as (
  select cd.base_id, cd.kind,
    nth_weekday(extract(year from current_date)::int,     cd.month, cd.nth, cd.weekday) as this_year,
    nth_weekday(extract(year from current_date)::int - 1, cd.month, cd.nth, cd.weekday) as last_year,
    nth_weekday(extract(year from current_date)::int - 2, cd.month, cd.nth, cd.weekday) as year_before,
    nth_weekday(extract(year from current_date)::int + 1, cd.month, cd.nth, cd.weekday) as next_year
  from equipment_check_days cd
), sched as (
  select base_id, kind,
    case when this_year <= current_date then this_year else last_year end as last_check_day,
    case when this_year <= current_date then last_year else year_before end as prev_check_day,
    case when this_year >  current_date then this_year else next_year end as next_check_day
  from days
), items as (
  select e.id, e.asset_no, e.kind, e.base_id, e.position = 'Spare' as spare, t.check_months,
    (e.demo_missed and coalesce(rule('demo_problems'), 0) = 1
       and not exists (select 1 from equipment_checks ch where ch.item_id = e.id)) as missed,
    coalesce((select max(ch.check_date) from equipment_checks ch where ch.item_id = e.id and ch.result in ('Pass', 'Replaced')),
             case when e.demo_missed and coalesce(rule('demo_problems'), 0) = 1 then s.prev_check_day else s.last_check_day end) as last_check,
    s.last_check_day, s.next_check_day
  from equipment_items e
  join equipment_types t on t.key = e.kind
  join sched s on s.base_id = e.base_id and s.kind = e.kind
  where e.active and e.kind in ('fire', 'defib') and e.base_id is not null
), due as (
  select items.*, (date_trunc('month', last_check + make_interval(months => check_months)) + interval '1 month - 1 day')::date as due_date
  from items
)
select id, asset_no, kind, base_id, spare, missed, last_check, due_date, due_date - current_date as days_to_due,
  case
    when due_date < current_date                                  then 'Overdue'
    when due_date - current_date <= rule('mot_warning_days')      then 'Due soon'
    else 'OK'
  end as status,
  last_check_day, next_check_day,
  coalesce(next_check_day <= due_date, false) as booked,          -- the next check day comes before it runs out
  next_check_day as booking_date
from due;

-- ---------- Daily checks: "one on board and working" per van, per day ----------
create table if not exists daily_checks (
  id          int generated always as identity primary key,
  vehicle_id  int not null references vehicles(id),
  check_date  date not null,
  item        text not null check (item in ('defib', 'fire')),
  ok          boolean not null,
  note        text,
  recorded_at timestamptz not null default now(),
  recorded_by int,
  demo_seed   boolean not null default false
);
create index if not exists daily_checks_vehicle on daily_checks(vehicle_id, item, check_date desc);

-- Demo: the last 14 days, every van answers yes – except a couple of no's this morning (Demo 1 story)
insert into daily_checks (vehicle_id, check_date, item, ok, note, recorded_at, demo_seed)
select v.id, d::date, k.item, true, null, d::date + time '07:10', true
from vehicles v
cross join generate_series(current_date - 13, current_date, interval '1 day') as d
cross join (values ('defib'), ('fire')) as k(item)
where v.active and not exists (select 1 from daily_checks x where x.demo_seed);
update daily_checks dc set ok = false, note = x.note
from (values ('AMB058', 'defib', 'Defib missing from the saloon bracket'),
             ('AMB126', 'defib', 'Defib shows a battery fault light'),
             ('AMB031', 'fire',  'Extinguisher gauge in the red')) as x(reg, item, note)
join vehicles v on v.registration = x.reg
where dc.vehicle_id = v.id and dc.item = x.item and dc.check_date = current_date and dc.demo_seed;

-- Today's answer per van (latest answer today; a "No" is put right by a later "Yes")
drop view if exists vehicle_daily;
create view vehicle_daily with (security_invoker = true) as
select distinct on (vehicle_id, item) vehicle_id, item, check_date, ok, note, recorded_at
from daily_checks
where check_date = current_date
order by vehicle_id, item, recorded_at desc, id desc;

-- A daily check answer (crew; or the base manager after fitting a working one)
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
  if p_item not in ('defib', 'fire') then raise exception 'Unknown check item'; end if;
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
  update demo_clock       set data_date = current_date where true;
  return shift;
end $$;

-- Demo 2 (cleaning capacity) shows no daily-check problems either
create or replace function apply_daily_story() returns void
language sql security definer set search_path = neptsbi as $$
  update daily_checks set ok = (coalesce(rule('demo_story'), 1) <> 1 or note is null) where demo_seed;
$$;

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
alter table daily_checks enable row level security;
drop policy if exists "Anyone can read" on daily_checks;
create policy "Anyone can read" on daily_checks for select using (true);
grant select on daily_checks, vehicle_daily, equipment_register, equipment_items to anon, authenticated;
revoke execute on function log_item_check(int, date, text, text), log_daily_check(text, text, boolean, text, text) from public;
grant execute on function log_item_check(int, date, text, text), log_daily_check(text, text, boolean, text, text) to anon, authenticated;
revoke execute on function apply_daily_story() from public, anon, authenticated;

commit;
notify pgrst, 'reload schema';
