-- Office Buddy - Supabase database setup (blank blueprint)
-- Paste into Supabase > SQL Editor and run once.
-- Every table is scoped to the logged-in business owner (auth.uid()) with Row Level Security.

create extension if not exists "pgcrypto";

-- ---------- Business profile (one row per owner) ----------
create table if not exists profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  business_name text not null default '',
  owner_name    text default '',
  phone         text default '',
  email         text default '',
  company_reg   text default '',
  plumber_reg   text default '',
  logo_path     text,                       -- path in the 'logos' storage bucket
  vat_enabled   boolean not null default false,
  vat_rate      numeric(5,2) not null default 15.00,
  vat_number    text default '',
  bank_name     text default '',
  account_name  text default '',
  account_no    text default '',
  branch_code   text default '',
  invoice_prefix text default '',
  next_invoice_no integer not null default 1,
  next_job_no   integer not null default 1,
  next_quote_no integer not null default 1,
  quote_terms   text default '',
  terms         text default '',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- ---------- Clients (CRM) ----------
create table if not exists clients (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name       text not null,
  contact_person text default '',
  phone      text default '',              -- WhatsApp number
  email      text default '',
  address    text default '',
  notes      text default '',
  created_at timestamptz not null default now()
);
create index if not exists clients_owner_idx on clients(owner_id);

-- ---------- Job cards ----------
create table if not exists job_cards (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  job_no      integer not null,
  client_id   uuid not null references clients(id) on delete restrict,
  job_date    date not null default current_date,
  site        text default '',
  status      text not null default 'open' check (status in ('open','in_progress','completed','invoiced')),
  description text default '',
  work_notes  text default '',             -- "explain what was done"
  invoice_id  uuid,                         -- set when invoiced (FK added below)
  created_at  timestamptz not null default now(),
  unique (owner_id, job_no)
);
create index if not exists job_cards_owner_idx on job_cards(owner_id);

-- ---------- Invoices ----------
create table if not exists invoices (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  invoice_no   integer not null,
  client_id    uuid not null references clients(id) on delete restrict,
  job_card_id  uuid references job_cards(id) on delete set null,
  invoice_date date not null default current_date,
  description  text default '',
  notes        text default '',
  vat_enabled  boolean not null default false,  -- copied from profile when created, can be changed per invoice
  vat_rate     numeric(5,2) not null default 15.00,
  sent_at      timestamptz,
  pdf_path     text,                             -- last generated PDF in 'documents' bucket
  created_at   timestamptz not null default now(),
  unique (owner_id, invoice_no)
);
create index if not exists invoices_owner_idx on invoices(owner_id);

-- job_cards.invoice_id is a plain reference (no FK) so the app can save job and invoice in any order

-- ---------- Line items (shared by job cards and invoices) ----------
create table if not exists line_items (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  job_card_id uuid references job_cards(id) on delete cascade,
  invoice_id  uuid references invoices(id) on delete cascade,
  kind        text not null check (kind in ('material','labour','sundry')),
  description text not null default '',
  qty         numeric(10,2) not null default 1,
  unit_price  numeric(12,2) not null default 0,
  amount      numeric(12,2) generated always as (round(qty * unit_price, 2)) stored,
  sort_order  integer not null default 0,
  price_item_id uuid,
  quote_id    uuid  -- FK added after quotes table
);
create index if not exists line_items_invoice_idx on line_items(invoice_id);
create index if not exists line_items_job_idx on line_items(job_card_id);
create index if not exists line_items_owner_idx on line_items(owner_id);

-- ---------- Price list (preset labour rates and materials) ----------
create table if not exists price_items (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind        text not null check (kind in ('material','labour','sundry')),
  description text not null,
  unit        text not null default 'each',      -- each, hr, m, bag, day, kg, l
  unit_price  numeric(12,2) not null default 0,
  is_default_labour boolean not null default false, -- pre-filled on new job cards
  active      boolean not null default true,
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now()
);
create index if not exists price_items_owner_idx on price_items(owner_id, kind);

