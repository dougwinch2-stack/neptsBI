-- =====================================================================
-- neptsBI · 17_overdue_plans.sql   (run after 01–16)
-- Overdue page (Doug, 25 Dec): nothing stays overdue without a reason and a plan.
--   The day an item goes overdue, whoever acts next adds a reason (from a short list, so the
--   reasons can be counted), a next step and a date (no more than overdue_plan_days away).
--   Status is worked out in the app: No reason / Has a plan / Plan missed.
--   Escalation: no reason after overdue_reason_days → the sponsor; plan missed twice → head of ops.
--   item_key names the thing that's overdue, e.g. "mot:AMB017", "kit:FirstAid007", "training:..."
-- Also switches on the Training Manager sign-in tile.
-- Safe to run more than once.
-- =====================================================================
set search_path = neptsbi, public;
begin;

insert into rules (key, value, unit, label, description) values
  ('overdue_reason_days', 1, 'working days', 'Reason needed within', 'An overdue item with no reason after this many working days goes to the sponsor'),
  ('overdue_plan_days', 7, 'days', 'Next step no further away than', 'The date on an overdue plan can be at most this many days ahead'),
  ('overdue_misses_to_top', 2, 'plans', 'Missed plans before head of operations', 'After this many missed plan dates the item goes to the head of operations')
on conflict (key) do nothing;

update roles set available = true where key = 'training';
insert into people (code, name, role_key, featured, sort)
select 'training', 'Training Manager', 'training', true, 40
where not exists (select 1 from people where code = 'training');

create table if not exists overdue_plans (
  id           int generated always as identity primary key,
  item_key     text not null,
  base_id      int references bases(id),
  reason_type  text not null check (reason_type in ('Operational pressure', 'Not enough staff', 'Waiting on garage / supplier',
                 'Waiting on another team', 'Vehicle not available', 'Person not available', 'Other')),
  reason       text,
  next_step    text not null,
  plan_date    date not null,
  recorded_at  timestamptz not null default now(),
  recorded_by  int references people(id),
  demo_seed    boolean not null default false
);
create index if not exists overdue_plans_item on overdue_plans(item_key, recorded_at desc);

create or replace function add_overdue_plan(p_item text, p_base int, p_type text, p_reason text, p_step text, p_date date, p_person text)
returns int
language plpgsql security definer set search_path = neptsbi as $$
declare
  pid int; new_id int; maxd int := coalesce(rule('overdue_plan_days'), 7);
begin
  perform check_rate_limit();
  pid := person_id_for(p_person, false);            -- whoever acts next: managers, training team, crews
  if coalesce(length(trim(p_item)), 0) < 3 then raise exception 'Unknown item'; end if;
  if coalesce(length(trim(p_step)), 0) < 3 then raise exception 'Say what happens next'; end if;
  if p_date is null or p_date < current_date then raise exception 'The date can''t be in the past'; end if;
  if p_date > current_date + maxd then raise exception 'Pick a date within % days', maxd; end if;
  if p_type = 'Other' and coalesce(length(trim(p_reason)), 0) < 3 then raise exception 'Give the reason'; end if;
  insert into overdue_plans (item_key, base_id, reason_type, reason, next_step, plan_date, recorded_by)
  values (left(trim(p_item), 120), p_base, p_type, left(trim(coalesce(p_reason, '')), 300), left(trim(p_step), 300), p_date, pid)
  returning id into new_id;
  return new_id;
end $$;

create or replace view overdue_plan_list as
  select o.id, o.item_key, o.base_id, o.reason_type, o.reason, o.next_step, o.plan_date, o.recorded_at,
         p.name as recorded_by_name, r.label as recorded_by_role
  from overdue_plans o left join people p on p.id = o.recorded_by left join roles r on r.key = p.role_key;

-- ---------- Demo clock and reset (adds overdue_plans to the versions in 16) ----------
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
alter table overdue_plans enable row level security;
drop policy if exists "Anyone can read" on overdue_plans;
create policy "Anyone can read" on overdue_plans for select using (true);
grant select on overdue_plans, overdue_plan_list to anon, authenticated;
revoke execute on function add_overdue_plan(text, int, text, text, text, date, text) from public;
grant execute on function add_overdue_plan(text, int, text, text, text, date, text) to anon, authenticated;

commit;
