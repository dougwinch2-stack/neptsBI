-- =====================================================================
-- neptsBI · 16_vehicle_problems.sql   (run after 01–15)
-- Crews report vehicle problems; everyone can see each van's list – what was reported, and who
-- dealt with it or decided not to (Doug, 18 Dec). Simple first version of the CI hub (no AI yet).
--   Status: Open → In progress (someone took it) → Fixed (note) / Not fixing (reason required)
--   SAFETY problems make the van VOR until it's fixed or a manager confirms it's safe (starting
--   point – to review). Reporters show as their group ("Canvey crew"); whoever dealt with it is named.
--   "Same problem" adds a report to an open problem instead of a duplicate.
-- Safe to run more than once.
-- =====================================================================
set search_path = neptsbi, public;
begin;

create table if not exists vehicle_problems (
  id            int generated always as identity primary key,
  vehicle_id    int not null references vehicles(id),
  description   text not null,
  safety        boolean not null default false,
  status        text not null default 'Open' check (status in ('Open', 'In progress', 'Fixed', 'Not fixing')),
  owner_id      int references people(id),
  outcome_note  text,
  safe_by       int references people(id),          -- a manager confirmed it's safe to use (clears VOR)
  safe_at       timestamptz,
  reported_at   timestamptz not null default now(),
  reported_by   int references people(id),
  closed_at     timestamptz,
  closed_by     int references people(id),
  demo_seed     boolean not null default false,
  -- the demo's starting position, so Reset demo can put seeded problems back
  seed_status   text, seed_owner int, seed_note text, seed_closed_at timestamptz, seed_closed_by int
);
create index if not exists vehicle_problems_vehicle on vehicle_problems(vehicle_id, reported_at desc);

create table if not exists problem_reports (     -- extra reports of the same problem ("Same problem")
  id          int generated always as identity primary key,
  problem_id  int not null references vehicle_problems(id) on delete cascade,
  note        text,
  reported_at timestamptz not null default now(),
  reported_by int references people(id),
  demo_seed   boolean not null default false
);

-- ---------- Functions ----------
create or replace function report_problem(p_registration text, p_text text, p_safety boolean, p_person text)
returns int
language plpgsql security definer set search_path = neptsbi as $$
declare
  vid int; pid int; new_id int;
begin
  perform check_rate_limit();
  pid := person_id_for(p_person, false);            -- crews can report
  select id into vid from vehicles where registration = upper(trim(p_registration)) and active;
  if vid is null then raise exception 'Vehicle not found'; end if;
  if coalesce(length(trim(p_text)), 0) < 3 then raise exception 'Say what the problem is'; end if;
  insert into vehicle_problems (vehicle_id, description, safety, reported_by)
  values (vid, left(trim(p_text), 500), coalesce(p_safety, false), pid)
  returning id into new_id;
  return new_id;
end $$;

create or replace function same_problem(p_problem_id int, p_note text, p_person text)
returns int
language plpgsql security definer set search_path = neptsbi as $$
declare
  pid int;
begin
  perform check_rate_limit();
  pid := person_id_for(p_person, false);
  if not exists (select 1 from vehicle_problems where id = p_problem_id and status in ('Open', 'In progress')) then
    raise exception 'That problem has been closed – report it as new';
  end if;
  insert into problem_reports (problem_id, note, reported_by) values (p_problem_id, nullif(left(trim(p_note), 500), ''), pid);
  return p_problem_id;
end $$;

-- p_action: take | fixed | notfixing | safe | reopen
create or replace function update_problem(p_problem_id int, p_action text, p_note text, p_person text)
returns int
language plpgsql security definer set search_path = neptsbi as $$
declare
  pid int; pr vehicle_problems;
