-- ============================================================================
-- Migration 007: Program Curricula, Curriculum Subjects & Schedule Course Name
-- Paste into Supabase Dashboard -> SQL Editor and click Run.
-- Safe to run on an existing database (idempotent, preserves all data).
-- ============================================================================

-- 1. Optional descriptive subject name on schedule_entries
alter table public.schedule_entries
  add column if not exists course_name text;

-- 2. Program Curricula (one active curriculum per academic program)
create table if not exists public.program_curricula (
  id uuid primary key default gen_random_uuid(),
  program_code text not null unique,
  label text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.curriculum_subjects (
  id uuid primary key default gen_random_uuid(),
  curriculum_id uuid not null references public.program_curricula(id) on delete cascade,
  course_code text not null,
  course_name text not null,
  year_level smallint not null check (year_level between 1 and 6),
  semester_type text not null check (semester_type in ('1st', '2nd', 'midyear')),
  units numeric(4,2) not null default 3 check (units > 0 and units <= 30),
  is_academic boolean not null default true,
  specialization text,
  default_category text not null default 'major'
    check (default_category in ('major', 'minor', 'internship', 'other')),
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (curriculum_id, course_code)
);

create index if not exists curriculum_subjects_curriculum_order_idx
  on public.curriculum_subjects (curriculum_id, year_level, semester_type, display_order, course_code);

-- 3. updated_at Triggers
drop trigger if exists program_curricula_set_updated_at on public.program_curricula;
create trigger program_curricula_set_updated_at
  before update on public.program_curricula
  for each row execute function public.set_updated_at();

drop trigger if exists curriculum_subjects_set_updated_at on public.curriculum_subjects;
create trigger curriculum_subjects_set_updated_at
  before update on public.curriculum_subjects
  for each row execute function public.set_updated_at();

-- 4. Row Level Security (RLS)
alter table public.program_curricula enable row level security;
alter table public.curriculum_subjects enable row level security;

drop policy if exists "Authenticated users can view program curricula" on public.program_curricula;
create policy "Authenticated users can view program curricula"
  on public.program_curricula for select
  to authenticated
  using (true);

drop policy if exists "Admins can manage program curricula" on public.program_curricula;
create policy "Admins can manage program curricula"
  on public.program_curricula for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Authenticated users can view curriculum subjects" on public.curriculum_subjects;
create policy "Authenticated users can view curriculum subjects"
  on public.curriculum_subjects for select
  to authenticated
  using (true);

drop policy if exists "Admins can manage curriculum subjects" on public.curriculum_subjects;
create policy "Admins can manage curriculum subjects"
  on public.curriculum_subjects for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());