-- ---------- Payments ----------
create table if not exists payments (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  invoice_id   uuid not null references invoices(id) on delete cascade,
  payment_date date not null default current_date,
  amount       numeric(12,2) not null check (amount > 0),
  method       text not null default 'EFT' check (method in ('EFT','Cash','Card')),
  reference    text default '',
  created_at   timestamptz not null default now()
);
create index if not exists payments_invoice_idx on payments(invoice_id);
create index if not exists payments_owner_idx on payments(owner_id);

-- ---------- Send log (WhatsApp / email) ----------
create table if not exists send_log (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  doc_type   text not null check (doc_type in ('invoice','statement','reminder','quote')),
  quote_id   uuid,
  invoice_id uuid references invoices(id) on delete set null,
  client_id  uuid references clients(id) on delete set null,
  channel    text not null check (channel in ('whatsapp','email')),
  sent_to    text not null,
  sent_at    timestamptz not null default now()
);
create index if not exists send_log_owner_idx on send_log(owner_id);



-- ---------- Quotes ----------
create table if not exists quotes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  quote_no integer not null,
  client_id uuid not null references clients(id) on delete restrict,
  quote_date date not null default current_date,
  valid_until date,
  status text not null default 'draft' check (status in ('draft','sent','accepted','declined')),
  description text default '', notes text default '',
  vat_enabled boolean not null default false, vat_rate numeric(5,2) not null default 15.00,
  job_card_id uuid, invoice_id uuid, sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique (owner_id, quote_no)
);
create index if not exists quotes_owner_idx on quotes(owner_id);
alter table line_items add constraint line_items_quote_fk foreign key (quote_id) references quotes(id) on delete cascade;
alter table line_items add constraint line_items_one_parent check (num_nonnulls(job_card_id, invoice_id, quote_id) = 1);
create index if not exists line_items_quote_idx on line_items(quote_id);
alter table send_log add constraint send_log_quote_fk foreign key (quote_id) references quotes(id) on delete set null;

-- ---------- Totals view (auto-calculated) ----------
create or replace view invoice_totals with (security_invoker = true) as
select
  i.id as invoice_id,
  i.owner_id,
  i.client_id,
  i.invoice_no,
  i.invoice_date,
  coalesce(sum(li.amount) filter (where li.kind = 'material'), 0)              as materials,
  coalesce(sum(li.amount) filter (where li.kind = 'labour'), 0)                as labour,
  coalesce(sum(li.amount), 0)                                                  as subtotal,
  case when i.vat_enabled then round(coalesce(sum(li.amount),0) * i.vat_rate / 100, 2) else 0 end as vat,
  coalesce(sum(li.amount), 0)
    + case when i.vat_enabled then round(coalesce(sum(li.amount),0) * i.vat_rate / 100, 2) else 0 end as total,
  coalesce((select sum(p.amount) from payments p where p.invoice_id = i.id), 0) as paid,
  coalesce(sum(li.amount) filter (where li.kind = 'sundry'), 0) as sundries
from invoices i
left join line_items li on li.invoice_id = i.id
group by i.id;

create or replace view invoice_balances with (security_invoker = true) as
select t.*,
  greatest(t.total - t.paid, 0) as balance,
  case when t.total > 0 and t.total - t.paid <= 0 then 'paid'
       when t.paid > 0 then 'part_paid'
       else 'unpaid' end as status
from invoice_totals t;

-- ---------- Turn a job card into an invoice in one call ----------
create or replace function invoice_from_job(p_job_id uuid)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  v_job job_cards%rowtype;
  v_prof profiles%rowtype;
  v_inv uuid;
begin
  select * into v_job from job_cards where id = p_job_id and owner_id = auth.uid();
  if not found then raise exception 'Job card not found'; end if;
  if v_job.invoice_id is not null then return v_job.invoice_id; end if;

  select * into v_prof from profiles where id = auth.uid() for update;

  insert into invoices (invoice_no, client_id, job_card_id, description, notes, vat_enabled, vat_rate)
  values (v_prof.next_invoice_no, v_job.client_id, v_job.id, v_job.description, v_job.work_notes, v_prof.vat_enabled, v_prof.vat_rate)
  returning id into v_inv;

  insert into line_items (invoice_id, kind, description, qty, unit_price, sort_order)
  select v_inv, kind, description, qty, unit_price, sort_order
  from line_items where job_card_id = v_job.id;

  update profiles set next_invoice_no = next_invoice_no + 1, updated_at = now() where id = auth.uid();
  update job_cards set invoice_id = v_inv, status = 'invoiced' where id = v_job.id;
  return v_inv;
