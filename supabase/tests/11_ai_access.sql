begin;
create extension if not exists pgtap with schema extensions;
select plan(62);

-- ---------------------------------------------------------------------------
-- 1. The exact list of what an assistant can reach. If this test fails, a migration opened something: check that it is
--    wanted, then update the list and documentation/ai-access.md.
-- ---------------------------------------------------------------------------
select is(
  (select string_agg(t || ':' || p, ' ' order by t, p) from (
     select distinct table_name as t, privilege_type as p from information_schema.column_privileges
      where grantee in ('ai_assistant', 'PUBLIC') and table_schema = 'public') x),
  'ai_proposals:SELECT clients:SELECT job_runs:SELECT lost_reasons:SELECT message_templates:SELECT payments:SELECT '
  'request_events:INSERT request_events:SELECT request_paid:SELECT request_statuses:SELECT service_prices:SELECT '
  'service_requests:SELECT service_requests:UPDATE staff_profiles:SELECT', 'tables open to assistants');
select is(
  (select string_agg(p.proname, ' ' order by p.proname) from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.prorettype <> 'trigger'::regtype and has_function_privilege('ai_assistant', p.oid, 'execute')),
  'ai_can ai_client_duplicates ai_contact ai_propose ai_staff_id ai_tick_step ai_withdraw fn_conversion_by fn_funnel fn_loss_analysis '
  'fn_outstanding fn_revenue_by fn_speed reached_status', 'functions open to assistants');
select is(
  (select string_agg(column_name, ' ' order by column_name) from information_schema.column_privileges
    where grantee = 'ai_assistant' and table_name = 'service_requests' and privilege_type = 'UPDATE'),
  'assigned_to delivery_checklist next_follow_up_at status status_reason', 'columns an assistant can change');
select is(
  (select string_agg(column_name, ' ' order by column_name) from information_schema.column_privileges
    where grantee = 'ai_assistant' and table_name = 'clients'),
  'anonymised_at created_at first_name id last_name origin_country preferred_channel', 'no contact column is readable');
select is((select count(*)::int from pg_auth_members where member = 'ai_assistant'::regrole), 0, 'the role inherits from nobody');
select is(has_schema_privilege('ai_assistant', 'storage', 'usage') or has_schema_privilege('ai_assistant', 'auth', 'usage'), false, 'no access to files or accounts');
select is(
  (select string_agg(p.proname, ' ' order by p.proname) from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname like 'ai\_%' and has_function_privilege('authenticated', p.oid, 'execute')),
  'ai_claim_proposal ai_client_info ai_close_proposal ai_create_code ai_create_token ai_refuse_proposal ai_revoke ai_set_access ai_set_switches',
  'ai functions open to staff');
select is(
  (select count(*)::int from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'ai\_%' and has_function_privilege('anon', p.oid, 'execute')),
  0, 'no ai function is open to visitors');

-- ---------------------------------------------------------------------------
-- Fixtures (synthetic)
-- ---------------------------------------------------------------------------
insert into auth.users (id, instance_id, aud, role, email) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ai-admin@example.test'),
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ai-agent@example.test'),
  ('00000000-0000-0000-0000-0000000000b3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ai-viewer@example.test');
insert into public.staff_profiles (id, full_name, role) values
  ('00000000-0000-0000-0000-0000000000b1', 'Admin B', 'admin'),
  ('00000000-0000-0000-0000-0000000000b2', 'Agent B', 'agent'),
  ('00000000-0000-0000-0000-0000000000b3', 'Viewer B', 'viewer');
insert into public.clients (id, first_name, last_name, email, phone, phone_e164) values
  ('00000000-0000-0000-0000-0000000000c1', 'Test', 'Student', 'student-b@example.test', '+243 810 000 001', '+243810000001');
