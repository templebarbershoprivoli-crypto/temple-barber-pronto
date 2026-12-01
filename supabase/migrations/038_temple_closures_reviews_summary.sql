-- Migration 038 (Milk Studio / Temple Barbershop)
--
-- 1. business_closures: days or periods when the shop is closed (holidays, closures).
--    Booking page and /api/book refuse any slot inside a closure.
-- 2. businesses.google_review_url: link sent in the post-visit message.
-- 3. businesses.daily_summary_enabled: evening Telegram recap of the day's
--    appointments with "Passato / Non passato" buttons.
-- 4. businesses.wa_template_reminder_1h: separate approved template for the
--    1-hour reminder (wa_template_reminder from migration 033 is used for 24h).

create table if not exists public.business_closures (
  id          uuid primary key default uuid_generate_v4(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  start_date  date not null,
  end_date    date not null,
  reason      text,
  created_at  timestamptz not null default now(),
  check (end_date >= start_date)
);

create index if not exists idx_business_closures_business
  on public.business_closures(business_id, start_date, end_date);

alter table public.business_closures enable row level security;

drop policy if exists "tenant_access_business_closures" on public.business_closures;
create policy "tenant_access_business_closures" on public.business_closures
  for all using (business_id in (select public.my_business_ids()))
  with check (business_id in (select public.my_business_ids()));

-- Public read of dates only matters for the booking page; reason is not sensitive ("Ferie").
drop policy if exists "public_read_business_closures" on public.business_closures;
create policy "public_read_business_closures" on public.business_closures
  for select using (true);

-- anon: /book/[slug] reads closure dates to grey out closed days
grant select on table public.business_closures to anon;
grant select, insert, update, delete on table public.business_closures to authenticated;
grant all on table public.business_closures to service_role;

alter table public.businesses
  add column if not exists google_review_url      text,
  add column if not exists daily_summary_enabled  boolean not null default true,
  add column if not exists wa_template_reminder_1h text;