end $$;

-- ---------- Create profile row on sign-up ----------
create or replace function handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, email) values (new.id, new.email) on conflict do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

-- ---------- Row Level Security ----------
alter table profiles   enable row level security;
alter table clients    enable row level security;
alter table job_cards  enable row level security;
alter table invoices   enable row level security;
alter table line_items enable row level security;
alter table payments   enable row level security;
alter table send_log   enable row level security;
alter table price_items enable row level security;
alter table quotes      enable row level security;

drop policy if exists "own profile" on profiles;
create policy "own profile" on profiles for all to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

do $$
declare t text;
begin
  foreach t in array array['clients','job_cards','invoices','line_items','payments','send_log','price_items','quotes'] loop
    execute format('drop policy if exists "own rows" on %I', t);
    execute format('create policy "own rows" on %I for all to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()))', t);
  end loop;
end $$;

-- ---------- Storage buckets ----------
insert into storage.buckets (id, name, public) values ('logos','logos', false) on conflict do nothing;
insert into storage.buckets (id, name, public) values ('documents','documents', false) on conflict do nothing;

-- Files live under "<user id>/..." so each owner only sees their own
drop policy if exists "own files" on storage.objects;
create policy "own files" on storage.objects for all to authenticated
  using (bucket_id in ('logos','documents') and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id in ('logos','documents') and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ═══════════════════════════════════════════════════════════════
-- Madelain Clark · Appointly — database setup
-- Run once in the Supabase SQL editor.
-- Studio (admin) login email: madelainclark@gmail.com
-- ═══════════════════════════════════════════════════════════════

-- Who counts as studio admin
create or replace function public.is_studio_admin()
returns boolean language sql stable as $$
  select coalesce(auth.jwt() ->> 'email', '') in ('madelainclark@gmail.com');
$$;

-- ── Client profiles (booking portal; "profiles" is used by Office Buddy) ──
create table if not exists public.client_profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  email       text,
  full_name   text,
  phone       text,
  company     text,          -- used as "Wedding / Event date"
  avatar_url  text,
  provider    text default 'email',
  updated_at  timestamptz default now()
);
alter table public.client_profiles enable row level security;

drop policy if exists "own profile read"   on public.client_profiles;
drop policy if exists "own profile insert" on public.client_profiles;
drop policy if exists "own profile update" on public.client_profiles;
drop policy if exists "admin reads profiles" on public.client_profiles;
create policy "own profile read"   on public.client_profiles for select to authenticated using (id = auth.uid());
create policy "own profile insert" on public.client_profiles for insert to authenticated with check (id = auth.uid());
create policy "own profile update" on public.client_profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy "admin reads profiles" on public.client_profiles for select to authenticated using (public.is_studio_admin());

-- ── Bookings ──
create table if not exists public.bookings (
  id               uuid primary key default gen_random_uuid(),
  department_id    int  not null default 1,          -- 1 = Madelain Clark
  department_name  text not null default 'Madelain Clark',
  date             date not null,
  slot             text not null,
  name             text not null,
  phone            text not null,
  email            text,
  company          text,                             -- wedding / event date
  reason           text,
  source           text not null default 'online',   -- online | phone
  status           text not null default 'confirmed',-- confirmed | cancelled
  appointment_type text not null default 'consultation', -- consultation | followup | collection
  payment_status   text not null default 'not_required', -- unpaid | paid | not_required
  user_id          uuid references auth.users(id) on delete set null,
  created_at       timestamptz not null default now()
);
-- one active booking per time slot
create unique index if not exists bookings_one_per_slot
  on public.bookings (department_id, date, slot) where status <> 'cancelled';

alter table public.bookings enable row level security;