begin
  perform check_rate_limit();
  pid := person_id_for(p_person, true);             -- managers and fleet only
  select * into pr from vehicle_problems where id = p_problem_id;
  if pr.id is null then raise exception 'Problem not found'; end if;
  if p_action = 'take' then
    if pr.status not in ('Open', 'In progress') then raise exception 'That problem is already closed'; end if;
    update vehicle_problems set status = 'In progress', owner_id = pid where id = pr.id;
  elsif p_action = 'fixed' then
    if pr.status not in ('Open', 'In progress') then raise exception 'That problem is already closed'; end if;
    update vehicle_problems set status = 'Fixed', outcome_note = nullif(left(trim(p_note), 500), ''),
      owner_id = coalesce(owner_id, pid), closed_at = now(), closed_by = pid where id = pr.id;
  elsif p_action = 'notfixing' then
    if pr.status not in ('Open', 'In progress') then raise exception 'That problem is already closed'; end if;
    if coalesce(length(trim(p_note)), 0) < 3 then raise exception 'Give the reason for not fixing it'; end if;
    update vehicle_problems set status = 'Not fixing', outcome_note = left(trim(p_note), 500),
      owner_id = coalesce(owner_id, pid), closed_at = now(), closed_by = pid where id = pr.id;
  elsif p_action = 'safe' then
    if not pr.safety then raise exception 'Not a safety problem'; end if;
    update vehicle_problems set safe_by = pid, safe_at = now(),
      outcome_note = coalesce(nullif(left(trim(p_note), 500), ''), outcome_note) where id = pr.id;
  else
    raise exception 'Unknown action';
  end if;
  return pr.id;
end $$;

-- ---------- One row per problem, ready for the screens ----------
drop view if exists problem_list;
create view problem_list with (security_invoker = true) as
select pr.id, pr.vehicle_id, v.registration, v.base_id, b.name as base_name, pr.description, pr.safety, pr.status,
  pr.outcome_note, pr.reported_at, pr.closed_at, pr.safe_at,
  -- reporter shown as their group only; whoever dealt with it is named
  case when rp.role_key = 'driver' then coalesce(rb.name, '') || ' crew' else coalesce(rp.name, 'Unknown') end as reported_by,
  ow.name as owner_name, cl.name as closed_by_name, sf.name as safe_by_name,
  1 + (select count(*) from problem_reports r where r.problem_id = pr.id) as reports,
  (select max(r.reported_at) from problem_reports r where r.problem_id = pr.id) as last_report_at,
  (pr.safety and pr.status in ('Open', 'In progress') and pr.safe_at is null) as vor,
  (current_date - pr.reported_at::date) as days_open
from vehicle_problems pr
join vehicles v on v.id = pr.vehicle_id
join bases b on b.id = v.base_id
left join people rp on rp.id = pr.reported_by
left join bases rb on rb.id = rp.base_id
left join people ow on ow.id = pr.owner_id
left join people cl on cl.id = pr.closed_by
left join people sf on sf.id = pr.safe_by;

-- ---------- Demo problems (added once) ----------
insert into vehicle_problems (vehicle_id, description, safety, status, owner_id, outcome_note, reported_at, reported_by,
                              closed_at, closed_by, demo_seed, seed_status, seed_owner, seed_note, seed_closed_at, seed_closed_by)
select v.id, d.descr, d.safety, d.status, ow.id, d.note, now() - make_interval(days => d.ago, hours => 3), rp.id,
       case when d.status in ('Fixed', 'Not fixing') then now() - make_interval(days => d.closed_ago) end,
       case when d.status in ('Fixed', 'Not fixing') then ow.id end,
       true, d.status, ow.id, d.note,
       case when d.status in ('Fixed', 'Not fixing') then now() - make_interval(days => d.closed_ago) end,
       case when d.status in ('Fixed', 'Not fixing') then ow.id end
