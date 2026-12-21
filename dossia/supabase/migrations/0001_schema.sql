-- Dossia : schéma de la base de données.

create table settings (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  timezone text not null default 'America/Martinique',
  morning_time time not null default '07:00',
  evening_time time not null default '19:00',
  notification_detail boolean not null default false,
  created_at timestamptz not null default now()
);

create table dossiers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  title text not null,
  type text not null default 'autre' check (type in ('titre_sejour','passeport','inscription','assurance','formation','autre')),
  stage text not null default 'preparation' check (stage in ('preparation','depot','attente','complement','decision','cloture')),
  next_step text,
  follow_up_date date,
  deadline date,
  space text not null default 'perso' check (space in ('perso','pro')),
  created_at timestamptz not null default now()
);

create table appointments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  title text not null,
  starts_at timestamptz not null,
  ends_at timestamptz,
  all_day boolean not null default false,
  location text,
  contact text,
  notes text,
  space text not null default 'perso' check (space in ('perso','pro')),
  important boolean not null default false,
  recurrence jsonb,
  dossier_id uuid references dossiers on delete set null,
  custom_reminders jsonb not null default '[]',
  created_at timestamptz not null default now()
);

create table tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  title text not null,
  due_date date,
  priority smallint not null default 2 check (priority between 1 and 3),
  important boolean not null default false,
  category text,
  status text not null default 'a_faire' check (status in ('a_faire','en_cours','fait')),
  space text not null default 'perso' check (space in ('perso','pro')),
  appointment_id uuid references appointments on delete set null,
  dossier_id uuid references dossiers on delete set null,
  custom_reminders jsonb not null default '[]',
  created_at timestamptz not null default now()
);

create table pieces (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  dossier_id uuid not null references dossiers on delete cascade,
  label text not null,
  status text not null default 'a_obtenir' check (status in ('a_obtenir','recu','a_verifier','envoye','accepte')),
  source text not null default 'manuel' check (source in ('document','suggestion','manuel')),
  quote text,
  appointment_id uuid references appointments on delete set null,
  created_at timestamptz not null default now()
);

create table dossier_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  dossier_id uuid not null references dossiers on delete cascade,
  kind text not null check (kind in ('creation','etape','piece','document','relance')),
  detail text not null,
  at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  storage_path text not null,
  file_name text not null,
  mime_type text not null,
  size_bytes integer not null,
  dossier_id uuid references dossiers on delete set null,
  appointment_id uuid references appointments on delete set null,
  created_at timestamptz not null default now()
);

create table push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

create table sent_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  key text not null,
  sent_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (user_id, key)
);

create index on appointments (user_id, starts_at);
create index on tasks (user_id, due_date);
create index on pieces (dossier_id);
create index on dossier_history (dossier_id, at);
create index on sent_notifications (sent_at);
