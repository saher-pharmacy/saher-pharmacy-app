-- ساهر صيدليتي — قاعدة البيانات (Supabase / Postgres)
-- شغّل الملف ده كله مرة واحدة في Supabase > SQL Editor
create extension if not exists pgcrypto;

create table if not exists pharmacies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  country text not null check (country in ('eg','sa')),
  invite_code text not null unique,
  open_time text not null default '09:00',
  close_time text not null default '00:00',
  trial_started_at timestamptz not null default now(),
  subscription_active boolean not null default false,
  created_at timestamptz not null default now()
);

-- مواعيد الصيدلية لقواعد موجودة أصلًا (قفل 00:00 = 12 بالليل، المؤقت يقف عنده)
alter table pharmacies add column if not exists open_time text not null default '09:00';
alter table pharmacies add column if not exists close_time text not null default '00:00';

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references pharmacies(id) on delete cascade,
  name text not null,
  mobile text not null unique,
  email text,
  email_verified boolean not null default false,
  password_hash text not null,
  role text not null check (role in ('manager','doctor')),
  disabled boolean not null default false,
  profit_percent numeric not null default 0,
  salary numeric not null default 0,
  shift_hours numeric not null default 0,
  work_days numeric not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists sessions (
  token_hash text primary key,
  user_id uuid not null references users(id) on delete cascade,
  expires_at timestamptz not null
);

create table if not exists products (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references pharmacies(id) on delete cascade,
  name text not null,
  barcode text not null default '',
  category text not null default '',
  qty numeric not null default 0,
  min_stock numeric not null default 0,
  expiry date,
  supplier text not null default '',
  wholesale numeric,
  retail numeric,
  created_at timestamptz not null default now()
);

create table if not exists movements (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references pharmacies(id) on delete cascade,
  user_id uuid references users(id) on delete set null,
  product_id uuid references products(id) on delete set null,
  product_name text not null default '',
  kind text not null,
  qty_change numeric not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists sales (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references pharmacies(id) on delete cascade,
  user_id uuid references users(id) on delete set null,
  product_name text not null default '',
  qty numeric not null default 0,
  retail numeric,
  wholesale numeric,
  profit numeric not null default 0,
  percent numeric not null default 0,
  share numeric not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists attendance (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references pharmacies(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  day date not null,
  check_in timestamptz not null,
  check_out timestamptz,
  unique (user_id, day)
);

create table if not exists daily_sales (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references pharmacies(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  day date not null,
  amount numeric not null default 0,
  percent numeric not null default 0,
  share numeric not null default 0,
  note text not null default '',
  unique (user_id, day)
);

create table if not exists notification_reads (
  user_id uuid not null references users(id) on delete cascade,
  alert_key text not null,
  primary key (user_id, alert_key)
);

create table if not exists email_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists backups (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references pharmacies(id) on delete cascade,
  data jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists debts (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references pharmacies(id) on delete cascade,
  customer_name text not null,
  phone text not null default '',
  amount numeric not null default 0,
  paid numeric not null default 0,
  note text not null default '',
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- الأمان: تفعيل RLS ومنع الوصول المباشر من المتصفح تمامًا.
-- التطبيق يصل للقاعدة من الخادم فقط بمفتاح service_role،
-- وكل الصلاحيات (مدير/دكتور) تُفحص في كود الخادم.
alter table pharmacies enable row level security;
alter table users enable row level security;
alter table sessions enable row level security;
alter table products enable row level security;
alter table movements enable row level security;
alter table sales enable row level security;
alter table attendance enable row level security;
alter table daily_sales enable row level security;
alter table notification_reads enable row level security;
alter table email_codes enable row level security;
alter table backups enable row level security;
alter table debts enable row level security;
-- لا توجد policies عامة عمدًا: anon/authenticated لا يصلان لأي جدول.
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
