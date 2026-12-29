create table if not exists "user" (
  "id" text primary key,
  "name" text not null,
  "email" text not null unique,
  "emailVerified" boolean not null default false,
  "image" text,
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now()
);

create table if not exists "session" (
  "id" text primary key,
  "expiresAt" timestamptz not null,
  "token" text not null unique,
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now(),
  "ipAddress" text,
  "userAgent" text,
  "userId" text not null references "user"("id") on delete cascade
);

create table if not exists "account" (
  "id" text primary key,
  "accountId" text not null,
  "providerId" text not null,
  "userId" text not null references "user"("id") on delete cascade,
  "accessToken" text,
  "refreshToken" text,
  "idToken" text,
  "accessTokenExpiresAt" timestamptz,
  "refreshTokenExpiresAt" timestamptz,
  "scope" text,
  "password" text,
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now()
);

create table if not exists "verification" (
  "id" text primary key,
  "identifier" text not null,
  "value" text not null,
  "expiresAt" timestamptz not null,
  "createdAt" timestamptz default now(),
  "updatedAt" timestamptz default now()
);

create table if not exists app_secret (
  name text primary key,
  value text not null,
  created_at timestamptz not null default now()
);

create table if not exists profile (
  user_id text primary key references "user"("id") on delete cascade,
  currency text not null default 'KES',
  plan text not null default 'free',
  plan_status text not null default 'free',
  created_at timestamptz not null default now()
);

create table if not exists workspace (
  id text primary key,
  name text not null,
  owner_id text not null references "user"("id") on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists workspace_member (
  workspace_id text not null references workspace(id) on delete cascade,
  user_id text not null references "user"("id") on delete cascade,
  role text not null,
  primary key (workspace_id, user_id)
);

create table if not exists workspace_invite (
  id text primary key,
  workspace_id text not null references workspace(id) on delete cascade,
  email text not null,
  token text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists model (
  id text primary key,
  workspace_id text not null references workspace(id) on delete cascade,
  owner_id text not null references "user"("id") on delete cascade,
  name text not null,
  body jsonb not null,
  sample boolean not null default false,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists run (
  id text primary key,
  model_id text not null references model(id) on delete cascade,
  workspace_id text not null references workspace(id) on delete cascade,
  user_id text not null references "user"("id") on delete cascade,
  seed integer not null,
  trials integer not null,
  summary jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists share_link (
  token text primary key,
  model_id text not null references model(id) on delete cascade,
  workspace_id text not null references workspace(id) on delete cascade,
  created_by text not null references "user"("id") on delete cascade,
  snapshot jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists gallery_listing (
  id text primary key,
  model_id text not null references model(id) on delete cascade,
  workspace_id text not null references workspace(id) on delete cascade,
  creator_id text not null references "user"("id") on delete cascade,
  creator_name text not null,
  title text not null,
  blurb text not null,
  body jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists alert (
  id text primary key,
  user_id text not null references "user"("id") on delete cascade,
  workspace_id text not null references workspace(id) on delete cascade,
  model_id text references model(id) on delete cascade,
  message text not null,
  read boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists fx_rate (
  user_id text not null references "user"("id") on delete cascade,
  base text not null,
  quote text not null,
  rate double precision not null,
  source text not null,
  as_of timestamptz not null,
  primary key (user_id, base, quote)
);

create table if not exists payment_event (
  id text primary key,
  user_id text not null references "user"("id") on delete cascade,
  provider text not null,
  mode text not null,
  plan text not null,
  amount double precision not null,
  currency text not null,
  status text not null,
  reference text not null,
  created_at timestamptz not null default now()
);

create table if not exists prediction (
  id text primary key,
  model_id text not null references model(id) on delete cascade,
  workspace_id text not null references workspace(id) on delete cascade,
  user_id text not null references "user"("id") on delete cascade,
  label text not null,
  predicted double precision not null,
  actual double precision,
  created_at timestamptz not null default now()
);

create index if not exists model_workspace_idx on model (workspace_id);
create index if not exists run_model_idx on run (model_id, created_at desc);
create index if not exists alert_user_idx on alert (user_id, created_at desc);
