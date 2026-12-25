-- =====================================================================
-- neptsBI · 18_area_checks.sql   (run after 01–17)
-- Checks and audits done on the phone (Doug, 25 Dec – "follow the strict rules"):
--   spot        van spot check (IPC policy: 2 vans a week per base) – exterior, cab, saloon, equipment
--   uniform     uniform & hand hygiene check of one person (5 a week at bases of 40+ staff, else 2)
--   housekeeping, coshh   monthly audits per base
--   base        daily base safety checks (oxygen store, fire exits, clinical waste, toilets, CCTV, keys, batteries)
-- Missed ones show on the Overdue page, which asks for a reason and a plan (17).
-- Demo history: about 2 weeks of checks, with some missed on purpose. Rolls with the demo clock.
-- Safe to run more than once.
-- =====================================================================
set search_path = neptsbi, public;
begin;

insert into rules (key, value, unit, label, description) values
  ('spot_checks_per_week', 2, 'vans', 'Van spot checks a week', 'IPC policy: van spot checks each base must do every week'),
  ('uniform_checks_big', 5, 'staff', 'Uniform checks a week (big base)', 'Uniform & hand hygiene checks a week at bases with at least uniform_big_staff staff'),
  ('uniform_checks_small', 2, 'staff', 'Uniform checks a week (small base)', 'Uniform & hand hygiene checks a week at smaller bases'),
  ('uniform_big_staff', 40, 'staff', 'Big base from', 'Staff numbers at which a base does the higher number of uniform checks')
on conflict (key) do nothing;

create table if not exists area_checks (
  id           int generated always as identity primary key,
  kind         text not null check (kind in ('spot', 'uniform', 'housekeeping', 'coshh', 'base')),
  base_id      int not null references bases(id),
  vehicle_id   int references vehicles(id),
  item         text,                       -- base check name, or who was checked for uniform
  score        numeric check (score between 0 and 100),
  passed       boolean not null,
  note         text,
  done_on      date not null default current_date,
  recorded_at  timestamptz not null default now(),
  recorded_by  int references people(id),
  demo_seed    boolean not null default false
);
create index if not exists area_checks_base_kind on area_checks(base_id, kind, done_on desc);

create or replace function log_area_check(p_kind text, p_base int, p_vehicle int, p_item text, p_score numeric, p_passed boolean, p_note text, p_person text)
returns int
language plpgsql security definer set search_path = neptsbi as $$
declare
  pid int; new_id int;
begin
  perform check_rate_limit();
  pid := person_id_for(p_person, true);
  if p_kind not in ('spot', 'uniform', 'housekeeping', 'coshh', 'base') then raise exception 'Unknown check'; end if;
  if not exists (select 1 from bases where id = p_base) then raise exception 'Unknown base'; end if;
  if p_kind = 'spot' and not exists (select 1 from vehicles where id = p_vehicle and base_id = p_base) then raise exception 'Pick a van from this base'; end if;
  if p_kind in ('base', 'uniform') and coalesce(length(trim(p_item)), 0) < 2 then raise exception 'Say what was checked'; end if;
  if not p_passed and coalesce(length(trim(p_note)), 0) < 3 then raise exception 'Say what was wrong'; end if;
  insert into area_checks (kind, base_id, vehicle_id, item, score, passed, note, recorded_by)
  values (p_kind, p_base, case when p_kind = 'spot' then p_vehicle end, left(trim(coalesce(p_item, '')), 80), p_score, p_passed,
          left(trim(coalesce(p_note, '')), 300), pid)
  returning id into new_id;
  return new_id;
end $$;

create or replace view area_check_list as
  select a.id, a.kind, a.base_id, a.vehicle_id, v.registration, a.item, a.score, a.passed, a.note, a.done_on, a.recorded_at,
         p.name as recorded_by_name
  from area_checks a left join vehicles v on v.id = a.vehicle_id left join people p on p.id = a.recorded_by;

-- ---------- Demo history (only once) ----------
do $$
declare
  b record; d int; k int; vid int; items text[] := array['Oxygen store locked and signed', 'Fire exits clear', 'Clinical waste bin',
    'Toilets and wash stations', 'CCTV working', 'Key cupboard', 'Stretcher batteries charged'];
  wk_start date := date_trunc('week', current_date)::date; big boolean;
