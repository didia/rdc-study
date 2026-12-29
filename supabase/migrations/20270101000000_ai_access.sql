-- Access for AI assistants (Claude, ChatGPT, Codex). See documentation/ai-access.md.
--
-- The lock: an assistant's session does not use the role `authenticated` but its own Postgres role, `ai_assistant`,
-- which owns nothing and is granted columns one by one below. A new table, column or function is therefore closed to
-- assistants until a migration opens it. 11_ai_access.sql compares the exact list of what is open.
--
-- In this schema the staff role `agent` is a person. Everything about AI is named `ai_*`.

create role ai_assistant nologin noinherit;
grant ai_assistant to authenticator;
grant usage on schema public to ai_assistant;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

-- One row: the general switches. Off by default.
create table public.ai_settings (
  id              boolean primary key default true check (id),
  enabled         boolean not null default false,
  actions_enabled boolean not null default false,
  updated_at      timestamptz not null default now(),
  updated_by      uuid references public.staff_profiles (id) on delete set null
);
insert into public.ai_settings default values;

-- Staff members allowed to connect an assistant.
create table public.ai_access (
  staff_id   uuid primary key references public.staff_profiles (id) on delete cascade,
  created_by uuid references public.staff_profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.ai_oauth_clients (
  id            text primary key,
  name          text not null check (length(trim(name)) between 1 and 100),
  redirect_uris text[] not null check (cardinality(redirect_uris) between 1 and 10),
  created_at    timestamptz not null default now()
);

-- One connection of one staff member.
create table public.ai_grants (
  id           uuid primary key default gen_random_uuid(),
  staff_id     uuid not null references public.staff_profiles (id) on delete cascade,
  kind         text not null check (kind in ('token', 'oauth')),
  client_id    text references public.ai_oauth_clients (id) on delete cascade,
  name         text not null check (length(trim(name)) between 1 and 100),
  permissions  text[] not null,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null default now() + interval '90 days',
  last_used_at timestamptz,
  revoked_at   timestamptz
);
create index ai_grants_staff_idx on public.ai_grants (staff_id, created_at desc);
-- One live connection per application and person.
create unique index ai_grants_live_oauth_uq on public.ai_grants (staff_id, client_id) where revoked_at is null and client_id is not null;

-- Only SHA-256 hashes are stored: a copy of the database gives no usable token.
create table public.ai_tokens (
  hash       text primary key check (hash ~ '^[0-9a-f]{64}$'),
  grant_id   uuid not null references public.ai_grants (id) on delete cascade,
  kind       text not null check (kind in ('personal', 'access', 'refresh')),
  expires_at timestamptz not null,
  used_at    timestamptz
);
create index ai_tokens_grant_idx on public.ai_tokens (grant_id);

create table public.ai_oauth_codes (
  hash           text primary key check (hash ~ '^[0-9a-f]{64}$'),
  client_id      text not null references public.ai_oauth_clients (id) on delete cascade,
  staff_id       uuid not null references public.staff_profiles (id) on delete cascade,
  redirect_uri   text not null,
  code_challenge text not null,
  permissions    text[] not null,
  expires_at     timestamptz not null default now() + interval '5 minutes',
  used_at        timestamptz,
  grant_id       uuid references public.ai_grants (id) on delete set null
);

-- What an assistant asks a person to approve (level 2).
create table public.ai_proposals (
  id                uuid primary key default gen_random_uuid(),
  staff_id          uuid not null references public.staff_profiles (id) on delete cascade,
  grant_id          uuid references public.ai_grants (id) on delete set null,
  via               text not null,
  kind              text not null check (kind in ('close', 'agreed_price', 'payment', 'price', 'template', 'client_merge', 'document', 'message', 'content')),
  payload           jsonb not null check (jsonb_typeof(payload) = 'object' and pg_column_size(payload) < case when kind = 'content' then 300000 else 20000 end),
  reason            text not null check (length(trim(reason)) between 3 and 1000),
  request_id        uuid references public.service_requests (id) on delete cascade,
  target_key        text not null,  -- what it is about: one waiting proposal of each kind per target
  target_version    text not null,  -- what the target looked like: see ai_target_version
  status            text not null default 'pending' check (status in ('pending', 'running', 'done', 'failed', 'refused', 'void')),
  decided_by        uuid references public.staff_profiles (id) on delete set null,
  decided_at        timestamptz,
  result            text,
  created_at        timestamptz not null default now(),
  expires_at        timestamptz not null default now() + interval '14 days'
);
create index ai_proposals_status_idx on public.ai_proposals (status, created_at desc);
create index ai_proposals_request_idx on public.ai_proposals (request_id);

-- Journal: who, when, which tool, what outcome. Never the content. Kept 12 months.
create table public.ai_actions (
  id         bigint generated always as identity primary key,
  staff_id   uuid references public.staff_profiles (id) on delete cascade,
  grant_id   uuid references public.ai_grants (id) on delete set null,
  via        text not null,
  tool       text not null,
  permission text not null,
  outcome    text not null default 'started' check (outcome in ('started', 'ok', 'refused', 'denied', 'error')),
  request_id uuid references public.service_requests (id) on delete set null,
  created_at timestamptz not null default now()
);
create index ai_actions_limit_idx on public.ai_actions (staff_id, permission, created_at desc);
create index ai_actions_created_idx on public.ai_actions (created_at desc);

create table public.job_runs (
  id          bigint generated always as identity primary key,
  job         text not null,
  started_at  timestamptz not null default now(),
  finished_at timestamptz,
  ok          boolean,
  detail      jsonb not null default '{}'
);
create index job_runs_job_idx on public.job_runs (job, started_at desc);

-- History shows "Name, via Claude": set by trigger, never by the caller.
alter table public.request_events
  add column via text,
  add column ai_grant_id uuid references public.ai_grants (id) on delete set null;

-- ---------------------------------------------------------------------------
-- Who may do what
-- ---------------------------------------------------------------------------

-- A permission never exceeds the role of the person who grants it.
create function public.ai_permissions_for(p_role public.staff_role) returns text[]
language sql immutable set search_path = '' as $$
  select case p_role
    when 'admin' then array['ops.read', 'ops.act', 'ops.propose', 'contacts.read', 'finance.read', 'content.propose', 'platform.read']
    when 'agent' then array['ops.read', 'ops.act', 'ops.propose', 'contacts.read', 'content.propose', 'platform.read']
    else '{}'::text[] end
$$;

create function public.ai_grant_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select nullif(auth.jwt() ->> 'ai_grant', '')::uuid
$$;

create function public.ai_staff_id() returns uuid
language sql stable security definer set search_path = '' as $$ select auth.uid() $$;

-- True when the current assistant session holds this permission *now*: switches, revocation, expiry, access and role
-- are read on every statement, so switching off takes effect immediately.
create function public.ai_can(p_permission text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
      from public.ai_grants g
      join public.staff_profiles p on p.id = g.staff_id and p.active
      join public.ai_access a on a.staff_id = g.staff_id
      join public.ai_settings s on s.enabled
     where g.id = public.ai_grant_id()
       and g.staff_id = auth.uid()
       and g.revoked_at is null and g.expires_at > now()
       and p_permission = any (g.permissions)
       and p_permission = any (public.ai_permissions_for(p.role))
       and (p_permission <> 'ops.act' or s.actions_enabled)
  )
$$;

-- ---------------------------------------------------------------------------
-- What an assistant can reach. Phone, email, address and free form answers are not granted at all.
-- ---------------------------------------------------------------------------

grant execute on function public.ai_can(text), public.ai_staff_id(), public.ai_grant_id() to ai_assistant;

grant select (id, first_name, last_name, origin_country, preferred_channel, created_at, anonymised_at) on public.clients to ai_assistant;
grant select (id, reference, client_id, service_type, destination_country, package_slug, status, status_reason, lost_reason, has_dispute,
              source, original_message, assigned_to, mentor_id, next_follow_up_at, submitted_at, last_activity_at, closed_at, updated_at,
              quoted_price_cents, agreed_price_cents, agreed_currency, delivery_checklist) on public.service_requests to ai_assistant;
grant update (status, status_reason, next_follow_up_at, assigned_to, delivery_checklist) on public.service_requests to ai_assistant;
grant select (id, request_id, type, from_status, to_status, channel, body, metadata, actor_id, created_at, via) on public.request_events to ai_assistant;
grant insert (request_id, type, channel, body, metadata, actor_id) on public.request_events to ai_assistant;
grant select (id, full_name, role, active) on public.staff_profiles to ai_assistant;
grant select (code, label_fr, stage, sort_order, is_active) on public.request_statuses to ai_assistant;
grant select (code, label_fr, sort_order, is_active) on public.lost_reasons to ai_assistant;
grant select (id, code, label, channel, body_fr, sort_order, is_active, updated_at) on public.message_templates to ai_assistant;
grant select (service_type, scope, amount_cents, currency, updated_at) on public.service_prices to ai_assistant;
grant select (id, request_id, kind, amount_cents, currency, method, paid_at, voided_at) on public.payments to ai_assistant;
grant select (request_id, currency, net_cents) on public.request_paid to ai_assistant;
grant select (id, grant_id, kind, reason, request_id, status, result, created_at, decided_at, expires_at) on public.ai_proposals to ai_assistant;
grant select (job, started_at, finished_at, ok) on public.job_runs to ai_assistant;

alter table public.ai_settings      enable row level security;
alter table public.ai_access        enable row level security;
alter table public.ai_oauth_clients enable row level security;
alter table public.ai_grants        enable row level security;
alter table public.ai_tokens        enable row level security;
alter table public.ai_oauth_codes   enable row level security;
alter table public.ai_proposals     enable row level security;
alter table public.ai_actions       enable row level security;
alter table public.job_runs         enable row level security;

create policy ai_clients_select on public.clients for select to ai_assistant using (public.ai_can('ops.read'));
create policy ai_requests_select on public.service_requests for select to ai_assistant using (public.ai_can('ops.read'));
create policy ai_requests_update on public.service_requests for update to ai_assistant
  using (public.ai_can('ops.act')) with check (public.ai_can('ops.act'));
create policy ai_events_select on public.request_events for select to ai_assistant
  using (public.ai_can('ops.read') and (type <> 'payment' or public.ai_can('finance.read')));
create policy ai_events_insert on public.request_events for insert to ai_assistant
  with check (public.ai_can('ops.act') and actor_id = public.ai_staff_id()
              and (type in ('note', 'contact_attempt') or (type = 'field_change' and metadata ->> 'field' = 'checklist')));
create policy ai_staff_select on public.staff_profiles for select to ai_assistant using (public.ai_can('ops.read'));
create policy ai_statuses_select on public.request_statuses for select to ai_assistant using (public.ai_can('ops.read'));
create policy ai_lost_reasons_select on public.lost_reasons for select to ai_assistant using (public.ai_can('ops.read'));
create policy ai_templates_select on public.message_templates for select to ai_assistant using (public.ai_can('ops.read'));
create policy ai_prices_select on public.service_prices for select to ai_assistant using (public.ai_can('ops.read'));
create policy ai_payments_select on public.payments for select to ai_assistant using (public.ai_can('finance.read'));
-- A connection sees what it proposed itself, not what a more privileged one of the same person did.
create policy ai_proposals_own on public.ai_proposals for select to ai_assistant
  using (grant_id = public.ai_grant_id() and (public.ai_can('ops.propose') or public.ai_can('content.propose')));
create policy ai_jobs_select on public.job_runs for select to ai_assistant using (public.ai_can('platform.read'));

grant execute on function public.fn_funnel(timestamptz, timestamptz), public.reached_status(uuid, text, text[]),
  public.fn_conversion_by(text, timestamptz, timestamptz), public.fn_speed(timestamptz, timestamptz),
  public.fn_loss_analysis(timestamptz, timestamptz), public.fn_revenue_by(text, timestamptz, timestamptz),
  public.fn_outstanding() to ai_assistant;

-- Runs on every update of a request; as definer it no longer needs the caller to reach the schema `auth`.
alter function public.mentor_update_guard() security definer;

-- Direct actions stay internal and reversible: a request only moves between open statuses.
create function public.ai_request_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user = 'ai_assistant' then
    if new.status is distinct from old.status and (
         select count(*) from public.request_statuses where stage = 'open' and is_active and code = new.status) = 0
       or new.status is distinct from old.status and (
         select count(*) from public.request_statuses where stage = 'open' and code = old.status) = 0 then
      raise exception 'An assistant only moves a request between open statuses' using errcode = '42501';
    end if;
    if new.status_reason is distinct from old.status_reason and new.status is not distinct from old.status then
      raise exception 'The reason goes with a status change' using errcode = '42501';
    end if;
    if new.assigned_to is distinct from old.assigned_to and new.assigned_to is not null and not exists (
         select 1 from public.staff_profiles where id = new.assigned_to and active and role in ('admin', 'agent')) then
      raise exception 'This person cannot be assigned' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
create trigger ai_request_guard before update on public.service_requests
  for each row execute function public.ai_request_guard();

create function public.ai_stamp_event() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.ai_grant_id() is not null then
    new.ai_grant_id := public.ai_grant_id();
    new.via := (select name from public.ai_grants where id = new.ai_grant_id);
  elsif auth.uid() is not null then
    new.ai_grant_id := null;
    new.via := null;
  end if;
  return new;
end;
$$;
create trigger ai_stamp_event before insert on public.request_events
  for each row execute function public.ai_stamp_event();

-- Tick a delivery step and write its history together (same rule as set_delivery_checklist).
create function public.ai_tick_step(p_id uuid, p_expected_updated_at timestamptz, p_checklist jsonb, p_key text, p_done boolean, p_label text)
returns boolean
language plpgsql set search_path = '' as $$
begin
  update public.service_requests set delivery_checklist = p_checklist where id = p_id and updated_at = p_expected_updated_at;
  if not found then return false; end if;
  insert into public.request_events (request_id, type, body, actor_id, metadata)
  values (p_id, 'field_change', p_label, public.ai_staff_id(), jsonb_build_object('field', 'checklist', 'item', p_key, 'done', p_done));
  return true;
end;
$$;

-- Contact details of one request's client. The daily limit is counted by ai_begin.
create function public.ai_contact(p_request uuid)
returns table (first_name text, last_name text, email text, phone text, phone_e164 text, preferred_channel text)
language sql stable security definer set search_path = '' as $$
  select c.first_name, c.last_name, c.email::text, c.phone, c.phone_e164, c.preferred_channel
    from public.service_requests r join public.clients c on c.id = r.client_id
   where r.id = p_request and public.ai_can('contacts.read')
$$;

-- Possible duplicates without showing the contact that matches.
create function public.ai_client_duplicates()
returns table (a_id uuid, a_name text, b_id uuid, b_name text, reason text)
language sql stable security definer set search_path = '' as $$
  select d.a_id, a.first_name || ' ' || a.last_name, d.b_id, b.first_name || ' ' || b.last_name, d.reason
    from public.fn_client_duplicates() d
    join public.clients a on a.id = d.a_id join public.clients b on b.id = d.b_id
   where public.ai_can('ops.read')
   limit 50
$$;

-- Everything a contract or a receipt is made from. Its digest is the version of the proposal, and the claim returns it: the
-- PDF is made from what was approved, whatever changes in the meantime.
create function public.ai_document_inputs(p_request uuid, p_payload jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'request', jsonb_build_object('reference', r.reference, 'package_slug', r.package_slug, 'service_type', r.service_type, 'quoted_price_cents', r.quoted_price_cents,
                                  'agreed_price_cents', r.agreed_price_cents, 'agreed_currency', r.agreed_currency),
    'client', jsonb_build_object('first_name', c.first_name, 'last_name', c.last_name, 'address', c.address),
    'template', (select jsonb_build_object('title', d.title, 'body', d.body, 'version', d.version) from public.document_templates d
                  where d.kind = case when p_payload ->> 'type' = 'receipt' then 'receipt' else 'contract' end order by d.version desc limit 1),
    'deposit_share', (select a.value from public.app_settings a where a.key = 'deposit_share'),
    'payment', (select jsonb_build_object('kind', p.kind, 'amount_cents', p.amount_cents, 'currency', p.currency, 'method', p.method, 'external_ref', p.external_ref,
                                          'paid_at', p.paid_at, 'voided_at', p.voided_at)
                  from public.payments p where p.request_id = r.id and p.id::text = p_payload ->> 'payment_id'))
    from public.service_requests r join public.clients c on c.id = r.client_id where r.id = p_request
$$;

create function public.ai_recipient_version(p_client uuid, p_address text) returns text
language sql immutable set search_path = '' as $$ select md5(p_client || '|' || coalesce(p_address, '')) $$;

-- What a proposal is about, as it is now. Compared when a person approves: any difference voids the proposal. With
-- p_lock the target stays locked until the end of the transaction, so nothing changes between the check and the write.
-- Null: the target does not exist.
create function public.ai_target_version(p_kind text, p_payload jsonb, p_request uuid, p_lock boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v text;
begin
  if p_request is not null then
    if p_lock then
      -- The client first, like a merge or an anonymisation. For every kind: changing a request, then writing its history,
      -- updates it twice, and Postgres then checks the link to the client, which waits for whoever holds the client.
      perform 1 from public.clients c where c.id = (select r.client_id from public.service_requests r where r.id = p_request) for share;
      perform 1 from public.service_requests where id = p_request for update;
    end if;
    if p_kind = 'document' then
      select md5(d::text) into v from public.ai_document_inputs(p_request, p_payload) d;
    elsif p_kind = 'message' then
      -- Who receives it, and at which address. Not the state of the request: a note added meanwhile must not void it.
      select public.ai_recipient_version(c.id, case when p_payload ->> 'channel' = 'email' then c.email::text else c.phone_e164 end) into v
        from public.service_requests r join public.clients c on c.id = r.client_id where r.id = p_request;
    else
      -- A payment recorded meanwhile counts, although it does not move updated_at.
      select md5(extract(epoch from r.updated_at) || '|' || coalesce((
               select string_agg(p.id || ':' || coalesce(extract(epoch from p.voided_at)::text, ''), ',' order by p.id)
                 from public.payments p where p.request_id = r.id), ''))
        into v from public.service_requests r where r.id = p_request;
    end if;
    return v;
  end if;
  case p_kind
    when 'client_merge' then
      -- Same order as merge_clients, so that two merges cannot deadlock.
      if p_lock then perform 1 from public.clients where id in ((p_payload ->> 'keep')::uuid, (p_payload ->> 'drop')::uuid) order by id for update; end if;
      -- With their requests, which the merge moves. The locks also hold back a new request for one of them.
      select case when count(*) = 2 then md5(string_agg(c.id || ':' || extract(epoch from c.updated_at) || ':' || coalesce((
               select string_agg(q.id::text, ',' order by q.id) from public.service_requests q where q.client_id = c.id), ''), ';' order by c.id)) end
        into v from public.clients c where c.id in ((p_payload ->> 'keep')::uuid, (p_payload ->> 'drop')::uuid);
    when 'template' then
      if p_lock then perform 1 from public.message_templates where code = p_payload ->> 'code' for update; end if;
      select coalesce(max(m.id || ':' || extract(epoch from m.updated_at)), 'none') into v from public.message_templates m where m.code = p_payload ->> 'code';
    when 'price' then
      if p_lock then perform 1 from public.service_prices where service_type = p_payload ->> 'service' and scope = p_payload ->> 'scope' for update; end if;
      select coalesce(max(s.amount_cents || ':' || extract(epoch from s.updated_at)), 'none') into v
        from public.service_prices s where s.service_type = p_payload ->> 'service' and s.scope = p_payload ->> 'scope';
    when 'content' then
      v := 'content';
    else
      raise exception 'A request is required' using errcode = '22023';
  end case;
  return v;
end;
$$;

-- What a tool reads before it reads the request, and gives back when it proposes: anything that changed in between, a
-- payment included, refuses the proposal. A digest: it says nothing about payments to a connection without that right.
create function public.ai_request_version(p_request uuid) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not public.ai_can('ops.propose') then raise exception 'Not allowed' using errcode = '42501'; end if;
  return public.ai_target_version('close', '{}', p_request, false);
end;
$$;

-- p_seen: ai_request_version, read before the request. What the person sees as "before" is then true, and for the other
-- kinds the database writes it itself.
-- Lock order everywhere: clients, then requests, then proposals.
create function public.ai_propose(p_kind text, p_payload jsonb, p_reason text, p_request uuid default null, p_seen text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_payload jsonb := p_payload;
  v_key text;
  v_version text;
  v_grant uuid;
begin
  if not public.ai_can(case when p_kind = 'content' then 'content.propose' else 'ops.propose' end) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if p_kind = 'client_merge' then
    if (p_payload ->> 'keep')::uuid = (p_payload ->> 'drop')::uuid then raise exception 'Two different clients are needed' using errcode = '22023'; end if;
    v_payload := v_payload || jsonb_build_object('keep', (p_payload ->> 'keep')::uuid, 'drop', (p_payload ->> 'drop')::uuid);
  end if;
  v_key := case p_kind
    when 'client_merge' then least(v_payload ->> 'keep', v_payload ->> 'drop') || ':' || greatest(v_payload ->> 'keep', v_payload ->> 'drop')
    when 'template' then p_payload ->> 'code'
    when 'price' then (p_payload ->> 'service') || ':' || (p_payload ->> 'scope')
    when 'content' then p_payload ->> 'path'
    when 'document' then p_request || ':' || coalesce(p_payload ->> 'type', '') || ':' || coalesce(p_payload ->> 'payment_id', '')
    else p_request::text end;
  if v_key is null or (p_request is not null and p_kind in ('client_merge', 'template', 'price', 'content')) then
    raise exception 'Invalid target' using errcode = '22023';
  end if;
  -- One at a time per person (the ceiling below), then two assistants asking for the same target wait for each other.
  perform pg_advisory_xact_lock(hashtextextended('ai-proposals-of:' || auth.uid(), 0));
  perform pg_advisory_xact_lock(hashtextextended('ai-proposal:' || p_kind || ':' || v_key, 0));

  v_version := public.ai_target_version(p_kind, v_payload, p_request, true);
  if v_version is null or exists (
       select 1 from public.clients c where c.anonymised_at is not null
          and (c.id = (select r.client_id from public.service_requests r where r.id = p_request) or c.id::text in (v_payload ->> 'keep', v_payload ->> 'drop'))) then
    raise exception 'Target not found' using errcode = 'P0002';
  end if;
  if p_request is not null and p_seen is distinct from public.ai_target_version('close', '{}', p_request, false) then
    raise exception 'Target changed' using errcode = 'P0001';
  end if;
  if p_kind = 'client_merge' then
    v_payload := v_payload || jsonb_build_object(
      'keep_name', (select first_name || ' ' || last_name from public.clients where id = (v_payload ->> 'keep')::uuid),
      'drop_name', (select first_name || ' ' || last_name from public.clients where id = (v_payload ->> 'drop')::uuid));
  elsif p_kind = 'template' then
    v_payload := v_payload || jsonb_build_object('before', (select jsonb_build_object('label', label, 'body', body_fr, 'channel', channel, 'active', is_active)
                                                              from public.message_templates where code = v_key));
  elsif p_kind = 'price' then
    v_payload := v_payload || jsonb_build_object('before_cents', (select amount_cents from public.service_prices
                                                                   where service_type = p_payload ->> 'service' and scope = p_payload ->> 'scope'));
  end if;

  -- An outdated proposal can no longer be approved: the new one takes its place.
  update public.ai_proposals set status = 'void', result = 'changed', decided_at = now()
   where kind = p_kind and target_key = v_key and status = 'pending' and target_version is distinct from v_version;
  -- One at a time per target: two waiting messages would be sent twice, two waiting payments recorded twice.
  -- One being carried out also counts, until a person says how it ended.
  select id, grant_id into v_id, v_grant from public.ai_proposals
   where kind = p_kind and target_key = v_key and (status = 'pending' and expires_at > now() or status = 'running') limit 1;
  if found then
    -- The identifier only for the connection that proposed it.
    raise exception 'Already waiting: %', case when v_grant = public.ai_grant_id() then v_id::text else 'elsewhere' end using errcode = 'P0001';
  end if;
  if (select count(*) from public.ai_proposals where staff_id = auth.uid() and status = 'pending' and expires_at > now()) >= 50 then
    raise exception 'Too many proposals are waiting' using errcode = 'P0001';
  end if;
  insert into public.ai_proposals (staff_id, grant_id, via, kind, payload, reason, request_id, target_key, target_version)
  select g.staff_id, g.id, g.name, p_kind, v_payload, p_reason, p_request, v_key, v_version
    from public.ai_grants g where g.id = public.ai_grant_id()
  returning id into v_id;
  return v_id;
end;
$$;

-- How much waits for this person, whatever connection proposed it: numbers only.
create function public.ai_waiting() returns table (waiting int, oldest timestamptz)
language sql stable security definer set search_path = '' as $$
  select count(*)::int, min(created_at) from public.ai_proposals
   where staff_id = auth.uid() and status = 'pending' and expires_at > now() and public.ai_can('ops.read')
$$;

-- A connection can take back its own pending proposal.
create function public.ai_withdraw(p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not (public.ai_can('ops.propose') or public.ai_can('content.propose')) then raise exception 'Not allowed' using errcode = '42501'; end if;
  update public.ai_proposals set status = 'void', result = 'withdrawn', decided_at = now()
   where id = p_id and grant_id = public.ai_grant_id() and status = 'pending';
  return found;
end;
$$;

-- ---------------------------------------------------------------------------
-- The server (service_role): recognise a token, count, journal
-- ---------------------------------------------------------------------------

create function public.ai_authenticate(p_hash text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_grant public.ai_grants;
  v_staff public.staff_profiles;
begin
  if not (select enabled from public.ai_settings) then return null; end if;
  select g.* into v_grant from public.ai_tokens k join public.ai_grants g on g.id = k.grant_id
   where k.hash = p_hash and k.kind in ('personal', 'access') and k.expires_at > now()
     and g.revoked_at is null and g.expires_at > now();
  if not found then return null; end if;
  select p.* into v_staff from public.staff_profiles p join public.ai_access a on a.staff_id = p.id
   where p.id = v_grant.staff_id and p.active;
  if not found then return null; end if;
  update public.ai_grants set last_used_at = now()
   where id = v_grant.id and (last_used_at is null or last_used_at < now() - interval '1 minute');
  return jsonb_build_object('grant_id', v_grant.id, 'staff_id', v_staff.id, 'staff_name', v_staff.full_name, 'role', v_staff.role, 'name', v_grant.name,
    'permissions', (select coalesce(jsonb_agg(x), '[]'::jsonb) from unnest(v_grant.permissions) x
                     where x = any (public.ai_permissions_for(v_staff.role))
                       and (x <> 'ops.act' or (select actions_enabled from public.ai_settings))));
end;
$$;

-- Counts and journals one call. Returns {id} or {error: 'limit' | 'denied'}.
create function public.ai_begin(p_grant uuid, p_tool text, p_permission text, p_limit int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_grant public.ai_grants;
  v_id bigint;
  v_error text;
begin
  select * into v_grant from public.ai_grants where id = p_grant and revoked_at is null and expires_at > now();
  if not found then return jsonb_build_object('error', 'denied'); end if;
  -- Two calls at the same time must not both take the last place.
  perform pg_advisory_xact_lock(hashtextextended('ai:' || v_grant.staff_id || p_permission, 0));
  if not (p_permission = any (v_grant.permissions)) then
    v_error := 'denied';
  elsif (select count(*) from public.ai_actions where staff_id = v_grant.staff_id and permission = p_permission
            and outcome <> 'denied' and created_at > now() - interval '24 hours') >= p_limit then
    v_error := 'limit';
  end if;
  insert into public.ai_actions (staff_id, grant_id, via, tool, permission, outcome)
  values (v_grant.staff_id, v_grant.id, v_grant.name, p_tool, p_permission, case when v_error is null then 'started' else 'denied' end)
  returning id into v_id;
  return case when v_error is null then jsonb_build_object('id', v_id) else jsonb_build_object('error', v_error) end;
end;
$$;

create function public.ai_finish(p_id bigint, p_outcome text, p_request uuid default null) returns void
language sql security definer set search_path = '' as $$
  update public.ai_actions set outcome = p_outcome, request_id = (select id from public.service_requests where id = p_request)
   where id = p_id and outcome = 'started'
$$;

-- Asked when a person approves content, never on behalf of the assistant: the answer would tell it who is a client.
create function public.ai_mentions_client(p_emails text[], p_phones text[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.clients
                  where lower(email::text) = any (p_emails)
                     -- Its last nine digits anywhere in a run of digits: the same number is written +243 81…, +243 (0)81… or
                     -- 081…, and a year or another number may follow it.
                     or length(regexp_replace(coalesce(phone_e164, phone, ''), '\D', '', 'g')) >= 8
                        and exists (select 1 from unnest(p_phones) x where position(right(regexp_replace(coalesce(phone_e164, phone, ''), '\D', '', 'g'), 9) in x) > 0))
$$;

-- OAuth: exchange a code once. A second use revokes what the first one created.
create function public.ai_exchange_code(p_hash text, p_client text, p_redirect text, p_challenge text, p_access text, p_refresh text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_code public.ai_oauth_codes;
  v_grant uuid;
  v_open boolean;
begin
  -- Same order as closing an access: switch, access, then codes. A removal happening now waits, then cuts this too.
  select * into v_code from public.ai_oauth_codes where hash = p_hash;
  if not found or v_code.client_id <> p_client then return null; end if;
  select enabled into v_open from public.ai_settings for share;
  perform 1 from public.ai_access where staff_id = v_code.staff_id for share;
  v_open := v_open and found;
  select * into v_code from public.ai_oauth_codes where hash = p_hash for update;
  if not found then return null; end if;
  if v_code.used_at is not null then
    update public.ai_grants set revoked_at = now() where id = v_code.grant_id and revoked_at is null;
    return null;
  end if;
  if v_code.expires_at < now() or v_code.redirect_uri <> p_redirect or v_code.code_challenge <> p_challenge then return null; end if;
  -- Access may have been closed since the person consented.
  if not v_open or not exists (select 1 from public.staff_profiles p where p.id = v_code.staff_id and p.active
                       and v_code.permissions <@ public.ai_permissions_for(p.role)) then
    return null;
  end if;
  -- One live connection per application and person, even if two codes are exchanged at the same moment.
  perform pg_advisory_xact_lock(hashtextextended('ai-connect:' || v_code.staff_id || p_client, 0));
  update public.ai_grants set revoked_at = now() where staff_id = v_code.staff_id and client_id = p_client and revoked_at is null;
  insert into public.ai_grants (staff_id, kind, client_id, name, permissions)
  select v_code.staff_id, 'oauth', c.id, c.name, v_code.permissions from public.ai_oauth_clients c where c.id = p_client
  returning id into v_grant;
  insert into public.ai_tokens (hash, grant_id, kind, expires_at) values
    (p_access, v_grant, 'access', now() + interval '1 hour'),
    (p_refresh, v_grant, 'refresh', now() + interval '30 days');
  update public.ai_oauth_codes set used_at = now(), grant_id = v_grant where hash = p_hash;
  return jsonb_build_object('permissions', v_code.permissions, 'staff_id', v_code.staff_id, 'grant_id', v_grant);
end;
$$;

-- OAuth: a refresh token works once. Reuse means it leaked: the connection is cut.
create function public.ai_refresh(p_hash text, p_client text, p_access text, p_refresh text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_token public.ai_tokens;
  v_grant public.ai_grants;
begin
  select * into v_token from public.ai_tokens where hash = p_hash and kind = 'refresh' for update;
  if not found then return null; end if;
  select * into v_grant from public.ai_grants where id = v_token.grant_id for update;
  if v_grant.client_id is distinct from p_client then return null; end if;
  if v_token.used_at is not null then
    update public.ai_grants set revoked_at = now() where id = v_grant.id and revoked_at is null;
    return null;
  end if;
  if v_token.expires_at < now() or v_grant.revoked_at is not null or v_grant.expires_at < now() then return null; end if;
  update public.ai_tokens set used_at = now() where hash = p_hash;
  delete from public.ai_tokens where grant_id = v_grant.id and kind = 'access';
  insert into public.ai_tokens (hash, grant_id, kind, expires_at) values
    (p_access, v_grant.id, 'access', now() + interval '1 hour'),
    (p_refresh, v_grant.id, 'refresh', now() + interval '30 days');
  return jsonb_build_object('permissions', v_grant.permissions);
end;
$$;

-- Monthly cleanup: journal 12 months, decided proposals 12 months, dead tokens and codes, unused registrations.
create function public.ai_cleanup() returns void
language sql security definer set search_path = '' as $$
  delete from public.ai_actions where created_at < now() - interval '12 months';
  delete from public.ai_proposals where created_at < now() - interval '12 months';
  delete from public.ai_oauth_codes where expires_at < now() - interval '1 day';
  delete from public.ai_tokens where expires_at < now() - interval '30 days';
  delete from public.ai_oauth_clients c where c.created_at < now() - interval '7 days'
    and not exists (select 1 from public.ai_grants g where g.client_id = c.id);
  delete from public.job_runs where started_at < now() - interval '12 months';
$$;

-- ---------------------------------------------------------------------------
-- The console (staff): connect, decide, switch off
-- ---------------------------------------------------------------------------

-- A person with a second factor in this very session. An assistant can never pass: its role has no right to call these.
create function public.ai_require_person(p_admin boolean default false) returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.ai_grant_id() is not null or auth.uid() is null
     or coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2'
     or coalesce(public.staff_role() not in ('admin', 'agent'), true)
     or (p_admin and public.staff_role() <> 'admin') then
    raise exception 'A second factor session is required' using errcode = '42501';
  end if;
  return auth.uid();
end;
$$;

-- The locks last until the token or the code is written: a removal happening now waits, then cuts it.
create function public.ai_check_permissions(p_staff uuid, p_permissions text[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_open boolean;
begin
  select enabled into v_open from public.ai_settings for share;
  perform 1 from public.ai_access where staff_id = p_staff for share;
  if not found or not v_open then
    raise exception 'AI access is not open for this person' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_permissions), 0) = 0
     or not (p_permissions <@ public.ai_permissions_for((select role from public.staff_profiles where id = p_staff)))
     -- Never added silently: the person must have ticked reading too.
     or (p_permissions && array['ops.act', 'ops.propose', 'contacts.read', 'finance.read'] and not 'ops.read' = any (p_permissions)) then
    raise exception 'Invalid permissions' using errcode = '42501';
  end if;
end;
$$;

create function public.ai_create_token(p_name text, p_permissions text[], p_hash text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_staff uuid := public.ai_require_person();
  v_id uuid;
begin
  perform public.ai_check_permissions(v_staff, p_permissions);
  insert into public.ai_grants (staff_id, kind, name, permissions) values (v_staff, 'token', trim(p_name), p_permissions) returning id into v_id;
  insert into public.ai_tokens (hash, grant_id, kind, expires_at) values (p_hash, v_id, 'personal', now() + interval '90 days');
  insert into public.audit_events (actor_id, type, metadata) values (v_staff, 'ai_connect', jsonb_build_object('grant', v_id, 'name', trim(p_name), 'permissions', p_permissions));
  return v_id;
end;
$$;

-- A command line tool listens on a new port each time (RFC 8252): the port of a loopback address is not compared.
create function public.ai_redirect_key(p_uri text) returns text
language sql immutable set search_path = '' as $$
  select regexp_replace(p_uri, '^(http://(localhost|127\.0\.0\.1|\[::1\])):[0-9]{1,5}(/|$)', '\1\3')
$$;

create function public.ai_create_code(p_hash text, p_client text, p_redirect text, p_challenge text, p_permissions text[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_staff uuid := public.ai_require_person();
begin
  perform public.ai_check_permissions(v_staff, p_permissions);
  if not exists (select 1 from public.ai_oauth_clients where id = p_client and public.ai_redirect_key(p_redirect) in (select public.ai_redirect_key(u) from unnest(redirect_uris) u)) then
    raise exception 'Unknown application' using errcode = '42501';
  end if;
  insert into public.ai_oauth_codes (hash, client_id, staff_id, redirect_uri, code_challenge, permissions)
  values (p_hash, p_client, v_staff, p_redirect, p_challenge, p_permissions);
  insert into public.audit_events (actor_id, type, metadata) values (v_staff, 'ai_connect', jsonb_build_object('client', p_client, 'permissions', p_permissions));
end;
$$;

-- What the consent page shows about an application.
create function public.ai_client_info(p_client text) returns table (name text, redirect_uris text[])
language sql stable security definer set search_path = '' as $$
  select c.name, c.redirect_uris from public.ai_oauth_clients c where c.id = p_client and public.staff_role() in ('admin', 'agent')
$$;

-- Cutting access must be easy: no second factor needed.
create function public.ai_revoke(p_grant uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if public.ai_grant_id() is not null then raise exception 'Not allowed' using errcode = '42501'; end if;
  update public.ai_grants set revoked_at = now()
   where id = p_grant and revoked_at is null and (staff_id = auth.uid() or public.staff_role() = 'admin');
  if found then
    insert into public.audit_events (actor_id, type, metadata) values (auth.uid(), 'ai_revoke', jsonb_build_object('grant', p_grant));
  end if;
  return found;
end;
$$;

create function public.ai_set_switches(p_enabled boolean, p_actions boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- Opening needs a second factor; closing only needs an admin.
  if p_enabled or p_actions then
    perform public.ai_require_person(true);
  elsif public.ai_grant_id() is not null or public.staff_role() is distinct from 'admin' then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  update public.ai_settings set enabled = p_enabled, actions_enabled = p_enabled and p_actions, updated_at = now(), updated_by = auth.uid() where id;
  if not p_enabled then delete from public.ai_oauth_codes where used_at is null; end if;
  insert into public.audit_events (actor_id, type, metadata) values (auth.uid(), 'ai_switches', jsonb_build_object('enabled', p_enabled, 'actions', p_enabled and p_actions));
end;
$$;

create function public.ai_set_access(p_staff uuid, p_allowed boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_admin uuid := public.ai_require_person(true);
begin
  if p_allowed then
    insert into public.ai_access (staff_id, created_by) select id, v_admin from public.staff_profiles where id = p_staff and active and role in ('admin', 'agent')
    on conflict do nothing;
  else
    delete from public.ai_access where staff_id = p_staff;
    update public.ai_grants set revoked_at = now() where staff_id = p_staff and revoked_at is null;
    delete from public.ai_oauth_codes where staff_id = p_staff and used_at is null;
  end if;
  insert into public.audit_events (actor_id, type, metadata) values (v_admin, 'ai_access', jsonb_build_object('staff', p_staff, 'allowed', p_allowed));
end;
$$;

-- Kinds that ai_apply_proposal carries out here. They are never taken or closed on their own: "done" always means written.
create function public.ai_database_kind(p_kind text) returns boolean
language sql immutable set search_path = '' as $$
  select p_kind in ('close', 'agreed_price', 'payment', 'price', 'template', 'client_merge')
$$;

-- Takes a proposal for execution, once. Void if its target changed since, or if it is too old. The target stays locked
-- until the end of the transaction. p_body: a message as the person corrected it.
create function public.ai_claim_proposal(p_id uuid, p_body text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_staff uuid := public.ai_require_person();
  v public.ai_proposals;
  v_version text;
  v_inputs jsonb;
begin
  select * into v from public.ai_proposals where id = p_id;
  if not found or (v.staff_id <> v_staff and public.staff_role() <> 'admin') then return jsonb_build_object('error', 'missing'); end if;
  if public.ai_database_kind(v.kind) and coalesce(current_setting('app.ai_applying', true), '') <> p_id::text then
    raise exception 'Use ai_apply_proposal' using errcode = '42501';
  end if;
  v_version := public.ai_target_version(v.kind, v.payload, v.request_id, true);
  if v.kind = 'document' then
    -- Read once: what is compared is what is returned.
    v_inputs := public.ai_document_inputs(v.request_id, v.payload);
    v_version := md5(v_inputs::text);
  end if;
  select * into v from public.ai_proposals where id = p_id for update;
  if not found or v.status <> 'pending' then return jsonb_build_object('error', 'decided'); end if;
  if v.expires_at < now() or v.target_version is distinct from v_version then
    update public.ai_proposals set status = 'void', result = 'changed', decided_by = v_staff, decided_at = now() where id = p_id;
    return jsonb_build_object('error', 'changed');
  end if;
  if v.kind = 'message' and nullif(trim(p_body), '') is not null then
    v.payload := v.payload || jsonb_build_object('body', left(trim(p_body), 4000));
  end if;
  update public.ai_proposals set status = 'running', payload = v.payload, decided_by = v_staff, decided_at = now() where id = p_id;
  return jsonb_build_object('kind', v.kind, 'payload', v.payload, 'request_id', v.request_id, 'reason', v.reason, 'inputs', v_inputs);
end;
$$;

-- Where to send the messages this person took. Address and check in one statement: a message whose client or contact changed
-- since the approval is not returned, and the page then shows no link.
create function public.ai_message_addresses(p_ids uuid[]) returns table (id uuid, address text)
language sql stable security definer set search_path = '' as $$
  select p.id, a.address
    from public.ai_proposals p join public.service_requests r on r.id = p.request_id join public.clients c on c.id = r.client_id
   cross join lateral (select case when p.payload ->> 'channel' = 'email' then c.email::text else c.phone_e164 end as address) a
   where p.id = any(p_ids) and p.kind = 'message' and p.status = 'running' and p.decided_by = auth.uid() and public.staff_role() in ('admin', 'agent')
     and p.target_version = public.ai_recipient_version(c.id, a.address)
$$;

-- Which waiting proposals are out of date, for the page where a person decides.
create function public.ai_stale_proposals() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select p.id from public.ai_proposals p
   where p.status = 'pending'
     and (public.staff_role() = 'admin' or (p.staff_id = auth.uid() and public.staff_role() = 'agent'))
     and p.target_version is distinct from public.ai_target_version(p.kind, p.payload, p.request_id, false)
$$;

-- Says how it ended, once: the person who took it, or an admin when it was interrupted.
create function public.ai_close_proposal(p_id uuid, p_ok boolean, p_result text default null) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_staff uuid := public.ai_require_person();
begin
  update public.ai_proposals set status = case when p_ok then 'done' else 'failed' end, result = left(p_result, 500)
   where id = p_id and status = 'running' and (decided_by = v_staff or public.staff_role() = 'admin')
     and (not public.ai_database_kind(kind) or current_setting('app.ai_applying', true) = p_id::text);
  return found;
end;
$$;

create function public.ai_refuse_proposal(p_id uuid, p_note text default null) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if public.ai_grant_id() is not null or coalesce(public.staff_role() not in ('admin', 'agent'), true) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  update public.ai_proposals set status = 'refused', result = left(p_note, 500), decided_by = auth.uid(), decided_at = now()
   where id = p_id and status = 'pending' and (staff_id = auth.uid() or public.staff_role() = 'admin');
  return found;
end;
$$;

-- Approves and applies in one transaction, with the approver's own rights (invoker: row security and the usual triggers
-- apply). If anything fails, nothing is written and the proposal still waits. Messages, documents and content are not
-- here: they act outside the database.
create function public.ai_apply_proposal(p_id uuid, p_follow_up timestamptz default null, p_set_follow_up boolean default false) returns jsonb
language plpgsql set search_path = '' as $$
declare
  c jsonb;
  p jsonb;
  v_request uuid;
  v_stage text;
  v_rows int := 1;
begin
  -- Lasts for this transaction only, and the API runs one call per transaction.
  perform set_config('app.ai_applying', p_id::text, true);
  c := public.ai_claim_proposal(p_id);
  if c ? 'error' then return c; end if;
  p := c -> 'payload';
  v_request := (c ->> 'request_id')::uuid;
  case c ->> 'kind'
    when 'close' then
      select stage into v_stage from public.request_statuses where code = p ->> 'status' and is_active;
      if not found then raise exception 'Unknown status' using errcode = 'P0001'; end if;
      if v_stage = 'lost' and not exists (select 1 from public.lost_reasons where code = p ->> 'lost_reason' and is_active) then
        raise exception 'A lost reason is required' using errcode = 'P0001';
      end if;
      update public.service_requests set status = p ->> 'status', status_reason = p ->> 'note',
             lost_reason = case when v_stage = 'lost' then p ->> 'lost_reason' else lost_reason end,
             next_follow_up_at = case when p_set_follow_up then p_follow_up else next_follow_up_at end
       where id = v_request;
      get diagnostics v_rows = row_count;
    when 'agreed_price' then
      perform public.set_agreed_price(v_request, (p ->> 'amount_cents')::int, p ->> 'currency', p ->> 'note');
    when 'payment' then
      insert into public.payments (request_id, kind, amount_cents, currency, method, external_ref, paid_at, recorded_by, note)
      values (v_request, p ->> 'kind', (p ->> 'amount_cents')::int, p ->> 'currency', p ->> 'method', nullif(p ->> 'external_ref', ''),
              (p ->> 'paid_at')::date + time '12:00', auth.uid(), nullif(p ->> 'note', ''));
    when 'price' then
      if public.staff_role() <> 'admin' then raise exception 'Not allowed' using errcode = '42501'; end if;
      if (p ->> 'before_cents') is null then
        -- No row to lock when there was no price: someone creating it now must win, never be overwritten.
        perform set_config('app.price_reason', p ->> 'note', true);
        begin
          insert into public.service_prices (service_type, scope, amount_cents) values (p ->> 'service', p ->> 'scope', (p ->> 'amount_cents')::int);
        exception when unique_violation then
          raise exception 'Target changed' using errcode = 'P0001';
        end;
      else
        perform public.set_service_price(p ->> 'service', p ->> 'scope', (p ->> 'amount_cents')::int, p ->> 'note');
      end if;
    when 'template' then
      if public.staff_role() <> 'admin' then raise exception 'Not allowed' using errcode = '42501'; end if;
      if p -> 'before' = 'null'::jsonb then
        begin
          insert into public.message_templates (code, label, channel, body_fr) values (p ->> 'code', p ->> 'label', p ->> 'channel', p ->> 'body');
        exception when unique_violation then
          raise exception 'Target changed' using errcode = 'P0001';
        end;
      else
        -- A template switched off stays off.
        update public.message_templates set label = p ->> 'label', channel = p ->> 'channel', body_fr = p ->> 'body' where code = p ->> 'code';
        get diagnostics v_rows = row_count;
      end if;
    when 'client_merge' then
      perform public.merge_clients((p ->> 'keep')::uuid, (p ->> 'drop')::uuid);
      perform public.ai_close_proposal(p_id, true, 'merged');
      return c;
    else
      raise exception 'This kind is not applied here' using errcode = '22023';
  end case;
  if v_rows = 0 then raise exception 'Not allowed' using errcode = '42501'; end if;
  perform public.ai_close_proposal(p_id, true, 'applied');
  return c;
end;
$$;

-- An anonymised client leaves no trace in the proposals (they may quote a message or a name).
create function public.ai_forget_client() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Proposing and approving lock the client first (ai_target_version): one being written now waits, or is seen here.
  delete from public.ai_proposals p where p.request_id in (select id from public.service_requests where client_id = new.id)
     or p.payload ->> 'keep' = new.id::text or p.payload ->> 'drop' = new.id::text;
  return null;
end;
$$;
create trigger ai_forget_client after update on public.clients
  for each row when (old.anonymised_at is null and new.anonymised_at is not null) execute function public.ai_forget_client();

-- A PDF being made, or a file being sent, when the client is anonymised: it must not bring their name back. The anonymisation
-- holds the client; this waits for it, then refuses. After the insert, so that row security has already refused anyone who may
-- not add a document: they learn nothing. Named to run before the trigger that writes the history, which locks the request.
create function public.document_client_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_client uuid;
  v_gone timestamptz;
begin
  -- A merge may move the request to another client while this waits: start again until the client locked is the right one.
  loop
    select client_id into v_client from public.service_requests where id = new.request_id;
    select anonymised_at into v_gone from public.clients where id = v_client for share;
    exit when found and exists (select 1 from public.service_requests where id = new.request_id and client_id = v_client);
  end loop;
  if v_gone is not null then raise exception 'This client was anonymised' using errcode = 'P0001'; end if;
  return new;
end;
$$;
revoke all on function public.document_client_guard() from public, anon, authenticated;
create trigger a_document_client_guard after insert on public.request_documents
  for each row execute function public.document_client_guard();

-- What was anonymised stays apart: a request moved there would mix a living file with an erased one.
create function public.request_client_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.clients where id in (old.client_id, new.client_id) and anonymised_at is not null) then
    raise exception 'This client was anonymised' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function public.request_client_guard() from public, anon, authenticated;
create trigger sr_client_guard before update of client_id on public.service_requests
  for each row when (old.client_id is distinct from new.client_id) execute function public.request_client_guard();

-- The files to delete: those queued, and those still stored for an anonymised client without a document row (an upload
-- interrupted before it was registered). Never a file that a row points to.
create or replace function public.fn_storage_delete_queue() returns text[]
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and public.staff_role() is distinct from 'admin' then
    raise exception 'Only an admin can read the deletion queue' using errcode = '42501';
  end if;
  return coalesce((select array_agg(x.path) from (
    select q.path from public.storage_delete_queue q
    union
    select o.name from public.clients c join public.service_requests r on r.client_id = c.id
      join storage.objects o on o.bucket_id = 'request-docs' and o.name like 'request/' || r.id || '/%'
     where c.anonymised_at is not null
       and not exists (select 1 from public.request_documents d where d.storage_path = o.name)) x), '{}');
end;
$$;

create policy ai_settings_select on public.ai_settings for select to authenticated using (public.staff_role() is not null);
create policy ai_access_select on public.ai_access for select to authenticated using (public.staff_role() = 'admin' or staff_id = auth.uid());
create policy ai_grants_select on public.ai_grants for select to authenticated
  using (public.staff_role() = 'admin' or (staff_id = auth.uid() and public.staff_role() is not null));
create policy ai_proposals_select on public.ai_proposals for select to authenticated
  using (public.staff_role() = 'admin' or (staff_id = auth.uid() and public.staff_role() = 'agent'));
create policy ai_actions_select on public.ai_actions for select to authenticated
  using (public.staff_role() = 'admin' or (staff_id = auth.uid() and public.staff_role() is not null));
create policy job_runs_select on public.job_runs for select to authenticated using (public.staff_role() is not null);

revoke all on public.ai_settings, public.ai_access, public.ai_oauth_clients, public.ai_grants, public.ai_tokens, public.ai_oauth_codes,
  public.ai_proposals, public.ai_actions, public.job_runs from anon, authenticated;
grant select on public.ai_settings, public.ai_access, public.ai_grants, public.ai_proposals, public.ai_actions, public.job_runs to authenticated;
grant all on public.ai_settings, public.ai_access, public.ai_oauth_clients, public.ai_grants, public.ai_tokens, public.ai_oauth_codes,
  public.ai_proposals, public.ai_actions, public.job_runs to service_role;

-- ---------------------------------------------------------------------------
-- Function rights: nothing by default, then one list per caller
-- ---------------------------------------------------------------------------

do $$
declare f regprocedure;
begin
  for f in select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and proname like 'ai\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end;
$$;

grant execute on function public.ai_can(text), public.ai_staff_id(), public.ai_contact(uuid), public.ai_client_duplicates(),
  public.ai_tick_step(uuid, timestamptz, jsonb, text, boolean, text), public.ai_propose(text, jsonb, text, uuid, text), public.ai_request_version(uuid), public.ai_withdraw(uuid),
  public.ai_grant_id(), public.ai_waiting() to ai_assistant;

grant execute on function public.ai_create_token(text, text[], text), public.ai_create_code(text, text, text, text, text[]), public.ai_client_info(text),
  public.ai_revoke(uuid), public.ai_set_switches(boolean, boolean), public.ai_set_access(uuid, boolean), public.ai_claim_proposal(uuid, text),
  public.ai_close_proposal(uuid, boolean, text), public.ai_refuse_proposal(uuid, text), public.ai_stale_proposals(), public.ai_message_addresses(uuid[]),
  public.ai_apply_proposal(uuid, timestamptz, boolean) to authenticated;

grant execute on function public.ai_authenticate(text), public.ai_begin(uuid, text, text, int), public.ai_finish(bigint, text, uuid),
  public.ai_mentions_client(text[], text[]), public.ai_exchange_code(text, text, text, text, text, text), public.ai_refresh(text, text, text, text),
  public.ai_cleanup() to service_role;

-- ---------------------------------------------------------------------------
-- Repair: the monthly retention sweep runs as service_role, and fn_retention_candidates calls staff_role(), which that
-- role could not execute. The sweep always failed. For the service, staff_role() returns null.
-- ---------------------------------------------------------------------------
grant execute on function public.staff_role() to service_role;