insert into public.service_requests (id, client_id, service_type, source, status, quoted_price_cents) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', 'assistance', 'manual', 'new', 40000),
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000c1', 'assistance', 'manual', 'in_progress', 40000);
insert into public.payments (request_id, kind, amount_cents, method, paid_at) values
  ('00000000-0000-0000-0000-0000000000d2', 'deposit', 20000, 'cash_office', now());

-- Only so that the test functions themselves can run as this role (rolled back at the end).
grant usage on schema extensions to ai_assistant;

create function pg_temp.person(uid uuid, aal text default 'aal2') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', aal)::text, true);
  set local role authenticated;
end; $$;
create function pg_temp.assistant(uid uuid, g uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'ai_assistant', 'aal', 'aal2', 'ai_grant', g)::text, true);
  set local role ai_assistant;
end; $$;

-- ---------------------------------------------------------------------------
-- 2. Opening the door: closed by default, second factor, role limits
-- ---------------------------------------------------------------------------
update public.ai_settings set enabled = false, actions_enabled = false;
select pg_temp.person('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$select public.ai_create_token('Claude', array['ops.read'], repeat('a', 64))$$, '42501', null, 'closed by default');
reset role;
select pg_temp.person('00000000-0000-0000-0000-0000000000b1', 'aal1');
select throws_ok($$select public.ai_set_switches(true, true)$$, '42501', null, 'opening needs a second factor');
reset role;
select pg_temp.person('00000000-0000-0000-0000-0000000000b2');
select throws_ok($$select public.ai_set_switches(true, true)$$, '42501', null, 'a staff agent cannot open it');
select throws_ok($$select public.ai_set_access('00000000-0000-0000-0000-0000000000b2', true)$$, '42501', null, 'nor give themselves access');
reset role;
select pg_temp.person('00000000-0000-0000-0000-0000000000b1');
select lives_ok($$select public.ai_set_switches(true, false)$$, 'an admin opens reading');
select throws_ok($$select public.ai_create_token('Claude', array['ops.read'], repeat('a', 64))$$, '42501', null, 'a person not on the list cannot connect');
select lives_ok($$select public.ai_set_access('00000000-0000-0000-0000-0000000000b1', true), public.ai_set_access('00000000-0000-0000-0000-0000000000b2', true),
  public.ai_set_access('00000000-0000-0000-0000-0000000000b3', true)$$, 'an admin gives access');
reset role;
select is((select count(*)::int from public.ai_access where staff_id = '00000000-0000-0000-0000-0000000000b3'), 0, 'a viewer never gets access');
select pg_temp.person('00000000-0000-0000-0000-0000000000b2');
select throws_ok($$select public.ai_create_token('Claude', array['finance.read'], repeat('b', 64))$$, '42501', null, 'a permission never exceeds the role');
select throws_ok($$insert into public.ai_grants (staff_id, kind, name, permissions) values ('00000000-0000-0000-0000-0000000000b2', 'token', 'x y', array['finance.read'])$$, '42501', null, 'no direct write on connections');
select throws_ok($$select * from public.ai_tokens$$, '42501', null, 'token hashes are not readable by staff');
reset role;
select pg_temp.person('00000000-0000-0000-0000-0000000000b1');
select lives_ok($$select public.ai_create_token('Claude Code', array['ops.read','ops.act','ops.propose','contacts.read'], repeat('a', 64))$$, 'an admin connects an assistant');
reset role;
select set_config('t.g', (select id::text from public.ai_grants where name = 'Claude Code' and staff_id = '00000000-0000-0000-0000-0000000000b1'), true);

select is(public.ai_authenticate(repeat('a', 64)) -> 'permissions', '["ops.read", "ops.propose", "contacts.read"]'::jsonb, 'a token gives its permissions; actions are switched off');
select is(public.ai_authenticate(repeat('f', 64)), null, 'an unknown token gives nothing');

-- ---------------------------------------------------------------------------
-- 3. Reading
-- ---------------------------------------------------------------------------
select pg_temp.assistant('00000000-0000-0000-0000-0000000000b1', current_setting('t.g')::uuid);
select is((select count(*)::int from public.service_requests where client_id = '00000000-0000-0000-0000-0000000000c1'), 2, 'reads requests');
select throws_ok($$select email from public.clients$$, '42501', null, 'cannot read an email');
select throws_ok($$select phone_e164 from public.clients$$, '42501', null, 'cannot read a phone number');
select throws_ok($$select form_answers from public.service_requests$$, '42501', null, 'cannot read the form answers (they repeat the phone)');
select is((select count(*)::int from public.payments), 0, 'no payment without finance.read');
select is((select count(*)::int from public.request_events where type = 'payment'), 0, 'nor through the history');
select is((select phone_e164 from public.ai_contact('00000000-0000-0000-0000-0000000000d1')), '+243810000001', 'contacts.read reveals one client');
select throws_ok($$select * from public.app_settings$$, '42501', null, 'settings are closed');
select throws_ok($$select * from public.audit_events$$, '42501', null, 'the audit log is closed');
select throws_ok($$select * from public.request_documents$$, '42501', null, 'documents are closed');
select throws_ok($$select * from public.ai_grants$$, '42501', null, 'connections are closed');
select throws_ok($$select * from storage.objects$$, '42501', null, 'files are closed');
select throws_ok($$select * from auth.users$$, '42501', null, 'accounts are closed');

-- ---------------------------------------------------------------------------
-- 4. Attacks
-- ---------------------------------------------------------------------------
select throws_ok($$select public.fn_client_export('00000000-0000-0000-0000-0000000000c1')$$, '42501', null, 'cannot export a client');
select throws_ok($$select public.anonymise_client('00000000-0000-0000-0000-0000000000c1')$$, '42501', null, 'cannot anonymise');
select throws_ok($$select public.merge_clients('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000c1')$$, '42501', null, 'cannot merge');
select throws_ok($$select public.set_agreed_price('00000000-0000-0000-0000-0000000000d1', 1, 'USD', 'attack')$$, '42501', null, 'cannot set a price');
select throws_ok($$insert into public.payments (request_id, kind, amount_cents, method, paid_at) values ('00000000-0000-0000-0000-0000000000d1', 'full', 1, 'other', now())$$, '42501', null, 'cannot record a payment');
select throws_ok($$update public.staff_profiles set role = 'admin'$$, '42501', null, 'cannot change a role');
select throws_ok($$select public.ai_set_switches(true, true)$$, '42501', null, 'cannot open its own actions');
select throws_ok($$select public.ai_claim_proposal(gen_random_uuid())$$, '42501', null, 'cannot approve');
select throws_ok($$select public.ai_create_token('x y', array['ops.act'], repeat('c', 64))$$, '42501', null, 'cannot create another connection');
update public.service_requests set next_follow_up_at = now() where id = '00000000-0000-0000-0000-0000000000d1';
reset role;
select is((select next_follow_up_at from public.service_requests where id = '00000000-0000-0000-0000-0000000000d1'), null, 'no action while actions are switched off');

-- ---------------------------------------------------------------------------
-- 5. Direct actions
-- ---------------------------------------------------------------------------
select pg_temp.person('00000000-0000-0000-0000-0000000000b1');
select public.ai_set_switches(true, true);
reset role;
select pg_temp.assistant('00000000-0000-0000-0000-0000000000b1', current_setting('t.g')::uuid);
select lives_ok($$update public.service_requests set status = 'contacted' where id = '00000000-0000-0000-0000-0000000000d1'$$, 'moves between open statuses');
select throws_ok($$update public.service_requests set status = 'lost_failed' where id = '00000000-0000-0000-0000-0000000000d1'$$, '42501', null, 'cannot close');
select throws_ok($$update public.service_requests set status = 'deposit_paid' where id = '00000000-0000-0000-0000-0000000000d1'$$, '42501', null, 'cannot mark as paid');
select throws_ok($$update public.service_requests set status = 'new' where id = '00000000-0000-0000-0000-0000000000d2'$$, '42501', null, 'cannot reopen a won request');
select throws_ok($$update public.service_requests set assigned_to = '00000000-0000-0000-0000-0000000000b3' where id = '00000000-0000-0000-0000-0000000000d1'$$, '42501', null, 'cannot assign to a viewer');
select throws_ok($$insert into public.request_events (request_id, type, body, actor_id) values ('00000000-0000-0000-0000-0000000000d1', 'payment', 'x', '00000000-0000-0000-0000-0000000000b1')$$, '42501', null, 'cannot write a false payment in the history');
select throws_ok($$insert into public.request_events (request_id, type, body, actor_id) values ('00000000-0000-0000-0000-0000000000d1', 'note', 'x', '00000000-0000-0000-0000-0000000000b2')$$, '42501', null, 'cannot write in the name of someone else');
select lives_ok($$insert into public.request_events (request_id, type, body, actor_id) values ('00000000-0000-0000-0000-0000000000d1', 'note', 'by assistant', '00000000-0000-0000-0000-0000000000b1')$$, 'adds a note');
select set_config('t.p', public.ai_propose('close', '{"status":"lost_failed"}', 'no answer', '00000000-0000-0000-0000-0000000000d1')::text, true);
reset role;
select is((select string_agg(distinct via, ',') from public.request_events where request_id = '00000000-0000-0000-0000-0000000000d1' and type in ('note', 'status_change')),
  'Claude Code', 'history says it came from the assistant, for its notes and its status changes');

-- ---------------------------------------------------------------------------
-- 6. Approval: another person's session, once, only if nothing changed
-- ---------------------------------------------------------------------------
select pg_temp.person('00000000-0000-0000-0000-0000000000b2');
select is(public.ai_claim_proposal(current_setting('t.p')::uuid) ->> 'error', 'missing', 'someone else''s proposal is not visible to a staff agent');
reset role;
select pg_temp.person('00000000-0000-0000-0000-0000000000b1');
select is(public.ai_claim_proposal(current_setting('t.p')::uuid) ->> 'kind', 'close', 'the person approves');
select is(public.ai_claim_proposal(current_setting('t.p')::uuid) ->> 'error', 'decided', 'a second click does nothing');
reset role;
select pg_temp.assistant('00000000-0000-0000-0000-0000000000b1', current_setting('t.g')::uuid);
select set_config('t.p2', public.ai_propose('close', '{"status":"lost_failed"}', 'no answer', '00000000-0000-0000-0000-0000000000d1')::text, true);
reset role;
update public.ai_proposals set target_updated_at = now() - interval '1 day' where id = current_setting('t.p2')::uuid;
select pg_temp.person('00000000-0000-0000-0000-0000000000b1');
select is(public.ai_claim_proposal(current_setting('t.p2')::uuid) ->> 'error', 'changed', 'void when the request changed since');
reset role;

-- ---------------------------------------------------------------------------
-- 7. Limits and cutting access
-- ---------------------------------------------------------------------------
select public.ai_begin(current_setting('t.g')::uuid, 'get_contact', 'contacts.read', 1);
select is(public.ai_begin(current_setting('t.g')::uuid, 'get_contact', 'contacts.read', 1) ->> 'error', 'limit', 'the daily limit holds');
select pg_temp.person('00000000-0000-0000-0000-0000000000b1', 'aal1');
select is(public.ai_revoke(current_setting('t.g')::uuid), true, 'cutting a connection needs no second factor');
reset role;
select is(public.ai_authenticate(repeat('a', 64)), null, 'the token is dead');
select pg_temp.assistant('00000000-0000-0000-0000-0000000000b1', current_setting('t.g')::uuid);
select is((select count(*)::int from public.service_requests), 0, 'and a session already open sees nothing more');
reset role;

select * from finish();
rollback;
