-- pgvector for semantic memory search
create extension if not exists vector;

-- Roles enum
create type public.app_role as enum ('customer','agent','admin');

-- Profiles
create table public.profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  display_name text,
  role public.app_role not null default 'customer',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

create policy "profiles self select" on public.profiles for select using (auth.uid() = user_id);
create policy "profiles self insert" on public.profiles for insert with check (auth.uid() = user_id);
create policy "profiles self update" on public.profiles for update using (auth.uid() = user_id);

-- Conversations
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'New conversation',
  status text not null default 'open',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.conversations enable row level security;
create policy "conv owner all" on public.conversations for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create index on public.conversations(user_id, updated_at desc);

-- Messages
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user','assistant','system')),
  content text not null,
  recalled_memory_ids uuid[] default '{}',
  created_at timestamptz not null default now()
);
alter table public.messages enable row level security;
create policy "msg owner all" on public.messages for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create index on public.messages(conversation_id, created_at);

-- Memories (long-term, embedded)
create table public.memories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  conversation_id uuid references public.conversations(id) on delete set null,
  kind text not null default 'fact', -- fact, issue, resolution, preference
  content text not null,
  embedding vector(1536),
  created_at timestamptz not null default now()
);
alter table public.memories enable row level security;
create policy "mem owner all" on public.memories for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create index on public.memories using ivfflat (embedding vector_cosine_ops) with (lists = 100);
create index on public.memories(user_id, created_at desc);

-- Updated-at trigger function
create or replace function public.tg_set_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end; $$;

create trigger conv_updated before update on public.conversations
for each row execute function public.tg_set_updated_at();
create trigger profile_updated before update on public.profiles
for each row execute function public.tg_set_updated_at();

-- Auto-create profile on signup
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (user_id, display_name, role)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email,'@',1)), 'customer');
  return new;
end; $$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- Memory search RPC (cosine similarity)
create or replace function public.match_memories(
  query_embedding vector(1536),
  match_user_id uuid,
  match_count int default 5
) returns table (
  id uuid,
  content text,
  kind text,
  conversation_id uuid,
  created_at timestamptz,
  similarity float
) language sql stable security definer set search_path = public as $$
  select m.id, m.content, m.kind, m.conversation_id, m.created_at,
         1 - (m.embedding <=> query_embedding) as similarity
  from public.memories m
  where m.user_id = match_user_id and m.embedding is not null
  order by m.embedding <=> query_embedding
  limit match_count;
$$;