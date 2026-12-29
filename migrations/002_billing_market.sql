alter table profile add column if not exists plan_renews_at timestamptz;
alter table profile add column if not exists cancel_at_period_end boolean not null default false;
alter table profile add column if not exists billing_provider text;

alter table payment_event add column if not exists provider_event_id text;

create table if not exists webhook_event (
  id text primary key,
  provider text not null,
  reference text,
  created_at timestamptz not null default now()
);

create table if not exists password_reset (
  token_hash text primary key,
  user_id text not null references "user"("id") on delete cascade,
  expires_at timestamptz not null,
  used boolean not null default false
);

create table if not exists listing_rating (
  listing_id text not null references gallery_listing(id) on delete cascade,
  user_id text not null references "user"("id") on delete cascade,
  stars integer not null,
  created_at timestamptz not null default now(),
  primary key (listing_id, user_id)
);

alter table gallery_listing add column if not exists remix_count integer not null default 0;

create unique index if not exists payment_event_reference_uidx on payment_event (reference);