drop policy if exists "client reads own bookings"   on public.bookings;
drop policy if exists "client creates own bookings" on public.bookings;
drop policy if exists "client updates own bookings" on public.bookings;
drop policy if exists "admin manages bookings"      on public.bookings;
create policy "client reads own bookings" on public.bookings for select to authenticated
  using (user_id = auth.uid() or email = auth.jwt() ->> 'email');
create policy "client creates own bookings" on public.bookings for insert to authenticated
  with check (user_id = auth.uid());
create policy "client updates own bookings" on public.bookings for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "admin manages bookings" on public.bookings for all to authenticated
  using (public.is_studio_admin()) with check (public.is_studio_admin());

-- Taken time slots (no client details) so everyone sees what is already booked
create or replace function public.get_taken_slots()
returns table (id uuid, department_id int, date date, slot text)
language sql stable security definer set search_path = public as $$
  select b.id, b.department_id, b.date, b.slot
  from public.bookings b
  where b.status <> 'cancelled' and b.date >= current_date;
$$;
revoke all on function public.get_taken_slots() from public, anon;
grant execute on function public.get_taken_slots() to authenticated;

grant select, insert, update on public.client_profiles to authenticated;
grant select, insert, update on public.bookings to authenticated;

-- Live updates for the studio screens
do $$ begin
  alter publication supabase_realtime add table public.bookings;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.client_profiles;
exception when duplicate_object then null; end $$;

-- ── Profile photos ──
insert into storage.buckets (id, name, public) values ('avatars', 'avatars', true)
on conflict (id) do nothing;
drop policy if exists "avatar upload own" on storage.objects;
drop policy if exists "avatar update own" on storage.objects;
create policy "avatar upload own" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and split_part(name, '.', 1) = auth.uid()::text);
create policy "avatar update own" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and split_part(name, '.', 1) = auth.uid()::text);

-- ── Office Buddy (studio): run the Office Buddy supabase_schema.sql after this file,
--    WITHOUT its job card parts being used (tables can stay; the studio hides them).
-- ═══════════════════════════════════════════════════════════════
-- Appointly → Office Buddy: automatic invoice after a paid consultation
-- Run AFTER database-setup.sql and office-buddy-schema.sql.
-- Appointly and Office Buddy are products of Tidal Tech Solutions.
-- ═══════════════════════════════════════════════════════════════

alter table public.invoices add column if not exists booking_id uuid references public.bookings(id) on delete set null;
create unique index if not exists invoices_one_per_booking on public.invoices(booking_id) where booking_id is not null;
alter table public.bookings add column if not exists invoice_id uuid;