from (values
  ('AMB058', 'No spill kit on board and none in the base store', true,  'Open',        null,          null, 0, 0, 'driver-001'),
  ('AMB090', 'Brakes squeal when stopping, getting worse',      true,  'In progress', 'admin',       null, 6, 0, 'driver-002'),
  ('AMB023', 'Wheelchair restraint strap frayed on rear left',  true,  'Open',        null,          null, 1, 0, 'driver-003'),
  ('AMB041', 'Cab heater blowing cold air',                     false, 'Open',        null,          null, 9, 0, 'driver-001'),
  ('AMB012', 'Nearside wing mirror cracked',                    false, 'Fixed',       'base-canvey', 'Mirror glass replaced', 12, 5, 'driver-002'),
  ('AMB067', 'Saloon light flickers',                           false, 'Not fixing',  'admin',       'Loose bulb, reseated – van is due for replacement in January', 20, 18, 'driver-003'),
  ('AMB077', 'Tail lift slow to come down',                     false, 'In progress', 'admin',       null, 4, 0, 'driver-001'),
  ('AMB120', 'Radio crackles, hard to hear control',            false, 'Open',        null,          null, 3, 0, 'driver-004'),
  ('AMB133', 'Side step loose',                                 true,  'Fixed',       'admin',       'Step bolts tightened, checked', 8, 6, 'driver-005'),
  ('AMB180', 'Engine warning light on and off',                 false, 'Open',        null,          null, 2, 0, 'driver-007'),
  ('AMB221', 'Rear door seal letting water in',                 false, 'In progress', 'base-base-x1', null, 15, 0, 'driver-010'),
  ('AMB290', 'Stretcher locking pin sticks',                    true,  'Open',        null,          null, 0, 0, 'driver-014')
) as d(reg, descr, safety, status, owner_code, note, ago, closed_ago, reporter)
join vehicles v on v.registration = d.reg
left join people ow on ow.code = d.owner_code
left join people rp on rp.code = d.reporter
where not exists (select 1 from vehicle_problems x where x.demo_seed);

-- Squeaky brakes reported three times (repeat fault)
insert into problem_reports (problem_id, note, reported_at, reported_by, demo_seed)
select pr.id, x.note, now() - make_interval(days => x.ago), p.id, true
from vehicle_problems pr join vehicles v on v.id = pr.vehicle_id
cross join (values ('Still squealing', 4, 'driver-003'), ('Brakes noisy again this morning', 1, 'driver-001')) as x(note, ago, code)
join people p on p.code = x.code
where v.registration = 'AMB090' and pr.demo_seed and not exists (select 1 from problem_reports r where r.demo_seed);

-- Demo 2 shows no open problems (everything else green); Demo 1 shows the seeded ones as they were
create or replace function apply_problem_story() returns void
language sql security definer set search_path = neptsbi as $$
  update vehicle_problems set status = seed_status, owner_id = seed_owner, outcome_note = seed_note,
    closed_at = seed_closed_at, closed_by = seed_closed_by, safe_by = null, safe_at = null
  where demo_seed;
  update vehicle_problems set status = 'Fixed', owner_id = coalesce(owner_id, (select id from people where code = 'admin')),
    closed_by = (select id from people where code = 'admin'), closed_at = now() - interval '1 day',
    outcome_note = coalesce(outcome_note, 'Fixed')
  where demo_seed and status in ('Open', 'In progress') and coalesce(rule('demo_story'), 1) <> 1;
$$;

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
  update vehicle_problems set reported_at = reported_at + make_interval(days => shift),
                              closed_at = closed_at + make_interval(days => shift),
                              safe_at = safe_at + make_interval(days => shift),
                              seed_closed_at = seed_closed_at + make_interval(days => shift) where true;
  update problem_reports  set reported_at = reported_at + make_interval(days => shift) where true;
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
alter table vehicle_problems enable row level security;
alter table problem_reports enable row level security;
drop policy if exists "Anyone can read" on vehicle_problems;
drop policy if exists "Anyone can read" on problem_reports;
create policy "Anyone can read" on vehicle_problems for select using (true);
create policy "Anyone can read" on problem_reports for select using (true);
grant select on vehicle_problems, problem_reports, problem_list to anon, authenticated;
revoke execute on function report_problem(text, text, boolean, text), same_problem(int, text, text),
  update_problem(int, text, text, text) from public;
grant execute on function report_problem(text, text, boolean, text), same_problem(int, text, text),
  update_problem(int, text, text, text) to anon, authenticated;
revoke execute on function apply_problem_story() from public, anon, authenticated;

commit;
notify pgrst, 'reload schema';