begin
  if exists (select 1 from area_checks where demo_seed) then return; end if;
  for b in select id, (select count(*) from vehicles where base_id = bases.id) as vans from bases order by id loop
    big := b.vans * 2.08 >= 40;
    -- van spot checks: last week one short at the bigger bases; this week one done at half the bases
    for k in 1 .. (case when b.vans >= 60 then 1 else 2 end) loop
      select id into vid from vehicles where base_id = b.id order by md5(id::text || k::text || 'lw') limit 1;
      insert into area_checks (kind, base_id, vehicle_id, score, passed, note, done_on, demo_seed)
      values ('spot', b.id, vid, case when k = 2 and b.id % 3 = 0 then 75 else 100 end, not (k = 2 and b.id % 3 = 0),
              case when k = 2 and b.id % 3 = 0 then 'Saloon: blood stain on stretcher mattress cover' end, wk_start - 7 + k * 2, true);
    end loop;
    if b.id % 2 = 1 then
      select id into vid from vehicles where base_id = b.id order by md5(id::text || 'tw') limit 1;
      insert into area_checks (kind, base_id, vehicle_id, score, passed, done_on, demo_seed)
      values ('spot', b.id, vid, 100, true, greatest(wk_start, current_date - 1), true);
    end if;
    -- uniform & hand hygiene: last week a couple short at big bases
    for k in 1 .. (case when big then 3 else 2 end) loop
      insert into area_checks (kind, base_id, item, passed, done_on, demo_seed)
      values ('uniform', b.id, 'Driver ' || lpad((b.id * 100 + k * 7)::text, 3, '0'), true, wk_start - 6 + k, true);
    end loop;
    -- monthly audits: last month done, except housekeeping at two bases
    if b.id not in (2, 5) then
      insert into area_checks (kind, base_id, passed, done_on, demo_seed) values ('housekeeping', b.id, true, date_trunc('month', current_date)::date - 10, true);
    end if;
    insert into area_checks (kind, base_id, passed, done_on, demo_seed) values ('coshh', b.id, true, date_trunc('month', current_date)::date - 12, true);
    -- daily base checks for the last 14 days, a few missed
    for d in 1 .. 14 loop
      for k in 1 .. array_length(items, 1) loop
        if (b.id * 7 + d * 3 + k) % 11 <> 0 then
          insert into area_checks (kind, base_id, item, passed, note, done_on, demo_seed)
          values ('base', b.id, items[k], not (d = 3 and k = 1 and b.id = 1),
                  case when d = 3 and k = 1 and b.id = 1 then 'Cage left unlocked – locked and reported' end, current_date - d, true);
        end if;
      end loop;
    end loop;
  end loop;
end $$;

-- ---------- Demo clock and reset (adds area_checks to the versions in 17) ----------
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
  update vehicle_problems set reported_at = reported_at + make_interval(days => shift),
                              closed_at = closed_at + make_interval(days => shift),
                              safe_at = safe_at + make_interval(days => shift),
                              seed_closed_at = seed_closed_at + make_interval(days => shift) where true;
  update problem_reports  set reported_at = reported_at + make_interval(days => shift) where true;
  update overdue_plans    set plan_date = plan_date + shift,
                              recorded_at = recorded_at + make_interval(days => shift) where true;
  update area_checks      set done_on = done_on + shift,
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
  delete from problem_reports where not demo_seed;       get diagnostics c = row_count; removed := removed + c;
  delete from vehicle_problems where not demo_seed;      get diagnostics c = row_count; removed := removed + c;
  delete from overdue_plans where not demo_seed;         get diagnostics c = row_count; removed := removed + c;
  delete from area_checks where not demo_seed;           get diagnostics c = row_count; removed := removed + c;
  delete from equipment_items where not demo_seed;       get diagnostics c = row_count; removed := removed + c;
  update equipment_items set active = true where demo_seed and not active;
  update service_bookings set cancelled = false where demo_seed and cancelled;
  update mot_bookings set cancelled = false where demo_seed and cancelled;
  delete from vehicles where not demo_seed;
  perform roll_clock();
  perform apply_demo_story();
  perform apply_daily_story();
  perform apply_problem_story();
  update demo_clock set last_reset = now() where true;
  return removed;
end $$;

-- ---------- Access ----------
alter table area_checks enable row level security;
drop policy if exists "Anyone can read" on area_checks;
create policy "Anyone can read" on area_checks for select using (true);
grant select on area_checks, area_check_list to anon, authenticated;
revoke execute on function log_area_check(text, int, int, text, numeric, boolean, text, text) from public;
grant execute on function log_area_check(text, int, int, text, numeric, boolean, text, text) to anon, authenticated;

commit;