-- Creates (once) the client, invoice, line and payment in Madelain's Office Buddy
-- for a PAID consultation. Later the iKhokha payment function calls this after it
-- has checked the payment with iKhokha.
create or replace function public.create_booking_invoice(p_booking uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  b public.bookings%rowtype;
  v_owner uuid; v_client uuid; v_inv uuid; v_no int; v_fee numeric := 350;
begin
  select * into b from public.bookings where id = p_booking;
  if not found then raise exception 'booking not found'; end if;
  -- only the client who made the booking, or the studio, may trigger it
  -- only the studio or the payment server (no logged-in user) may create it
  if auth.uid() is not null and not public.is_studio_admin() then
    raise exception 'not allowed';
  end if;
  if b.appointment_type <> 'consultation' or b.payment_status <> 'paid' then
    raise exception 'booking is not a paid consultation';
  end if;
  if b.invoice_id is not null then return b.invoice_id; end if;

  select id into v_owner from auth.users where email = 'madelainclark@gmail.com';
  if v_owner is null then raise exception 'studio account not found'; end if;

  -- client: match on email, else phone, else create
  select id into v_client from public.clients
   where owner_id = v_owner and ((b.email <> '' and lower(email) = lower(b.email)) or (b.phone <> '' and phone = b.phone))
   limit 1;
  if v_client is null then
    insert into public.clients(owner_id, name, phone, email, notes)
    values (v_owner, b.name, coalesce(b.phone,''), coalesce(b.email,''),
            case when coalesce(b.company,'') <> '' then 'Wedding / event date: ' || b.company else '' end)
    returning id into v_client;
  end if;

  -- next invoice number from Madelain's Office Buddy profile
  update public.profiles set next_invoice_no = next_invoice_no + 1
   where id = v_owner returning next_invoice_no - 1 into v_no;
  if v_no is null then
    select coalesce(max(invoice_no),0) + 1 into v_no from public.invoices where owner_id = v_owner;
  end if;

  insert into public.invoices(owner_id, invoice_no, client_id, invoice_date, description, notes, booking_id, sent_at)
  values (v_owner, v_no, v_client, current_date, 'Bridal consultation',
          'Consultation on ' || to_char(b.date,'DD Mon YYYY') || ' at ' || b.slot || '. Paid online.', b.id, now())
  returning id into v_inv;

  insert into public.line_items(owner_id, invoice_id, kind, description, qty, unit_price, sort_order)
  values (v_owner, v_inv, 'labour', 'Consultation fee – ' || to_char(b.date,'DD Mon YYYY') || ' ' || b.slot, 1, v_fee, 0);

  insert into public.payments(owner_id, invoice_id, payment_date, amount, method, reference)
  values (v_owner, v_inv, current_date, v_fee, 'Card', 'iKhokha online payment');

  update public.bookings set invoice_id = v_inv where id = b.id;
  return v_inv;
end $$;
revoke all on function public.create_booking_invoice(uuid) from public, anon;
grant execute on function public.create_booking_invoice(uuid) to authenticated, service_role;

-- What a client sees under "My Invoices" in the booking portal
create or replace function public.my_invoices()
returns table (id uuid, invoice_no int, prefix text, invoice_date date, description text, notes text,
               line text, amount numeric, paid numeric, client_name text,
               business_name text, business_phone text, business_email text)
language sql stable security definer set search_path = public as $$
  select i.id, i.invoice_no, coalesce(p.invoice_prefix,''), i.invoice_date, i.description, i.notes,
         (select string_agg(l.description, ', ' order by l.sort_order) from public.line_items l where l.invoice_id = i.id),
         (select coalesce(sum(l.amount),0) from public.line_items l where l.invoice_id = i.id),
         (select coalesce(sum(pm.amount),0) from public.payments pm where pm.invoice_id = i.id),
         c.name, p.business_name, p.phone, p.email
  from public.invoices i
  join public.bookings b on b.id = i.booking_id
  join public.clients c on c.id = i.client_id
  left join public.profiles p on p.id = i.owner_id
  where b.user_id = auth.uid() or lower(b.email) = lower(auth.jwt() ->> 'email')
  order by i.invoice_date desc, i.invoice_no desc;
$$;
revoke all on function public.my_invoices() from public, anon;
grant execute on function public.my_invoices() to authenticated;
-- ═══════════════════════════════════════════════════════════════
-- Madelain Clark: quote deposits, pro forma -> tax invoice
-- Run AFTER office-buddy-schema.sql, database-setup.sql, auto-invoice.sql
-- Payment functions are called ONLY by the iKhokha edge function (service role)
-- after iKhokha confirms a payment. Clients can never mark something paid.
-- ═══════════════════════════════════════════════════════════════
alter table public.quotes add column if not exists deposit_pct integer not null default 50;

create or replace function public._my_client_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select id from public.clients where lower(email) = lower(auth.jwt() ->> 'email');
$$;

-- Client portal: quotes sent to me
create or replace function public.my_quotes()
returns table (id uuid, quote_no int, quote_date date, description text, notes text, lines jsonb,
               total numeric, deposit_pct int, invoice_id uuid, status text, client_name text,
               business_name text, business_phone text, business_email text, prefix text)
language sql stable security definer set search_path = public as $$
  select q.id, q.quote_no, q.quote_date, q.description, q.notes,
    (select coalesce(jsonb_agg(jsonb_build_object('d',l.description,'q',l.qty,'p',l.unit_price) order by l.sort_order),'[]') from line_items l where l.quote_id = q.id),
    (select coalesce(sum(l.amount),0) from line_items l where l.quote_id = q.id),
    q.deposit_pct, q.invoice_id, q.status, c.name, p.business_name, p.phone, p.email, ''
  from quotes q join clients c on c.id = q.client_id left join profiles p on p.id = q.owner_id
  where q.client_id in (select public._my_client_ids()) and q.status in ('sent','accepted')
  order by q.quote_date desc;
$$;

-- Client portal: my invoices (consultations + quote invoices); replaces the auto-invoice.sql version
drop function if exists public.my_invoices();
create or replace function public.my_invoices()
returns table (id uuid, invoice_no int, prefix text, invoice_date date, description text, notes text,
               lines jsonb, line text, amount numeric, paid numeric, sent boolean, client_name text,
               business_name text, business_phone text, business_email text)
language sql stable security definer set search_path = public as $$
  select i.id, i.invoice_no, coalesce(p.invoice_prefix,''), i.invoice_date, i.description, i.notes,
    (select coalesce(jsonb_agg(jsonb_build_object('d',l.description,'q',l.qty,'p',l.unit_price) order by l.sort_order),'[]') from line_items l where l.invoice_id = i.id),
    (select string_agg(l.description, ', ' order by l.sort_order) from line_items l where l.invoice_id = i.id),
    (select coalesce(sum(l.amount),0) from line_items l where l.invoice_id = i.id),
    (select coalesce(sum(pm.amount),0) from payments pm where pm.invoice_id = i.id),
    i.sent_at is not null, c.name, p.business_name, p.phone, p.email
  from invoices i join clients c on c.id = i.client_id left join profiles p on p.id = i.owner_id
  left join bookings b on b.id = i.booking_id
  where (c.id in (select public._my_client_ids()) or b.user_id = auth.uid())
    and (i.sent_at is not null or exists (select 1 from payments x where x.invoice_id = i.id))
  order by i.invoice_date desc, i.invoice_no desc;
$$;

-- iKhokha confirmed a quote deposit: accept quote, create pro forma invoice, record deposit
create or replace function public.pay_quote_deposit(p_quote uuid, p_amount numeric, p_reference text default 'iKhokha deposit')
returns uuid language plpgsql security definer set search_path = public as $$
declare q quotes%rowtype; v_inv uuid; v_no int;
begin
  select * into q from quotes where id = p_quote for update;
  if not found then raise exception 'Quote not found'; end if;
  if q.invoice_id is not null then return q.invoice_id; end if;
  update profiles set next_invoice_no = next_invoice_no + 1, updated_at = now()
    where id = q.owner_id returning next_invoice_no - 1 into v_no;
  insert into invoices (owner_id, invoice_no, client_id, description, notes, vat_enabled, vat_rate, sent_at)
    values (q.owner_id, v_no, q.client_id, q.description, q.notes, q.vat_enabled, q.vat_rate, now())
    returning id into v_inv;
  insert into line_items (owner_id, invoice_id, kind, description, qty, unit_price, sort_order)
    select q.owner_id, v_inv, kind, description, qty, unit_price, sort_order from line_items where quote_id = q.id;
  insert into payments (owner_id, invoice_id, payment_date, amount, method, reference)
    values (q.owner_id, v_inv, current_date, p_amount, 'Card', p_reference);
  update quotes set status = 'accepted', invoice_id = v_inv where id = q.id;
  return v_inv;
end $$;

-- iKhokha confirmed a balance payment: record it (invoice becomes the tax invoice when balance = 0)
create or replace function public.pay_invoice_balance(p_invoice uuid, p_amount numeric, p_reference text default 'iKhokha balance payment')
returns uuid language plpgsql security definer set search_path = public as $$
declare i invoices%rowtype;
begin
  select * into i from invoices where id = p_invoice for update;
  if not found then raise exception 'Invoice not found'; end if;
  insert into payments (owner_id, invoice_id, payment_date, amount, method, reference)
    values (i.owner_id, i.id, current_date, p_amount, 'Card', p_reference);
  return i.id;
end $$;

revoke all on function public.pay_quote_deposit(uuid, numeric, text) from public, anon, authenticated;
revoke all on function public.pay_invoice_balance(uuid, numeric, text) from public, anon, authenticated;
grant execute on function public.my_quotes() to authenticated;
grant execute on function public.my_invoices() to authenticated;
-- ═══════════════════════════════════════════════════════════════
-- Madelain Clark: go-live extras (run LAST)
--  * new sign-ups (email or Google) become clients in the studio straight away
--  * only Madelain's account gets an Office Buddy business profile
--  * clients can never mark a booking as paid themselves
-- Appointly and Office Buddy are products of Tidal Tech Solutions.
-- ═══════════════════════════════════════════════════════════════

create or replace function public.studio_owner_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from auth.users where lower(email) = 'madelainclark@gmail.com' limit 1;
$$;

alter table public.clients add column if not exists portal_user_id uuid unique references auth.users(id) on delete set null;

-- 1. New auth user -> studio profile (Madelain) or client profile (everyone else)
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  if lower(new.email) = 'madelainclark@gmail.com' then
    insert into public.profiles (id, email, business_name, owner_name, phone, quote_terms, terms)
    values (new.id, new.email, 'Madelain Clark', 'Madelain Clark', '+27 82 505 1093',
      'This quote is valid for 30 days. A 50% deposit confirms your order and reserves your fitting dates. The balance is payable before collection. Any changes to the design are quoted separately before work begins.',
      'All garments remain the property of Madelain Clark until paid in full.')
    on conflict (id) do nothing;
  else
    insert into public.client_profiles (id, email, full_name, phone, company, avatar_url, provider)
    values (new.id, new.email,
      coalesce(nullif(m->>'full_name',''), nullif(m->>'name',''), split_part(new.email,'@',1)),
      coalesce(m->>'phone',''), coalesce(m->>'company',''),
      coalesce(m->>'avatar_url', m->>'picture'),
      coalesce(new.raw_app_meta_data->>'provider','email'))
    on conflict (id) do nothing;
  end if;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- 2. Client profile -> client card in Madelain's Office Buddy (kept in sync)
create or replace function public.sync_portal_client()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_owner uuid := public.studio_owner_id(); v_id uuid;
begin
  if v_owner is null or new.id = v_owner then return new; end if;
  select id into v_id from public.clients
   where owner_id = v_owner and (portal_user_id = new.id or (coalesce(new.email,'') <> '' and lower(email) = lower(new.email)))
   order by (portal_user_id = new.id) desc nulls last limit 1;
  if v_id is null then
    insert into public.clients (owner_id, name, phone, email, notes, portal_user_id)
    values (v_owner, coalesce(nullif(new.full_name,''), new.email), coalesce(new.phone,''), coalesce(new.email,''),
      'Signed up online ' || to_char(now(),'DD Mon YYYY') ||
      case when coalesce(new.company,'') <> '' then E'\nWedding / event date: ' || new.company else '' end,
      new.id);
  else
    update public.clients set portal_user_id = new.id,
      name  = coalesce(nullif(new.full_name,''), name),
      phone = case when coalesce(new.phone,'') <> '' then new.phone else phone end,
      email = coalesce(nullif(new.email,''), email)
    where id = v_id;
  end if;
  return new;
end $$;
drop trigger if exists client_profile_to_studio on public.client_profiles;
create trigger client_profile_to_studio after insert or update on public.client_profiles
  for each row execute function public.sync_portal_client();

-- 3. When Madelain's own account is created later, bring in everyone who already signed up
create or replace function public.backfill_portal_clients()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if lower(new.email) = 'madelainclark@gmail.com' then
    update public.client_profiles set updated_at = now();  -- fires sync_portal_client for each
  end if;
  return new;
end $$;
drop trigger if exists studio_profile_backfill on public.profiles;
create trigger studio_profile_backfill after insert on public.profiles
  for each row execute function public.backfill_portal_clients();

-- 4. Clients can never set payment status or invoice themselves
create or replace function public.guard_booking_payment()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.is_studio_admin() then return new; end if;  -- server (iKhokha) or studio
  if tg_op = 'INSERT' then
    new.payment_status := case when new.appointment_type = 'consultation' then 'unpaid' else 'not_required' end;
    new.invoice_id := null;
  else
    new.payment_status := old.payment_status;
    new.invoice_id := old.invoice_id;
  end if;
  return new;
end $$;
drop trigger if exists bookings_payment_guard on public.bookings;
create trigger bookings_payment_guard before insert or update on public.bookings
  for each row execute function public.guard_booking_payment();
